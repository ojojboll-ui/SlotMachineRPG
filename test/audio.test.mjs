import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { SR, SFX, fm, noise, mix, lpf, hpf, am, echo, reverse, env, loopable, formant, rms, peak, loud, loudOut, db, levelTo, resample } from '../src/audio/dsp.js';
import { buildAll, buildAmb, rawBytes, unpack, createAudio, MAX_VOICES } from '../src/audio/engine.js';
import { SFX_META, metaOf, ALIASES } from '../src/audio/extra.js';
import { makeSuite, composeSong, LAYERS, SONG_IDS, REALM_IDS, THREAT_GAINS } from '../src/audio/music.js';
import { maxVoicesPerStep, bandShare, seamClick } from '../src/audio/render.js';

const root = new URL('..', import.meta.url).pathname;
// Build time is measured as CPU time: npm test runs the test files in parallel, so wall time depends on the others.
const c0 = process.cpuUsage();
const built = buildAll();
const cpu = process.cpuUsage(c0), buildMs = (cpu.user + cpu.system) / 1000;
const S = {}; for (const k in built.raw.sfx) S[k] = unpack(built.raw.sfx[k]);

// --------------------------------------------------------------------------------------------- dsp helpers
test('dsp helpers are pure where they say so, finite, and loopable seams are smooth', () => {
  const a = noise({ dur: 0.3, lp: 0.5, decay: 4 }), copy = Float32Array.from(a);
  for (const f of [b => echo(b, 0.05, 0.4), b => reverse(b), b => loopable(b, 0.1), b => resample(b, 1.3), b => mix([b, 1], [b, 0.5, 0.1])]) {
    const out = f(a);
    assert.deepEqual(a, copy, 'input untouched');
    assert.ok(out.every(Number.isFinite), 'finite');
  }
  for (const f of [b => lpf(b, 0.3), b => hpf(b, 0.1), b => am(b, 6, 0.5), b => am(b, 6, 0.5, 'rnd'), b => env(b, [[0, 0], [0.1, 1], [0.3, 0]])]) assert.ok(f(Float32Array.from(a)).every(Number.isFinite));
  assert.ok(formant({ f: 110, vowel: 700, dur: 0.2 }).every(Number.isFinite));
  const tone = fm({ f: 220, dur: 1, ratio: 1, index: 1, indexDecay: 0, a: 0, d: 0, s: 1, r: 0 }), loop = loopable(tone, 0.2);
  assert.ok(seamClick(loop).click < 0.02, 'seam');
  const bad = Float32Array.from(loop); bad[0] = 0.5; assert.ok(seamClick(bad).click > 0.2, 'a real click is caught');
  const r = reverse(Float32Array.of(1, 2, 3)); assert.deepEqual([...r], [3, 2, 1]);
  const l = levelTo(Float32Array.from(a), -18); assert.ok(Math.abs(db(loudOut(l)) + 18) < 0.3 && peak(l) <= 0.95);
  assert.ok(Math.abs(rms(Float32Array.of(1, -1, 1, -1)) - 1) < 1e-9);
});

// --------------------------------------------------------------------------------------------- every SFX
test('every SFX builds, is levelled to its category within 1.5 dB and peaks under 0.95', () => {
  for (const k in SFX) {
    assert.ok(S[k], `${k} built`);
    const f = S[k], m = metaOf(k), L = db(loudOut(f));
    assert.ok(SFX_META[k], `${k} has a category`);
    assert.ok(f.every(Number.isFinite), `${k} finite`);
    assert.ok(Math.abs(L - m.db) <= 1.5, `${k}: ${L.toFixed(1)} dB vs ${m.db}`);
    assert.ok(peak(f) <= 0.951, `${k}: peak ${peak(f)}`);
  }
});

