// The score: original pieces written as step patterns for the sampler in engine.js (audio.md section 4).
//
// A song is { id, bpm, barSteps, bars, steps, root, layered, events: [step, voice, midi, gain, layer] }.
// voice is an instrument (INSTRUMENTS) or a drum (DRUMS; for drums `midi` is a pitch shift in semitones, 0 = as built).
// Layers are mixed by threat: bed (pad/drone), pulse (bass ostinato + arp), perc (light percussion), drive (full kit,
// driving bass, combat doubling), lead (melody), dread (heartbeat and a dissonant tone for low HP).
// Realm suites keep one tempo, key and progression for exploring and fighting, so combat is layers fading in on the
// same song, never a restart. Everything here is data: the same id always gives the same events.

import { seededRng } from '../rng.js';

export const LAYERS = ['bed', 'pulse', 'perc', 'drive', 'lead', 'dread'];
/** Layer gains per threat level for realm suites (audio.md 4.1). */
export const THREAT_GAINS = [
  { bed: 1, pulse: 0.7, perc: 0, drive: 0, lead: 0.5, dread: 0 },     // 0 explore: nothing awake
  { bed: 0.8, pulse: 1, perc: 1, drive: 0, lead: 0, dread: 0 },       // 1 alert: awake enemy near, none adjacent
  { bed: 0.5, pulse: 1, perc: 1, drive: 1, lead: 1, dread: 0 },       // 2 combat
  { bed: 0.3, pulse: 1, perc: 1, drive: 1, lead: 0.6, dread: 1 },     // 3 desperate: combat and HP < 30 %
];
/** Songs that are not realm suites play every layer; only dread follows threat 3 (bosses). */
export const FULL_GAINS = t => ({ bed: 1, pulse: 1, perc: 1, drive: 1, lead: 1, dread: t >= 3 ? 1 : 0 });

const SCALES = {
  phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], phrygdom: [0, 1, 4, 5, 7, 8, 10],
  hungarian: [0, 2, 3, 6, 7, 8, 11], aeolian: [0, 2, 3, 5, 7, 8, 10],
};
const dg = (scale, d) => scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
const MIN = [0, 3, 7], MAJ = [0, 4, 7];
/** "The Hunter's Call", the leitmotif: 1 5 b6 5 #4 5 . 1 (eighth notes). Bosses play it inverted. */
export const MOTIF = [0, 7, 8, 7, 6, 7, null, 12];
const INV = MOTIF.map(n => n === null ? null : -n);

function song(id, bpm, barSteps, bars, root, layered) {
  const s = { id, bpm, barSteps, bars, steps: bars * barSteps, root, layered, trim: 1, events: [] };
  s.add = (step, voice, midi, g, layer) => s.events.push([step, voice, midi, g, layer]);
  /** pattern string per bar: every non-'.' character fires fn(step-in-bar, char) */
  s.pat = (bar, str, fn) => { for (let i = 0; i < str.length && i < barSteps; i++) if (str[i] !== '.') fn(bar * barSteps + i, str[i]); };
  /** a melody: notes (semitones or null) each `len` steps long, starting at bar `bar` */
  s.line = (bar, notes, len, voice, base, g, layer) => notes.forEach((n, i) => { if (n !== null) s.add(bar * barSteps + i * len, voice, base + n, g, layer); });
  return s;
}
function finish(s) { delete s.add; delete s.pat; delete s.line; s.events.sort((a, b) => a[0] - b[0]); return s; }

