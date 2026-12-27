// Playback: a small sampler, mixer and layered step sequencer on Web Audio. All sound data comes from dsp.js,
// extra.js, voices.js, ambience.js and music.js. See docs/design/audio-api.md for what the UI calls and when.
//
// Graph (audio.md section 6):
//   layer gains (bed pulse perc drive lead dread) -> musicBus -> duckGain --+
//   ambBus ------------------------------------------------------------------+-> master -> highpass 90 Hz -> comp
//   weapon / enemy / stinger / reels / world / ui buses -> sfxBus ----------+      -> makeup +3 dB -> limiter -> out

import { SR, SFX, INSTRUMENTS, DRUMS, mtof, basesOf, levelTo, clearNotes, rms } from './dsp.js';
import { SFX_META, ALIASES, LEVEL, metaOf, REALM_SFX, STINGERS } from './extra.js';
import { makeSuite, THREAT_GAINS, FULL_GAINS, LAYERS, LEGACY_KIND_REALM, HOLD_SCALE, REALM_IDS } from './music.js';
import { AMB } from './ambience.js';
import { hashStr } from '../rng.js';

export const BUS_LEVEL = { weapon: 1.0, enemy: 0.75, stinger: 0.8, reels: 0.6, world: 0.5, ui: 0.5 };
export const MUSIC_LEVEL = 0.42;   // musicBus = musicVol (setting 0..1, default 0.5) x this; audio.md 6 said 0.32, measured +2.4 dB to sit at -20 dBFS in combat
export const AMB_LEVEL = 0.5;
export const MAX_VOICES = 14;
export const RETRIGGER = 0.03;
const REALM_ROOT = { forest: 50, mansion: 48, crypt: 46 };   // stingers are built in C (48) and transposed
const LOOK = 0.25, TICK_MS = 50;

// ------------------------------------------------------------------------------------------- storage
// Buffers are kept as 16-bit integers with a scale (half the memory of Float32; everything is 8-bit crunched anyway).
export function pack(f) {
  let m = 0; for (let i = 0; i < f.length; i++) { const v = Math.abs(f[i]); if (v > m) m = v; }
  const d = new Int16Array(f.length), k = m > 0 ? 32767 / m : 0;
  for (let i = 0; i < f.length; i++) d[i] = Math.round(f[i] * k);
  return { d, s: m / 32767, len: f.length / SR };
}
export function unpack(p, out = new Float32Array(p.d.length)) { for (let i = 0; i < p.d.length; i++) out[i] = p.d[i] * p.s; return out; }
const bytesOf = p => p.d.byteLength;

/** The sample and playback rate a voice uses for a note (shared by the live sequencer and the offline renderer). */
export function pickSample(raw, v, midi) {
  if (raw.drum[v]) return { key: 'd:' + v, p: raw.drum[v], rate: midi ? Math.pow(2, midi / 12) : 1 };
  const set = raw.inst[v]; if (!set) return null;
  const bases = basesOf(v); let bi = 0;
  for (let i = 0; i < bases.length; i++) if (Math.abs(bases[i] - midi) < Math.abs(bases[bi] - midi)) bi = i;
  return { key: `i:${v}:${bi}`, p: set[bi], rate: Math.pow(2, (midi - bases[bi]) / 12) };
}