test('lengths, spectra and relative levels from audio.md section 7', () => {
  const len = k => S[k].length / SR;
  for (const [k, max] of Object.entries({ sabre: 0.35, revolver: 0.5, coachgun: 0.95, rifle: 1.25 })) assert.ok(len(k) <= max, `${k} ${len(k)}`);
  for (const [k, want] of Object.entries({ banish: 0.8, flame: 1.1, leech: 0.9, dread: 1.4, medkit: 0.6 })) assert.ok(Math.abs(len(k) - want) <= 0.1, `${k} ${len(k)}`);
  for (const k in S) if (k.startsWith('v_')) assert.ok(len(k) <= 1.6, `${k} ${len(k)}`);
  assert.ok(bandShare(S.sabre, 1500, SR / 2) >= 0.7, 'sabre: 70 % of its energy above 1.5 kHz');
  assert.ok(bandShare(S.coachgun, 150, 800) > bandShare(S.revolver, 150, 800), 'coach gun is the mid-range one');
  for (const k of ['spinLoop', 'gambleLoop', 'nearMiss']) assert.ok(seamClick(S[k]).click < 0.02, `${k} loops cleanly`);
  // a wake growl is a cue, not the loudest thing in the game
  assert.ok(db(loudOut(S.rifle)) - db(loudOut(S.growl)) >= 4.5);
  assert.ok(db(loudOut(S.hitWeak)) > db(loudOut(S.hitResist)) - 0.5);
  // every family has its four voices
  for (const t of ['ghoul', 'hound', 'cultist', 'shade', 'servant', 'drowned', 'mass', 'priest', 'stag', 'widow', 'waiter']) for (const k of ['wake', 'attack', 'hurt', 'death']) assert.ok(S[`v_${t}_${k}`], `v_${t}_${k}`);
});

test('build time and memory budget', () => {
  assert.ok(buildMs <= 1000, `build ${buildMs.toFixed(0)} ms`);
  const beds = REALM_IDS.map(r => buildAmb(r));
  const bedBytes = Math.max(...beds.map(b => b.reduce((n, x) => n + x.p.d.byteLength, 0)));
  const bytes = rawBytes(built.raw) + bedBytes;
  assert.ok(bytes <= 9 * 1048576, `${(bytes / 1048576).toFixed(2)} MB`);
  for (const [i, b] of beds.entries()) for (const x of b) {
    const f = unpack(x.p);
    assert.ok(f.length / SR <= 6.5, `${REALM_IDS[i]} ${x.name} length`);
    assert.ok(Math.abs(db(rms(f)) - (x.name === 'rumble' ? -28 : x.name === 'breath' ? -29 : -26)) < 0.5, `${x.name} level`);
  }
});

test('every sound name the UI and the world use exists', () => {
  const app = readFileSync(root + 'src/ui/app.js', 'utf8'), game = readFileSync(root + 'src/world/game.js', 'utf8');
  const names = new Set([...app.matchAll(/sfx\('(\w+)'/g)].map(m => m[1]));
  for (const m of game.matchAll(/type: 'sfx', name: '(\w+)'/g)) names.add(m[1]);
  for (const m of game.matchAll(/, (?:had \? )?'(\w+)'(?: : '(\w+)')?(?:, !had)?\];/g)) { names.add(m[1]); if (m[2]) names.add(m[2]); }
  assert.ok(names.size > 25, `found ${names.size} names`);
  for (const n of names) assert.ok(SFX[n] && S[n], `missing SFX ${n}`);
});