// ------------------------------------------------------------------------------------------- The Black Wood
// D phrygian, 112 bpm. Drone and a plucked ostinato in the trees; tribal toms when something stirs; flute melody
// that turns to brass when the fight is on.
function blackWood() {
  const R = 50, s = song('forest', 112, 16, 8, R, true);
  const prog = [0, 0, 1, 0, -2, -4, 1, 0], tri = c => (c === 0 ? MIN : MAJ);
  const flute = [
    [0, 7, 8, 7, 6, 7, null, 12], [null, null, 10, 8, 7, null, 5, 3], [1, null, 1, 3, 5, 3, 1, null], [0, null, null, null, -2, 0, 1, null],
    [-2, 2, 5, 2, 0, -2, null, null], [-4, 0, 3, 7, 8, 7, 3, null], [1, 5, 8, 10, 8, 5, 1, null], [0, null, null, null, null, null, null, null],
  ];
  for (let b = 0; b < 8; b++) {
    const c = prog[b], t = tri(c), s0 = b * 16;
    // bed: D pedal drone (D3 + A3, phone-audible register) and a soft organ colour on the chord
    s.add(s0, 'drone', R, 0.3, 'bed'); s.add(s0, 'drone', R + 7, 0.2, 'bed');
    s.add(s0, 'organ', R + 12 + c + t[1], 0.08, 'bed'); s.add(s0 + 8, 'organ', R + 12 + c + t[2], 0.07, 'bed');
    // pulse: pluck ostinato 1 . b2 . 1 . 5 . over the chord root, bass on 1 and the and-of-3
    [0, 1, 0, 7, 0, 1, 0, 7].forEach((n, i) => s.add(s0 + i * 2, 'pluck', R + 12 + c + n, i % 4 === 0 ? 0.33 : 0.25, 'pulse'));
    s.add(s0, 'bass', R + c, 0.5, 'pulse'); s.add(s0 + 10, 'bass', R + c, 0.38, 'pulse');
    // perc: tribal toms x..x..x. and a woodblock backbeat
    s.pat(b, 'x..x..x.x..x..x.', (st) => s.add(st, 'tom', (st % 8) === 0 ? 0 : -3, 0.4, 'perc'));
    s.pat(b, '....x..x....x...', (st) => s.add(st, 'woodblock', (st % 16) === 7 ? -5 : 0, 0.3, 'perc'));
    // drive: full kit, bass octaves, brass doubling the melody an octave down
    s.pat(b, 'x..x..x.x.....x.', (st) => s.add(st, 'kick', 0, 0.8, 'drive'));
    s.pat(b, '....x.......x...', (st) => s.add(st, 'snare', 0, 0.55, 'drive'));
    s.pat(b, '.x.x.x.x.x.x.x.x', (st) => s.add(st, 'hat', 0, 0.16, 'drive'));
    for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.32, 'drive');
    if (b % 4 === 0) s.add(s0, 'crash', 0, 0.28, 'drive');
    s.line(b, flute[b], 2, 'brass', R + 12, 0.24, 'drive');
    // lead: flute
    s.line(b, flute[b], 2, 'flute', R + 24, 0.42, 'lead');
    // dread: heartbeat and a tritone that will not resolve
    s.pat(b, 'x..x....x..x....', (st, ch) => s.add(st, 'heart', 0, (st % 8) === 0 ? 0.6 : 0.4, 'dread'));
    s.add(s0 + 2, 'strings', R + 18 + (b % 2), 0.12, 'dread');
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Ashcombe Manor
// C harmonic minor waltz, 3/4 at 138 bpm (12-step bars). Organ, harpsichord oom-pah-pah and a music box that is a
// few cents out of tune; strings in thirds when the house turns on you; the clock never stops.
function manor() {
  const R = 48, H = SCALES.harmonic, s = song('mansion', 138, 12, 8, R, true);
  s.trim = 1.4;
  const prog = [0, 5, 7, 0, 8, 5, 7, 7], tri = (c, b) => (b === 7 ? [0, 4, 7, 10] : c === 7 || c === 8 ? MAJ : MIN);
  const box = [
    [7, null, 3, null, 0, null], [5, null, 8, null, 12, null], [11, null, 7, 8, 7, 5], [3, null, null, null, null, null],
    [8, null, 12, null, 15, null], [17, 15, 12, null, 8, null], [11, null, 14, null, 11, null], [5, null, 2, null, -1, null],
  ];
  const top = [[4, 2, 0], [5, 3, 5], [6, 4, 8], [7, null, null], [7, 9, 5], [10, 9, 7], [8, 6, 4], [6, null, null]];
  for (let b = 0; b < 8; b++) {
    const c = prog[b], t = tri(c, b), s0 = b * 12;
    s.add(s0, 'organ', R + 12 + c + t[1], 0.1, 'bed'); s.add(s0, 'organ', R + 12 + c + t[2], 0.09, 'bed');
    // pulse: oom-pah-pah and the music box (detuned x1.004, about 7 cents sharp)
    s.add(s0, 'harpsi', R + c, 0.42, 'pulse');
    for (const st of [4, 8]) { s.add(s0 + st, 'harpsi', R + 12 + c + t[1], 0.2, 'pulse'); s.add(s0 + st, 'harpsi', R + 12 + c + t[2], 0.18, 'pulse'); }
    s.line(b, box[b], 2, 'musicbox', R + 36 + 0.07, 0.3, 'pulse');
    // perc: tick-tock on every beat
    for (const st of [0, 4, 8]) s.add(s0 + st, 'woodblock', st === 0 ? 5 : 0, 0.28, 'perc');
    // drive: kick on 1, snare on 2 and 3, eighth hats, bass in octaves
    s.add(s0, 'kick', 0, 0.8, 'drive'); s.add(s0 + 4, 'snare', 0, 0.48, 'drive'); s.add(s0 + 8, 'snare', 0, 0.42, 'drive');
    for (let i = 0; i < 6; i++) { if (i % 2) s.add(s0 + i * 2, 'hat', 0, 0.16, 'drive'); s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.3, 'drive'); }
    if (b % 4 === 0) s.add(s0, 'crash', 0, 0.26, 'drive');
    // lead: strings in diatonic thirds
    top[b].forEach((d, i) => { if (d === null) return; s.add(s0 + i * 4, 'strings', R + 24 + dg(H, d), 0.2, 'lead'); s.add(s0 + i * 4, 'strings', R + 24 + dg(H, d - 2), 0.15, 'lead'); });
    // dread: heartbeat and a minor-second cluster under everything
    s.pat(b, 'x..x..x..x..', (st) => s.add(st, 'heart', 0, (st % 6) === 0 ? 0.6 : 0.4, 'dread'));
    s.add(s0, 'organ', R + 11, 0.12, 'dread');
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- The Crypt Beneath
// B-flat phrygian dominant, 84 bpm. A choir that breathes, a heartbeat, the bass walking root to tritone, chains
// and drips; brass carries the leitmotif low.
function crypt() {
  const R = 46, s = song('crypt', 84, 16, 8, R, true), rng = seededRng(4677);
  const prog = [0, 1, 0, 5, 8, 1, 0, 0], tri = c => (c === 5 ? MIN : MAJ);
  const brass = [MOTIF.slice(0, 4), MOTIF.slice(4), [1, 8, 9, 8], [7, 8, null, 13], MOTIF.slice(0, 4), MOTIF.slice(4), [8, 7, 5, 4], [0, null, null, null]];
  for (let b = 0; b < 8; b++) {
    const c = prog[b], t = tri(c), s0 = b * 16;
    for (const st of [0, 8]) { s.add(s0 + st, 'choir', R + 12 + c, 0.2, 'bed'); s.add(s0 + st, 'choir', R + 12 + c + t[st ? 1 : 2] + 0.05, 0.16, 'bed'); }
    // pulse: lub-dub and the tritone pedal
    s.pat(b, 'x..x....x..x....', (st) => s.add(st, 'heart', 0, (st % 8) === 0 ? 0.7 : 0.45, 'pulse'));
    s.add(s0, 'bass', R + c, 0.55, 'pulse'); s.add(s0 + 8, 'bass', R + 6, 0.45, 'pulse');
    // perc: chains on 7 and 15, two drips a bar at seeded places
    s.add(s0 + 6, 'clank', 0, 0.3, 'perc'); s.add(s0 + 14, 'clank', -2, 0.26, 'perc');
    for (let k = 0; k < 2; k++) s.add(s0 + 1 + rng.int(15), 'drip', rng.int(12) - 5, 0.2, 'perc');
    // drive: kick pattern (eighths in the last two bars), half-time snare, distorted bass
    s.pat(b, b >= 6 ? 'x.x.x.x.x.x.x.x.' : 'x..x..x.x.x.....', (st) => s.add(st, 'kick', 0, 0.78, 'drive'));
    s.add(s0 + 8, 'snare', 0, 0.55, 'drive');
    for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.34, 'drive');
    if (b % 4 === 0) s.add(s0, 'crash', 0, 0.26, 'drive');
    // lead: the leitmotif on low brass, quarter notes
    s.line(b, brass[b], 4, 'brass', R + 12, 0.34, 'lead');
    // dread: a high cluster a tritone away and the heart racing
    s.add(s0, 'strings', R + 30, 0.1, 'dread'); s.add(s0, 'strings', R + 31, 0.08, 'dread');
    s.pat(b, '....x..x....x..x', (st) => s.add(st, 'heart', 0, 0.45, 'dread'));
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Bosses
// One per realm, in the realm's key, 24 bpm faster (the manor in 4/4): 8 bars of the leitmotif inverted on brass
// over the fast kit, an orchestra hit on every downbeat and choir stabs on 2 and 4, then a 4-bar break.
const BOSS = {
  forest: { R: 50, bpm: 136, scale: 'phrygian', gong: false },
  mansion: { R: 48, bpm: 162, scale: 'harmonic', gong: false },
  crypt: { R: 46, bpm: 108, scale: 'phrygdom', gong: true },
};
function boss(realm) {
  const B = BOSS[realm] || BOSS.forest, R = B.R, s = song('boss:' + realm, B.bpm, 16, 12, R, false);
  const prog = [0, 0, 1, 0, -4, -2, 1, 1], answer = [null, -5, -4, -5, -7, null, -11, -12];
  for (let b = 0; b < 12; b++) {
    const s0 = b * 16;
    if (b < 8) {
      const c = prog[b], t = c === 0 ? MIN : MAJ;
      s.pat(b, 'x..x..x.x..x..x.', (st) => s.add(st, 'kick', 0, 0.85, 'drive'));
      s.pat(b, '....x.......x..x', (st) => s.add(st, 'snare', 0, 0.55, 'drive'));
      s.pat(b, 'xxxxxxxxxxxxxx.x', (st) => s.add(st, 'hat', 0, 0.13, 'perc'));
      s.add(s0 + 14, 'ohat', 0, 0.22, 'perc');
      s.add(s0, 'orch', c, 0.5, 'drive');
      for (const st of [4, 12]) { s.add(s0 + st, 'stab', R + 12 + c + t[1], 0.22, 'bed'); s.add(s0 + st, 'stab', R + 12 + c + t[2], 0.2, 'bed'); }
      for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.38, 'pulse');
      s.line(b, b % 2 ? answer : INV, 2, 'brass', R + 24, 0.34, 'lead');
      if (b === 0 || b === 4) s.add(s0, 'crash', 0, 0.3, 'drive');
    } else {
      // the break: pedal, choir, heartbeat, toms into the top
      for (let i = 0; i < 4; i++) s.add(s0 + i * 4, 'bass', R, 0.5, 'pulse');
      s.add(s0, 'choir', R + 12, 0.16, 'bed'); s.add(s0, 'choir', R + 13, 0.12, 'bed'); s.add(s0 + 8, 'choir', R + 19, 0.12, 'bed');
      s.pat(b, 'x..x....x..x....', (st) => s.add(st, 'heart', 0, 0.6, 'perc'));
      if (b === 11) for (let i = 8; i < 16; i++) s.add(s0 + i, 'tom', -(i - 8), 0.45, 'drive');
      if (B.gong && b % 2 === 0) s.add(s0, 'gong', 0, 0.5, 'drive');
      s.line(b, b % 2 ? [null, null, null, null, -6, null, -7, null] : [-12, null, null, null, null, null, null, null], 2, 'brass', R + 24, 0.26, 'lead');
    }
    s.add(s0, 'strings', R + 18, 0.1, 'dread'); s.pat(b, '....x..x....x..x', (st) => s.add(st, 'heart', 0, 0.4, 'dread'));
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Blood Moon (free spins)
// The one reward piece: D Hungarian minor at 150, four on the floor, arps two octaves up, the leitmotif on the lead.
function bloodMoon() {
  const R = 50, s = song('free', 150, 16, 8, R, false);
  const prog = [0, 0, -4, -4, 5, 5, 7, 7], tri = c => (c === 5 || c === 0 ? MIN : MAJ);
  const ans = [12, 11, 8, 7, 8, 7, 3, 2];
  for (let b = 0; b < 8; b++) {
    const c = prog[b], t = tri(c), s0 = b * 16;
    for (const n of t) s.add(s0, 'organ', R + 12 + c + n, 0.07, 'bed');
    s.pat(b, 'x...x...x...x...', (st) => s.add(st, 'kick', 0, 0.8, 'drive'));
    s.pat(b, '....x.......x...', (st) => s.add(st, 'snare', 0, 0.42, 'drive'));
    s.pat(b, '..x...x...x...x.', (st) => s.add(st, 'ohat', 0, 0.22, 'perc'));
    if (b % 4 === 0) s.add(s0, 'crash', 0, 0.3, 'drive');
    const arp = [0, t[1], t[2], 12, t[2], t[1]];
    for (let i = 0; i < 16; i++) s.add(s0 + i, 'pluck', R + 24 + c + arp[i % 6], 0.17, 'pulse');
    for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'bass', R + c + (i % 2 ? 12 : 0), 0.42, 'pulse');
    s.line(b, b % 2 ? ans : MOTIF, 2, 'lead', R + 24, 0.3, 'lead');
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Hold & Spin
// No melody: bass ostinato, hats and a heartbeat. The engine adds one music-box note per bullet landed and raises
// the tempo 12 bpm on every respin reset (120 to 168).
export const HOLD_SCALE = SCALES.harmonic;
function hold(realm) {
  const R = (BOSS[realm] || BOSS.forest).R, s = song('hold:' + realm, 120, 16, 2, R, false);
  for (let b = 0; b < 2; b++) {
    s.pat(b, 'x.x.x.x.x.x.x.x.', (st) => s.add(st, 'bass', R + ((st % 16) >= 12 ? 1 : 0), (st % 4) === 0 ? 0.7 : 0.5, 'pulse'));
    s.pat(b, 'xxxxxxxxxxxxxxxx', (st) => s.add(st, 'hat', 0, (st % 4) === 2 ? 0.2 : 0.12, 'perc'));
    s.pat(b, 'x..x....x..x....', (st) => s.add(st, 'heart', 0, (st % 8) === 0 ? 0.8 : 0.55, 'drive'));
    s.add(b * 16, 'drone', R + 12, 0.22, 'bed');
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Title / attract
// A aeolian turning harmonic at bar 5, 96 bpm, 16 bars: organ and bell arp, the leitmotif on brass from bar 3, the
// kit from bar 5 with a crash.
function title() {
  const R = 45, s = song('title', 96, 16, 16, R, false);
  const prog = [0, 8, 3, 10, 0, 5, 7, 0, 8, 5, 7, 7, 0, 8, 5, 7], tri = (c, b) => (c === 0 || c === 5 ? MIN : MAJ);
  const answers = [[12, null, 10, 8, 7, null, null, null], [8, 7, 5, 3, 2, null, -1, null], [3, 2, 0, null, -1, null, 0, null]];
  for (let b = 0; b < 16; b++) {
    const c = prog[b], t = tri(c, b), s0 = b * 16;
    for (const st of [0, 8]) for (const n of [t[1], t[2]]) s.add(s0 + st, 'organ', R + 12 + c + n, 0.08, 'bed');
    const arp = [0, t[1], t[2], 12, t[2], t[1], 0, t[1]];
    arp.forEach((n, i) => s.add(s0 + i * 2, 'bell', R + 24 + c + n, 0.14, 'pulse'));
    s.add(s0, 'bass', R + c, 0.42, 'pulse'); s.add(s0 + 8, 'bass', R + c, 0.3, 'pulse');
    if (b >= 2) s.line(b, b % 2 === 0 ? (b >= 4 && b % 8 === 6 ? INV.map(n => n === null ? null : n + 12) : MOTIF) : answers[(b >> 1) % 3], 2, 'brass', R + 24, 0.3, 'lead');
    if (b >= 4) {
      s.pat(b, 'x.....x.x.......', (st) => s.add(st, 'kick', 0, 0.75, 'drive'));
      s.pat(b, '....x.......x...', (st) => s.add(st, 'snare', 0, 0.45, 'drive'));
      s.pat(b, 'x.x.x.x.x.x.x.x.', (st) => s.add(st, 'hat', 0, 0.14, 'perc'));
      for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.26, 'drive');
      if (b === 4 || b === 12) s.add(s0, 'crash', 0, 0.35, 'drive');
    }
    if (b % 4 === 3) for (let i = 12; i < 16; i++) s.add(s0 + i, 'tom', 3 - (i - 12) * 2, 0.4, 'perc');
  }
  return finish(s);
}

const MAKERS = { forest: blackWood, mansion: manor, crypt, free: bloodMoon, title };
export const REALM_IDS = ['forest', 'mansion', 'crypt'];
export const SONG_IDS = ['title', 'forest', 'mansion', 'crypt', 'free', ...REALM_IDS.map(r => 'boss:' + r), ...REALM_IDS.map(r => 'hold:' + r)];
const cache = new Map();
/** A song by id ('title', 'forest', 'mansion', 'crypt', 'free', 'boss:<realm>', 'hold:<realm>'), with byStep built. */
export function makeSuite(id) {
  if (!cache.has(id)) cache.set(id, composeSong(id));
  return cache.get(id);
}
/** Compose a song afresh (no cache). Deterministic: the same id always gives the same events. */
export function composeSong(id) {
  const [k, realm] = id.split(':');
  const s = k === 'boss' ? boss(realm) : k === 'hold' ? hold(realm) : (MAKERS[k] || blackWood)();
  s.byStep = []; for (const e of s.events) (s.byStep[e[0]] ||= []).push(e);
  return s;
}
/** The realm a legacy music kind stood for (app.js before round 2b: forest=calm, manor=map, crypt=title). */
export const LEGACY_KIND_REALM = { calm: 'forest', map: 'mansion', title: 'crypt' };