/** Synthesize every sound into `raw` (sfx, drum, inst). Returns timing. */
export function buildAll(raw = { sfx: {}, inst: {}, drum: {} }) {
  const t0 = now();
  for (const k in SFX) {
    if (ALIASES[k]) continue;
    const f = SFX[k](), m = metaOf(k);
    levelTo(f, m.db);
    raw.sfx[k] = pack(f);
  }
  for (const a in ALIASES) raw.sfx[a] = raw.sfx[ALIASES[a]];
  clearNotes();
  const t1 = now();
  for (const k in DRUMS) raw.drum[k] = pack(DRUMS[k]());
  for (const k in INSTRUMENTS) raw.inst[k] = basesOf(k).map(m => pack(INSTRUMENTS[k](mtof(m))));
  return { raw, ms: now() - t0, sfxMs: t1 - t0, musicMs: now() - t1 };
}
/** Build a realm's ambience beds (lazy: about 4-8 ms each). */
export function buildAmb(realm) {
  const A = AMB[realm]; if (!A) return [];
  return A.beds.map(b => { const f = b.build(); levelTo(f, b.db ?? LEVEL.amb, 0.95, rms); return { name: b.name, p: pack(f) }; });
}
/** Bytes held by a raw bank (shared aliases counted once). */
export function rawBytes(raw) {
  const seen = new Set(); let n = 0;
  const add = p => { if (p && !seen.has(p)) { seen.add(p); n += bytesOf(p); } };
  for (const k in raw.sfx) add(raw.sfx[k]);
  for (const k in raw.drum) add(raw.drum[k]);
  for (const k in raw.inst) raw.inst[k].forEach(add);
  return n;
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const realmFromSeed = seed => REALM_IDS.find(r => hashStr(r) % 97 + 1 === seed);

/**
 * @param {{context?: AudioContext|(() => AudioContext), timer?: boolean}} opts  context and timer are for tests.
 */
export function createAudio(opts = {}) {
  let ctx = null, master, musicBus, duckGain, ambBus, sfxBus;
  const buses = {}, layerGain = {};
  const raw = { sfx: {}, inst: {}, drum: {} }, bufs = new Map(), ambRaw = {};
  const A = { ready: false, muted: false, musicVol: 0.5, sfxVol: 0.9, raw, stats: {} };
  const voices = [], lastPlay = new Map();
  let applied = {};

  // music state
  let cur = null;          // { song, step, time, bpm }
  let pending = null;      // { id, at, step, stinger }
  const resumeAt = {};     // song id -> bar-aligned step to resume from
  let realm = null, bossOn = false, overlay = null, threat = 0, threatReq = 0, downSince = -1, killed = false, holdBpm = 120;
  let duck = { level: 1, until: 0 };
  let timer = null, legacy = { bossOffSince: -1 };
  // ambience state
  let ambLoops = [], ambRealm = null, nextShot = 0, ambNearX = 0;
  let stepN = 0;

  // ----------------------------------------------------------------------------------------- build
  /** Synthesize every sound. About 0.3-0.5 s in a browser, so call it while a loading screen shows. */
  A.build = () => { const r = buildAll(raw); A.stats = { buildMs: r.ms, sfxMs: r.sfxMs, musicMs: r.musicMs, bytes: rawBytes(raw) }; return A.stats; };
  const toBuffer = (key, p) => {
    let b = bufs.get(key);
    if (!b) { b = ctx.createBuffer(1, p.d.length, SR); unpack(p, b.getChannelData(0)); bufs.set(key, b); }
    return b;
  };

  // ----------------------------------------------------------------------------------------- graph
  /** Must be called from a user gesture (iOS). */
  A.unlock = () => {
    if (!ctx) {
      if (opts.context) ctx = typeof opts.context === 'function' ? opts.context() : opts.context;
      else { const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return; ctx = new AC(); }
      const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; hp.Q.value = 0.7;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 6; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
      const makeup = G(1.41), lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
      master = G(0.8); musicBus = G(A.musicVol * MUSIC_LEVEL); duckGain = G(1); ambBus = G(AMB_LEVEL); sfxBus = G(A.sfxVol);
      master.connect(hp); hp.connect(comp); comp.connect(makeup); makeup.connect(lim); lim.connect(ctx.destination);
      musicBus.connect(duckGain); duckGain.connect(master); ambBus.connect(master); sfxBus.connect(master);
      for (const l of LAYERS) { layerGain[l] = G(THREAT_GAINS[0][l]); layerGain[l].connect(musicBus); }
      for (const b in BUS_LEVEL) { buses[b] = G(BUS_LEVEL[b]); buses[b].connect(sfxBus); }
      buses.amb = ambBus;
      A.ready = true; A.apply();
      if (opts.timer !== false) timer = setInterval(A.pump, TICK_MS);
    }
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
  };
  /** Push the settings (muted, musicVol, sfxVol) to the graph. Cheap: only changed values are written. */
  A.apply = () => {
    if (!ctx) return;
    const v = { m: A.muted ? 0 : 0.8, mu: A.musicVol * MUSIC_LEVEL, s: A.sfxVol };
    if (v.m !== applied.m) master.gain.value = v.m;
    if (v.mu !== applied.mu) musicBus.gain.value = v.mu;
    if (v.s !== applied.s) sfxBus.gain.value = v.s;
    applied = v;
  };
  A.context = () => ctx;
  A.voices = () => { reap(); return voices.slice(); };

  // ----------------------------------------------------------------------------------------- sfx voices
  const reap = () => { const t = ctx ? ctx.currentTime : 0; for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end <= t) voices.splice(i, 1); };
  const kill = (v, t) => { try { v.g.gain.setTargetAtTime(0, t, 0.006); v.src.stop(t + 0.04); } catch (e) { /* already stopped */ } v.end = t; const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); };
  const resolve = (name, o) => {
    let rate = o.rate || 1, vol = o.vol ?? 1;
    if (name === 'rifle' && Math.abs(rate - 1.25) < 1e-6) { name = 'coachgun'; rate = 1; }       // app.js round 1 played the coach gun so
    if (name === 'step' && realm) return stepFor(realm, rate);
    if (REALM_SFX[name]) name = REALM_SFX[name][realm || 'mansion'];
    return { name, rate, vol };
  };
  const stepFor = (r, rate) => {
    stepN++;
    const name = r === 'forest' ? 'stepForest' : r === 'mansion' ? (stepN % 5 === 0 ? 'stepManorCreak' : 'stepManor') : (stepN % 3 === 0 ? 'stepCryptSplash' : 'stepCrypt');
    return { name, rate: (stepN % 2 ? 0.95 : 1.05) * (rate > 0.5 && rate < 1.5 ? 1 : rate), vol: 1 };
  };

  /**
   * Play a sound effect. o: { vol (default 1: buffers are loudness-levelled), rate, delay (s), force (skip the
   * retrigger guard), transpose (semitones) }. Returns { stop(fade) } or null when muted, unknown, or dropped.
   */
  A.play = (name, o = {}) => {
    if (!A.ready || A.muted) return null;
    const r = resolve(name, o); name = r.name;
    const p = raw.sfx[name]; if (!p) return null;
    const m = metaOf(name), t = ctx.currentTime, when = t + (o.delay || 0);
    if (!o.force) { const last = lastPlay.get(name); if (last !== undefined && Math.abs(when - last) < RETRIGGER) return null; }
    reap();
    const same = voices.filter(v => v.name === name);
    if (same.length >= m.max) kill(same[0], t);                       // newest wins within a name
    if (voices.length >= MAX_VOICES) {
      let victim = null;
      for (const v of voices) if (!victim || v.prio > victim.prio || (v.prio === victim.prio && v.start < victim.start)) victim = v;
      if (!victim || victim.prio < m.prio) return null;               // everything playing matters more: drop the new one
      kill(victim, t);
    }
    lastPlay.set(name, when);
    const rate = r.rate * (o.transpose ? Math.pow(2, o.transpose / 12) : 1);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = toBuffer('s:' + name, p); src.playbackRate.value = rate; g.gain.value = r.vol;
    src.connect(g); g.connect(buses[m.bus] || buses.ui); src.start(when);
    const v = { name, prio: m.prio, start: when, end: when + p.len / rate, src, g };
    voices.push(v);
    src.onended = () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); };
    if (m.duck) { const [lvl, hold] = m.duck; A.duck(lvl, hold === 'len' ? p.len / rate : hold, when); }
    if (name === 'stDeath' || name === 'heroDie') A.stopMusic(0);
    return { stop: (fade = 0.05) => { try { v.g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); v.src.stop(ctx.currentTime + fade); } catch (e) { /* stopped */ } } };
  };
  /** Loop a sound (spinLoop, nearMiss, gambleLoop). Returns { stop(fade), rate(r), gain(g) }. */
  A.loop = (name, o = {}) => {
    const p = raw.sfx[name];
    if (!A.ready || A.muted || !p) return { stop() {}, rate() {}, gain() {} };
    const m = metaOf(name), src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = toBuffer('s:' + name, p); src.loop = true; src.playbackRate.value = o.rate || 1; g.gain.value = o.vol ?? 1;
    src.connect(g); g.connect(buses[o.bus || m.bus] || buses.ui); src.start(ctx.currentTime + (o.delay || 0));
    let stopped = false;
    return {
      stop: (fade = 0.05) => { if (stopped) return; stopped = true; const t = ctx.currentTime; g.gain.setTargetAtTime(0, t, Math.max(0.002, fade / 3)); src.stop(t + fade + 0.02); },
      rate: x => { src.playbackRate.setTargetAtTime(x, ctx.currentTime, 0.02); },
      gain: x => { g.gain.setTargetAtTime(x, ctx.currentTime, 0.02); },
    };
  };

  // ----------------------------------------------------------------------------------------- ducking
  /**
   * Duck the music to `level` for `hold` seconds (attack 10 ms, release 300 ms). Overlapping ducks keep the deepest
   * level and the latest end. Legacy form A.duck(sec) = duck to 0.15 and ramp back over `sec`.
   */
  A.duck = (level = 1.2, hold, when, attack = 0.01, release = 0.3) => {
    if (!ctx || killed) return;
    if (hold === undefined) { const sec = level; level = 0.15; hold = 0.05; release = sec; }
    const t = Math.max(ctx.currentTime, when ?? 0), active = duck.until > t;
    const lvl = Math.min(level, active ? duck.level : 1), until = Math.max(t + attack + hold, active ? duck.until : 0);
    const g = duckGain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(active ? duck.level : Math.min(1, g.value), t);
    g.linearRampToValueAtTime(lvl, t + attack); g.setValueAtTime(lvl, until); g.linearRampToValueAtTime(1, until + release);
    duck = { level: lvl, until };
  };

  /** End any duck now (gamble choice made). */
  A.unduck = (release = 0.3) => {
    if (!ctx || killed) return;
    const t = ctx.currentTime, g = duckGain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(Math.min(1, g.value), t); g.linearRampToValueAtTime(1, t + release);
    duck = { level: 1, until: 0 };
  };

  // ----------------------------------------------------------------------------------------- music transport
  const stepDur = c => 60 / (c.bpm || c.song.bpm) / 4;
  const gainsFor = song => (song.layered ? THREAT_GAINS[threat] : FULL_GAINS(threat));
  const setLayers = (song, t, ramp) => {
    if (!ctx) return;
    const G = gainsFor(song);
    for (const l of LAYERS) {
      const p = layerGain[l].gain; p.cancelScheduledValues(t);
      if (ramp > 0) { p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(G[l], t + ramp); } else p.setValueAtTime(G[l], t);
    }
  };
  const want = () => overlay === 'free' ? 'free' : overlay === 'hold' ? 'hold:' + (realm || 'forest') : overlay === 'title' ? 'title' : realm ? (bossOn ? 'boss:' + realm : realm) : null;
  /** Bar-quantized switch time: next bar line, or next beat when the bar is more than 1.2 s away. */
  const switchTime = () => {
    const t = ctx.currentTime;
    if (!cur) return t + 0.05;
    const bs = cur.song.barSteps, toBar = (bs - (cur.step % bs)) % bs, sd = stepDur(cur);
    const tBar = cur.time + toBar * sd;
    if (tBar - t <= 1.2) return { at: tBar, steps: toBar };
    const toBeat = (4 - (cur.step % 4)) % 4;
    return { at: cur.time + toBeat * sd, steps: toBeat };
  };
  const go = (id, o = {}) => {
    if (!id) { pending = null; return; }
    if (!o.restart && ((pending && pending.id === id) || (!pending && cur && cur.song.id === id))) return;
    if (!ctx) { pending = { id, at: 0, step: 0, stinger: o.stinger, resume: o.resume !== false }; return; }
    const st = switchTime(), at = o.at ?? (typeof st === 'number' ? st : st.at);
    if (cur) {
      const steps = typeof st === 'number' ? 0 : st.steps, s = (cur.step + steps) % cur.song.steps;
      resumeAt[cur.song.id] = s - (s % cur.song.barSteps);
    }
    pending = { id, at, stinger: o.stinger, resume: o.resume !== false };
  };
  const startPending = () => {
    const song = makeSuite(pending.id), at = Math.max(pending.at, ctx.currentTime);
    if (cur) A.duck(0.7, 0.15, at, 0.02, 0.15);                        // drop 30 % for 150 ms at the seam
    if (killed) { killed = false; duck = { level: 1, until: 0 }; duckGain.gain.cancelScheduledValues(at); duckGain.gain.setValueAtTime(1, at); }
    if (pending.stinger) A.stinger(pending.stinger, { at });
    const step = pending.resume ? (resumeAt[song.id] || 0) % song.steps : 0;
    cur = { song, step, time: at, bpm: song.id.startsWith('hold:') ? holdBpm : 0 };
    setLayers(song, at, 0);
    pending = null;
  };
  const voice = (v, midi, when, g, layer) => {
    const s = pickSample(raw, v, midi); if (!s) return;
    const src = ctx.createBufferSource(), gn = ctx.createGain();
    src.buffer = toBuffer(s.key, s.p); src.playbackRate.value = s.rate; gn.gain.value = g;
    src.connect(gn); gn.connect(layerGain[layer] || layerGain.bed); src.start(when);
  };
  const threatTick = t => {
    if (threatReq > threat) { applyThreat(threatReq, true); downSince = -1; }
    else if (threatReq < threat) {
      const bar = cur ? cur.song.barSteps * stepDur(cur) : 2;
      if (downSince < 0) downSince = t;
      else if (t - downSince >= 2 * bar) { applyThreat(threatReq, false); downSince = -1; }
    } else downSince = -1;
  };
  const applyThreat = n => {
    threat = n;
    if (!cur || !ctx) return;
    const sd = stepDur(cur), toBeat = (4 - (cur.step % 4)) % 4, at = Math.max(ctx.currentTime, cur.time + toBeat * sd - sd * 0.5);
    const bar = cur.song.barSteps * sd;
    setLayers(cur.song, at, Math.min(1.5, Math.max(0.6, bar)));
  };
  /** Scheduler: call every ~50 ms (a timer does it unless opts.timer === false). */
  A.pump = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    threatTick(t);
    legacyTick(t);
    ambTick(t);
    if (!cur && pending) pending.at = Math.max(pending.at, t + 0.05);
    if (cur && cur.time < t) cur.time = t + 0.02;                      // fell behind (tab was hidden): catch up
    for (let guard = 0; guard < 512; guard++) {
      if (pending && (!cur || cur.time >= pending.at - 1e-4) && (cur ? cur.time : pending.at) < t + LOOK) startPending();
      if (!cur || cur.time >= t + LOOK) break;
      for (const e of cur.song.byStep[cur.step] || []) voice(e[1], e[2], cur.time, e[3] * cur.song.trim, e[4]);
      cur.step = (cur.step + 1) % cur.song.steps; cur.time += stepDur(cur);
    }
  };

  /** Enter a realm ('forest' | 'mansion' | 'crypt'): its suite (bar-quantized, resumes where it left off) and bed. */
  A.realm = (id, o = {}) => {
    if (!AMB[id]) id = 'forest';
    if (realm !== id) { realm = id; bossOn = false; threat = threatReq = 0; downSince = -1; }
    if (overlay === 'title') overlay = null;
    go(want(), { resume: o.resume !== false, stinger: o.stinger });
    if (o.amb !== false) A.amb(id);
  };
  /** Threat 0 explore, 1 alert, 2 combat, 3 desperate. Up at the next beat; down only after 2 bars of the lower value. */
  A.setThreat = n => { threatReq = Math.max(0, Math.min(3, n | 0)); };
  A.threat = () => threat;
  /** The realm boss: with o.stinger (default) plays stBoss now and starts the boss song 2 s later. */
  A.boss = (on = true, o = {}) => {
    if (!!on === bossOn) return;
    bossOn = !!on;
    if (overlay) return;
    if (on && o.stinger !== false && ctx) {
      A.play('stBoss');
      if (cur) resumeAt[cur.song.id] = cur.step - (cur.step % cur.song.barSteps);
      cur = null; pending = null;
      go(want(), { at: ctx.currentTime + 2.0, resume: false, restart: true });
    } else go(want(), { resume: !on });
  };
  /** Blood Moon free spins on/off; off returns to the realm suite (or boss) at the bar where it left. */
  A.freeSpins = (on = true) => { const o = on ? 'free' : overlay === 'free' ? null : overlay; if (o === overlay) return; overlay = o; go(want(), { resume: !on }); };
  /** Hold & Spin on/off. */
  A.hold = (on = true) => { const o = on ? 'hold' : overlay === 'hold' ? null : overlay; if (o === overlay) return; overlay = o; if (on) holdBpm = 120; go(want(), { resume: !on }); };
  /** Hold & Spin respin counter reset: tempo 120 + 12 per reset (max 168) and the reset chime. */
  A.holdReset = (resets = 1) => { holdBpm = Math.min(168, 120 + 12 * resets); if (cur && cur.song.id.startsWith('hold:')) cur.bpm = holdBpm; A.play('holdReset'); };
  /** A bullet landed in Hold & Spin: `count` bullets on the grid now. Adds a music-box note up the scale on the next 16th. */
  A.holdBullet = (count = 1) => {
    A.play('holdLand', { rate: 1 + Math.min(15, count) * 0.03 });
    if (!ctx || !cur || !cur.song.id.startsWith('hold:')) return;
    const d = Math.max(0, count - 1), m = cur.song.root + 36 + HOLD_SCALE[d % 7] + 12 * Math.floor(d / 7);
    voice('musicbox', Math.min(m, 108), Math.max(cur.time, ctx.currentTime), 0.28, 'lead');
  };
  /** Title / attract music (stops the ambience). */
  A.title = () => { overlay = 'title'; A.amb(null); go('title', { resume: false }); };
  /** Stop the music: fade 0 = dead stop (death), otherwise fade out over `fade` seconds. */
  A.stopMusic = (fade = 0.5) => {
    pending = null;
    if (cur) resumeAt[cur.song.id] = 0;
    cur = null;
    if (!ctx) return;
    const t = ctx.currentTime, g = duckGain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + Math.max(0.01, fade));
    killed = true; duck = { level: 0, until: Infinity };
  };
  /** What is playing: { song, step, threat, realm, boss, overlay, pending }. */
  A.state = () => ({ song: cur ? cur.song.id : null, step: cur ? cur.step : 0, bpm: cur ? cur.bpm || cur.song.bpm : 0, threat, threatReq, realm, boss: bossOn, overlay, pending: pending ? pending.id : null });

  /**
   * Stingers: 'wake' | 'boss' | 'clear' | 'realm' | 'victory' | 'death' | 'key' | 'enter' (or a full st* name).
   * Transposed to the realm's key, music ducked to 0.15 for their length; 'wake' lands on the next 8th note; 'death'
   * stops the music dead.
   */
  A.stinger = (name, o = {}) => {
    if (!A.ready) return null;
    let n = STINGERS[name] || name;
    if (n === 'enter') n = REALM_SFX.enter[realm || 'forest'];
    const transpose = n.startsWith('stEnter') ? 0 : (REALM_ROOT[realm] ?? 48) - 48;
    let delay = o.at !== undefined ? Math.max(0, o.at - ctx.currentTime) : 0;
    if (n === 'stWake' && cur && o.at === undefined) { const sd = stepDur(cur); delay = Math.max(0, cur.time + ((2 - (cur.step % 2)) % 2) * sd - ctx.currentTime); }
    return A.play(n, { transpose, delay, force: true });
  };

  // ----------------------------------------------------------------------------------------- ambience
  /** Start the realm's ambience bed (null stops it). Built lazily on first entry. */
  A.amb = (id) => {
    if (id === ambRealm) return;
    ambRealm = id;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const l of ambLoops) { l.g.gain.setTargetAtTime(0, t, 0.5); l.src.stop(t + 3); }
    ambLoops = [];
    if (!id || !AMB[id]) return;
    if (!ambRaw[id]) ambRaw[id] = buildAmb(id);
    for (const b of ambRaw[id]) {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = toBuffer('a:' + id + ':' + b.name, b.p); src.loop = true;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 2);
      src.connect(g); g.connect(ambBus); src.start(t);
      ambLoops.push({ name: b.name, src, g });
    }
    nextShot = t + 4 + Math.random() * 8;
    A.ambNear(ambNearX);
  };
  /** 0..1, how close the guardian is: the crypt's breathing speeds up to twice the rate. */
  A.ambNear = x => { ambNearX = Math.max(0, Math.min(1, x || 0)); if (!ctx) return; for (const l of ambLoops) if (l.name === 'breath') l.src.playbackRate.setTargetAtTime(1 + ambNearX, ctx.currentTime, 0.5); };
  const ambTick = t => {
    if (!ambRealm || !AMB[ambRealm] || t < nextShot || A.muted) return;
    const shots = AMB[ambRealm].shots, n = shots[Math.floor(Math.random() * shots.length)];
    A.play(n, { vol: 0.6 + Math.random() * 0.4, rate: 0.9 + Math.random() * 0.2 });
    nextShot = t + 8 + Math.random() * 12;
  };

  /** Footstep for the current realm (alternating rate; manor creaks 1 in 5, crypt splashes every 3rd). */
  A.step = () => (realm ? A.play('step') : A.play('step', { vol: 0.5 }));

  // ----------------------------------------------------------------------------------------- legacy music API
  /**
   * Round-1 call, still used by app.js every frame: kind 'calm' | 'map' | 'title' (the realm's explore music),
   * 'fight', 'boss', 'free', or null. The seed (hashStr(realm.id) % 97 + 1) tells which realm it is.
   */
  A.music = (kind, seed = 1) => {
    if (!kind) { if (cur || pending) A.stopMusic(0.5); return; }
    const r = realmFromSeed(seed) || LEGACY_KIND_REALM[kind] || realm || 'forest';
    if (r !== realm || overlay === 'title') A.realm(r, { stinger: r !== realm ? 'enter' : undefined });
    A.freeSpins(kind === 'free');
    if (kind === 'free') return;
    if (kind === 'boss') { legacy.bossOffSince = -1; A.boss(true); A.setThreat(2); return; }
    if (bossOn) { if (legacy.bossOffSince < 0) legacy.bossOffSince = ctx ? ctx.currentTime : 0; }
    A.setThreat(kind === 'fight' ? 2 : 0);
    if (!cur && !pending) go(want(), { resume: true });
  };
  const legacyTick = t => { if (legacy.bossOffSince >= 0 && t - legacy.bossOffSince > 4) { legacy.bossOffSince = -1; A.boss(false); } };

  return A;
}