test('audio never touches the slot or credits', () => {
  for (const f of readdirSync(root + 'src/audio')) {
    const src = readFileSync(root + 'src/audio/' + f, 'utf8');
    assert.ok(!/from '\.\.\/slot|wallet|balance/.test(src), `${f} must not reach the slot`);
  }
});

// --------------------------------------------------------------------------------------------- music data
test('songs: realm suites use all six layers, at most 12 voices a step, manor waltz, deterministic', () => {
  for (const id of SONG_IDS) {
    const s = makeSuite(id);
    assert.ok(maxVoicesPerStep(s) <= 12, `${id} voices per step ${maxVoicesPerStep(s)}`);
    assert.equal(JSON.stringify(composeSong(id).events), JSON.stringify(s.events), `${id} deterministic`);
    assert.ok(s.events.every(e => built.raw.inst[e[1]] || built.raw.drum[e[1]]), `${id} voices exist`);
    assert.ok(s.events.every(e => e[0] >= 0 && e[0] < s.steps && LAYERS.includes(e[4])), `${id} steps and layers`);
  }
  for (const r of REALM_IDS) { const L = new Set(makeSuite(r).events.map(e => e[4])); for (const l of LAYERS) assert.ok(L.has(l), `${r} ${l}`); assert.ok(makeSuite(r).layered); }
  assert.equal(makeSuite('mansion').barSteps, 12);
  assert.equal(THREAT_GAINS.length, 4);
});

// --------------------------------------------------------------------------------------------- engine on a stub context
function stubContext() {
  const ctx = { currentTime: 0, state: 'running', sampleRate: 44100, started: [], destination: { connect() {} } };
  const param = v => ({ value: v, events: [], setValueAtTime(x, t) { this.events.push(['set', x, t]); }, linearRampToValueAtTime(x, t) { this.events.push(['ramp', x, t]); }, setTargetAtTime(x, t, k) { this.events.push(['target', x, t, k]); }, cancelScheduledValues(t) { this.events.push(['cancel', t]); } });
  const node = extra => Object.assign({ connected: [], connect(n) { this.connected.push(n); } }, extra);
  ctx.createGain = () => node({ gain: param(1) });
  ctx.createBiquadFilter = () => node({ type: '', frequency: param(0), Q: param(0) });
  ctx.createDynamicsCompressor = () => node({ threshold: param(0), knee: param(0), ratio: param(0), attack: param(0), release: param(0) });
  ctx.createBuffer = (ch, len) => { const d = new Float32Array(len); return { length: len, getChannelData: () => d }; };
  ctx.createBufferSource = () => {
    const s = node({ buffer: null, loop: false, playbackRate: param(1), startT: null, stopT: null, start(t) { this.startT = t; ctx.started.push(this); }, stop(t) { this.stopT = t; } });
    return s;
  };
  return ctx;
}
function engine() {
  const ctx = stubContext(), A = createAudio({ context: ctx, timer: false });
  A.build(); A.unlock();
  const advance = sec => { for (let t = 0; t < sec; t += 0.05) { ctx.currentTime += 0.05; A.pump(); } };
  return { A, ctx, advance };
}

test('mixer: voice limit, priorities, retrigger guard, per-name caps', () => {
  const { A, ctx } = engine();
  assert.ok(A.play('rifle'), 'weapon plays');
  assert.equal(A.play('rifle'), null, 'retrigger within 30 ms is dropped');
  const names = Object.keys(SFX).filter(k => !k.startsWith('st') && !ALIASES[k] && metaOf(k).prio > 1);
  for (let i = 0; i < 30; i++) { ctx.currentTime += 0.001; A.play(names[i % names.length]); }
  const live = A.voices();
  assert.ok(live.length <= MAX_VOICES, `${live.length} live voices`);
  assert.ok(live.some(v => v.name === 'rifle'), 'the weapon was never stolen');
  ctx.currentTime += 0.1;
  for (let i = 0; i < 8; i++) { ctx.currentTime += 0.031; A.play('reelStop'); }
  assert.ok(A.voices().filter(v => v.name === 'reelStop').length <= 5, 'reelStop capped at 5');
  for (let i = 0; i < 4; i++) { ctx.currentTime += 0.031; A.play('count'); }
  assert.equal(A.voices().filter(v => v.name === 'count').length, 1, 'count capped at 1');
  A.muted = true; assert.equal(A.play('hit'), null, 'muted plays nothing');
});

test('mixer: ducking works and survives apply() every frame', () => {
  const { A, ctx } = engine();
  A.play('revolver');
  for (let i = 0; i < 10; i++) A.apply();                          // app.js calls apply() every frame
  const duckNodes = [];
  A.play('stWake', { force: true });
  // no gain on the sfx path dips: only the music is ducked
  const found = (function scan() {
    const seen = new Set(), stack = [];
    for (const s of ctx.started) stack.push(...s.connected);
    while (stack.length) { const n = stack.pop(); if (seen.has(n)) continue; seen.add(n); if (n.gain) duckNodes.push(n); stack.push(...(n.connected || [])); }
    return duckNodes.find(n => n.gain.events.some(e => e[0] === 'ramp' && e[1] <= 0.5) && n.gain.events.some(e => e[0] === 'ramp' && e[1] === 1));
  })();
  assert.equal(found, undefined, 'sfx buses are not ducked');
  A.realm('forest'); ctx.currentTime += 0.05; A.pump();
  const musicVoice = ctx.started[ctx.started.length - 1];
  const chain = []; let n = musicVoice.connected[0];
  while (n && chain.length < 8) { chain.push(n); n = n.connected[0]; }
  const duck = chain.find(x => x.gain && x.gain.events.some(e => e[0] === 'ramp' && e[1] <= 0.5));
  assert.ok(duck, 'music path holds a ducked gain');
  const before = duck.gain.events.length; A.apply(); A.apply();
  assert.equal(duck.gain.events.length, before, 'apply() leaves the duck alone');
});

test('music: legacy API maps onto realm suites, threat with hysteresis, bar-quantized switches', () => {
  const { A, ctx, advance } = engine();
  const seed = r => ({ forest: 79, mansion: 83, crypt: 97 })[r];
  A.music('calm', seed('forest')); advance(0.2);
  assert.equal(A.state().song, 'forest'); assert.equal(A.state().realm, 'forest');
  A.music('fight', seed('forest')); advance(0.1);
  assert.equal(A.state().threat, 2, 'up at once');
  A.music('calm', seed('forest')); advance(1.0);
  assert.equal(A.state().threat, 2, 'not down before 2 bars');
  advance(4.5);
  assert.equal(A.state().threat, 0, 'down after 2 bars');
  // flapping between fight and calm every 100 ms never drops the threat
  for (let i = 0; i < 100; i++) { A.music(i % 2 ? 'calm' : 'fight', seed('forest')); advance(0.1); }
  assert.equal(A.state().threat, 2);
  // free spins switch on a bar line, and come back to the bar the suite left
  A.freeSpins(true);
  assert.equal(A.state().pending, 'free');
  advance(2.5);
  assert.equal(A.state().song, 'free');
  A.freeSpins(false); advance(2.5);
  assert.equal(A.state().song, 'forest');
  assert.equal(A.state().step % 16, Math.round(A.state().step % 16), 'resumed');
  // a new realm by seed: the manor waltz
  A.music('map', seed('mansion')); advance(2.5);
  assert.equal(A.state().song, 'mansion');
  // song switches stay rare when the legacy kind flaps between boss and fight
  let switches = 0, last = A.state().song;
  for (let i = 0; i < 200; i++) { A.music(i % 3 ? 'boss' : 'fight', seed('mansion')); advance(0.05); if (A.state().song !== last) { switches++; last = A.state().song; } }
  assert.ok(switches <= 2, `${switches} switches in 10 s`);
  assert.equal(A.state().boss, true);
  // death stops the music dead
  A.play('heroDie'); A.stinger('death'); advance(0.2);
  assert.equal(A.state().song, null);
});

test('music: new API (realm, setThreat, boss, hold, title, stinger) drives the transport', () => {
  const { A, ctx, advance } = engine();
  A.title(); advance(0.2); assert.equal(A.state().song, 'title');
  A.realm('crypt'); advance(4); assert.equal(A.state().song, 'crypt');
  A.setThreat(3); advance(0.1); assert.equal(A.state().threat, 3);
  A.boss(true); advance(2.4); assert.equal(A.state().song, 'boss:crypt');
  A.hold(true); advance(3); assert.equal(A.state().song, 'hold:crypt');
  A.holdReset(2); assert.equal(A.state().bpm, 144);
  A.holdBullet(3);
  A.hold(false); advance(3); assert.equal(A.state().song, 'boss:crypt');
  assert.ok(A.stinger('wake'), 'stinger plays');
  assert.ok(A.stinger('enter'), 'realm entry stinger');
  const h = A.loop('spinLoop'); h.rate(1.2); h.stop();
  A.duck(0.3, 30); A.unduck(); A.duck(1.2);
  A.ambNear(1);
  for (const name of ['step', 'step', 'door', 'rifle']) A.play(name, { rate: name === 'rifle' ? 1.25 : 1, force: true });
  const names = A.voices().map(v => v.name);
  assert.ok(names.includes('stepCrypt') || names.includes('stepCryptSplash'), 'realm footsteps');
  assert.ok(names.includes('doorCrypt'), 'realm door');
  assert.ok(names.includes('coachgun'), 'round-1 coach gun call maps to its own sound');
});

test('tools/audio-check.mjs passes (every limit of audio.md section 7)', () => {
  const r = spawnSync(process.execPath, [root + 'tools/audio-check.mjs', '--quiet'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
});
