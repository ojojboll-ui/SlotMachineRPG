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

// Long forms: a suite is made of 8-bar sections (theme, variation, contrast, breakdown) so that it runs for a minute or
// more before it repeats. Sections share key, tempo and layers, so threat can fade layers at any point in the form.
/** Four bars of toms falling into the next section are too many; one beat of them is a signpost. */
const fill = (s, b, from) => { const n = s.barSteps; for (let i = from; i < n; i++) s.add(b * n + i, 'tom', from - i + 2, 0.34, 'drive'); };

// ------------------------------------------------------------------------------------------- The Black Wood
// D phrygian, 112 bpm, 32 bars: flute theme, the theme low in the strings with flute echoes, a wider section on the
// fourth, and a clearing where little but the drone and distant bells is left.
function blackWood() {
  const R = 50, s = song('forest', 112, 16, 32, R, true), _ = null;
  const PROG = [[0, 0, 1, 0, -2, -4, 1, 0], [0, 0, 1, 0, -2, -4, 1, 0], [5, 5, -2, -2, -4, -4, 1, 1], [0, 0, 1, 1, 0, -4, 1, 0]], tri = c => (c === 0 || c === 5 ? MIN : MAJ);
  const theme = [
    [0, 7, 8, 7, 6, 7, _, 12], [_, _, 10, 8, 7, _, 5, 3], [1, _, 1, 3, 5, 3, 1, _], [0, _, _, _, -2, 0, 1, _],
    [-2, 2, 5, 2, 0, -2, _, _], [-4, 0, 3, 7, 8, 7, 3, _], [1, 5, 8, 10, 8, 5, 1, _], [0, _, _, _, _, _, _, _],
  ];
  const wide = [
    [12, _, _, 8, 10, _, 12, _], [15, _, 13, 12, 10, _, 8, _], [10, _, _, 14, 12, _, 10, _], [14, _, 12, 10, 5, _, 2, _],
    [8, _, _, 12, 15, _, 12, _], [15, _, 13, 12, 8, _, 7, _], [13, _, _, 8, 10, _, 8, _], [5, _, 8, _, 1, _, _, _],
  ];
  const lonely = [[7, _, _, _, 6, _, 7, _], [_, _, _, _, _, _, _, _], [8, _, _, _, 5, _, 1, _], [_, _, _, _, _, _, _, _], [12, _, _, _, 7, _, 8, _], [_, _, _, _, _, _, 7, _], [5, _, _, _, 1, _, _, _], [0, _, _, _, _, _, _, _]];
  const echo = [[_, _, _, _, 19, _, 20, _], [_, _, _, _, _, _, _, _], [_, _, _, _, 20, _, 17, _], [_, _, _, _, 19, 18, 19, _]];
  for (let b = 0; b < 32; b++) {
    const sec = b >> 3, k = b % 8, c = PROG[sec][k], t = tri(c), s0 = b * 16;
    s.add(s0, 'drone', R, 0.3, 'bed'); s.add(s0, 'drone', R + 7, 0.2, 'bed');
    s.add(s0, 'organ', R + 12 + c + t[1], 0.08, 'bed'); s.add(s0 + 8, 'organ', R + 12 + c + t[2], 0.07, 'bed');
    // pulse: the plucked figure changes with the section
    const fig = [[0, 1, 0, 7, 0, 1, 0, 7], [0, 7, 12, 7, 0, 8, 12, 7], [0, t[1], t[2], 12, t[2], t[1], 0, t[2]], [0, _, _, 7, _, _, 12, _]][sec];
    fig.forEach((n, i) => { if (n !== null) s.add(s0 + i * 2, 'pluck', R + 12 + c + n, i % 4 === 0 ? 0.33 : 0.25, 'pulse'); });
    s.add(s0, 'bass', R + c, 0.5, 'pulse'); if (sec !== 3) s.add(s0 + 10, 'bass', R + c, 0.38, 'pulse');
    if (sec === 3 && k % 2 === 1) s.line(b, [19, _, 20, _, _, _, 12, _], 2, 'bell', R + 24, 0.13, 'pulse');
    s.pat(b, sec === 2 ? 'x.x...x.x.x...x.' : 'x..x..x.x..x..x.', (st) => s.add(st, 'tom', (st % 8) === 0 ? 0 : -3, 0.4, 'perc'));
    s.pat(b, sec === 1 ? '..x...x...x.x...' : '....x..x....x...', (st) => s.add(st, 'woodblock', (st % 16) === 7 ? -5 : 0, 0.3, 'perc'));
    s.pat(b, sec === 3 ? 'x.......x..x....' : sec === 2 ? 'x.x...x.x..x..x.' : 'x..x..x.x.....x.', (st) => s.add(st, 'kick', 0, 0.8, 'drive'));
    s.pat(b, sec === 3 ? '........x.......' : k === 3 ? '....x.......x..x' : '....x.......x...', (st) => s.add(st, 'snare', 0, 0.55, 'drive'));
    s.pat(b, '.x.x.x.x.x.x.x.x', (st) => s.add(st, 'hat', 0, 0.16, 'drive'));
    for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (sec === 2 ? [0, 0, 12, 0, 7, 0, 12, 7][i] : i % 2 ? 12 : 0), 0.32, 'drive');
    if (k === 0) s.add(s0, 'crash', 0, 0.28, 'drive'); if (k === 7) fill(s, b, 12);
    const mel = sec === 2 ? wide[k] : sec === 3 ? lonely[k] : theme[k];
    s.line(b, mel, 2, 'brass', R + (sec === 2 ? 0 : 12), 0.24, 'drive');
    if (sec === 1) { s.line(b, mel, 2, 'strings', R + 12, 0.3, 'lead'); s.line(b, echo[k % 4], 2, 'flute', R + 12, 0.26, 'lead'); }
    else s.line(b, mel, 2, 'flute', R + (sec === 2 ? 12 : 24), 0.42, 'lead');
    s.pat(b, 'x..x....x..x....', (st) => s.add(st, 'heart', 0, (st % 8) === 0 ? 0.6 : 0.4, 'dread'));
    s.add(s0 + 2, 'strings', R + 18 + (b % 2), 0.12, 'dread');
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Ashcombe Manor
// C harmonic minor waltz, 3/4 at 138 bpm (12-step bars), 48 bars: waltz, waltz with the box an octave down, a ballroom
// memory in the relative major, the waltz again, the clock alone in an empty house, the memory once more.
function manor() {
  const R = 48, H = SCALES.harmonic, s = song('mansion', 138, 12, 48, R, true), _ = null;
  s.trim = 1.4;
  const W = [0, 5, 7, 0, 8, 5, 7, 7], M = [3, 8, 10, 3, 5, 0, 7, 7], C = [0, 0, 1, 1, 0, 8, 7, 7], FORM = ['A', 'A2', 'B', 'A', 'C', 'B2'];
  const box = [
    [7, _, 3, _, 0, _], [5, _, 8, _, 12, _], [11, _, 7, 8, 7, 5], [3, _, _, _, _, _],
    [8, _, 12, _, 15, _], [17, 15, 12, _, 8, _], [11, _, 14, _, 11, _], [5, _, 2, _, -1, _],
  ];
  const memory = [[3, _, 7, _, 10, _], [12, _, 8, _, 15, _], [14, 12, 10, _, 5, _], [7, _, _, _, 3, _], [5, _, 8, _, 12, _], [12, 10, 7, _, 3, _], [2, _, 7, _, 11, _], [14, _, 11, _, 5, _]];
  const clock = [[0, _, _, 7, _, _], [8, _, _, 7, _, _], [1, _, _, 8, _, _], [5, _, _, 1, _, _], [0, _, _, 7, _, _], [12, _, _, 8, _, _], [11, _, _, 7, _, _], [_, _, _, _, _, _]];
  const top = [[4, 2, 0], [5, 3, 5], [6, 4, 8], [7, _, _], [7, 9, 5], [10, 9, 7], [8, 6, 4], [6, _, _]];
  for (let b = 0; b < 48; b++) {
    const sec = FORM[b >> 3], k = b % 8, mem = sec[0] === 'B', c = (mem ? M : sec === 'C' ? C : W)[k];
    const t = k === 7 ? [0, 4, 7, 10] : c === 0 || c === 5 ? MIN : MAJ, s0 = b * 12;
    s.add(s0, sec === 'B2' ? 'choir' : 'organ', R + 12 + c + t[1], 0.1, 'bed'); s.add(s0 + (mem ? 2 : 0), 'organ', R + 12 + c + t[2], 0.09, 'bed');
    s.add(s0, 'harpsi', R + c, 0.42, 'pulse');
    if (sec === 'C') { if (k % 2) s.add(s0 + 8, 'harpsi', R + 12 + c + t[2], 0.16, 'pulse'); }
    else if (mem) for (let i = 1; i < 6; i++) s.add(s0 + i * 2, 'harpsi', R + 12 + c + [0, t[1], t[2], 12, t[2], t[1]][i], 0.17, 'pulse');      // the left hand runs
    else for (const st of [4, 8]) { s.add(s0 + st, 'harpsi', R + 12 + c + t[1], 0.2, 'pulse'); s.add(s0 + st, 'harpsi', R + 12 + c + t[2], 0.18, 'pulse'); }
    s.line(b, mem ? memory[k] : sec === 'C' ? clock[k] : box[k], 2, 'musicbox', R + (sec === 'A2' ? 24 : 36) + 0.07, 0.3, 'pulse');
    for (const st of [0, 4, 8]) s.add(s0 + st, 'woodblock', st === 0 ? 5 : 0, 0.28, 'perc');
    if (sec === 'C' && k === 0) s.add(s0, 'gong', 0, 0.3, 'perc');
    s.add(s0, 'kick', 0, 0.8, 'drive'); if (mem) s.add(s0 + 6, 'kick', 0, 0.5, 'drive');
    if (sec !== 'C') s.add(s0 + 4, 'snare', 0, 0.48, 'drive'); s.add(s0 + 8, 'snare', 0, 0.42, 'drive');
    for (let i = 0; i < 6; i++) { if (i % 2) s.add(s0 + i * 2, 'hat', 0, 0.16, 'drive'); s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.3, 'drive'); }
    if (k === 0) s.add(s0, 'crash', 0, 0.26, 'drive'); if (k === 7) fill(s, b, 9);
    if (mem) {        // strings climb the chord, answered downward every other bar
      const up = [c + t[2], c + 12, c + 12 + t[1]], lo = [c + t[1], c + t[2], c + 12], ord = k % 2 ? [2, 1, 0] : [0, 1, 2];
      ord.forEach((q, i) => { s.add(s0 + i * 4, 'strings', R + 12 + up[q], 0.2, 'lead'); s.add(s0 + i * 4, 'strings', R + 12 + lo[q], 0.15, 'lead'); });
    } else if (sec === 'C') { s.add(s0, 'strings', R + 12 + c + t[2], 0.16, 'lead'); if (k % 2) s.add(s0 + 6, 'strings', R + 24 + c, 0.14, 'lead'); }
    else top[k].forEach((d, i) => { if (d === null) return; const o = sec === 'A2' ? 12 : 24; s.add(s0 + i * 4, 'strings', R + o + dg(H, d), 0.2, 'lead'); s.add(s0 + i * 4, 'strings', R + o + dg(H, d - 2), 0.15, 'lead'); });
    s.pat(b, 'x..x..x..x..', (st) => s.add(st, 'heart', 0, (st % 6) === 0 ? 0.6 : 0.4, 'dread'));
    s.add(s0, 'organ', R + 11, 0.12, 'dread');
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- The Crypt Beneath
// B-flat phrygian dominant, 84 bpm, 24 bars: the leitmotif low on brass, a procession on the fourth with the choir in
// front, then the pit: a gong, the inverted leitmotif on far bells and hardly any ground to stand on.
function crypt() {
  const R = 46, s = song('crypt', 84, 16, 24, R, true), rng = seededRng(4677), _ = null;
  const PROG = [[0, 1, 0, 5, 8, 1, 0, 0], [5, 5, 8, 8, 10, 10, 1, 1], [0, 0, 1, 1, 0, 8, 1, 0]], tri = c => (c === 5 || c === 10 ? MIN : MAJ);
  const LINES = [
    [MOTIF.slice(0, 4), MOTIF.slice(4), [1, 8, 9, 8], [7, 8, _, 13], MOTIF.slice(0, 4), MOTIF.slice(4), [8, 7, 5, 4], [0, _, _, _]],
    [[5, 8, 12, _], [10, 8, 5, _], [8, 12, 15, _], [13, 12, 8, _], [10, 13, _, 12], [10, 8, 7, _], [13, _, 8, 5], [1, _, _, _]],
    [[0, _, _, _], [_, _, _, _], [1, _, -4, _], [_, _, _, _], [0, _, _, 7], [8, _, _, _], [5, _, 1, _], [0, _, _, _]],
  ];
  for (let b = 0; b < 24; b++) {
    const sec = b >> 3, k = b % 8, c = PROG[sec][k], t = tri(c), s0 = b * 16;
    for (const st of [0, 8]) { s.add(s0 + st, 'choir', R + 12 + c, 0.2, 'bed'); s.add(s0 + st, 'choir', R + 12 + c + t[st ? 1 : 2] + 0.05, 0.16, 'bed'); }
    s.pat(b, 'x..x....x..x....', (st) => s.add(st, 'heart', 0, (st % 8) === 0 ? 0.7 : 0.45, 'pulse'));
    s.add(s0, 'bass', R + c, 0.55, 'pulse'); s.add(s0 + 8, 'bass', sec === 1 ? R + c + 7 : R + 6, 0.45, 'pulse');
    if (sec === 1) [0, t[1], t[2], t[1]].forEach((n, i) => s.add(s0 + 2 + i * 4, 'pluck', R + 12 + c + n, 0.2, 'pulse'));
    if (sec === 2 && k % 2 === 0) s.line(b, INV.map(n => (n === null ? null : n + 12)), 4, 'bell', R + 24, 0.13, 'pulse');
    if (sec === 2 && k === 0) s.add(s0, 'gong', 0, 0.45, 'perc');
    s.add(s0 + 6, 'clank', 0, 0.3, 'perc'); s.add(s0 + 14, 'clank', -2, 0.26, 'perc');
    for (let q = 0; q < 2; q++) s.add(s0 + 1 + rng.int(15), 'drip', rng.int(12) - 5, 0.2, 'perc');
    s.pat(b, sec === 2 ? 'x.........x.....' : k >= 6 ? 'x.x.x.x.x.x.x.x.' : sec === 1 ? 'x..x..x...x..x..' : 'x..x..x.x.x.....', (st) => s.add(st, 'kick', 0, 0.78, 'drive'));
    s.add(s0 + 8, 'snare', 0, 0.55, 'drive'); if (sec === 1 && k % 2) s.add(s0 + 15, 'snare', 0, 0.3, 'drive');
    for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (i % 2 ? 12 : 0), 0.34, 'drive');
    if (k === 0) s.add(s0, 'crash', 0, 0.26, 'drive'); if (k === 7) fill(s, b, 12);
    s.line(b, LINES[sec][k], 4, 'brass', R + 12, 0.34, 'lead'); if (sec === 1) s.line(b, LINES[1][k], 4, 'choir', R + 12, 0.14, 'lead');
    s.add(s0, 'strings', R + 30, 0.1, 'dread'); s.add(s0, 'strings', R + 31, 0.08, 'dread');
    s.pat(b, '....x..x....x..x', (st) => s.add(st, 'heart', 0, 0.45, 'dread'));
  }
  return finish(s);
}

// ------------------------------------------------------------------------------------------- Bosses
// One per realm, in the realm's key, 24 bpm faster (the manor in 4/4), 24 bars: the leitmotif inverted on brass over
// the fast kit, a 4-bar break, then the hunter's own call upright against it over a climbing bass, and a second break.
const BOSS = {
  forest: { R: 50, bpm: 136, scale: 'phrygian', gong: false },
  mansion: { R: 48, bpm: 162, scale: 'harmonic', gong: false },
  crypt: { R: 46, bpm: 108, scale: 'phrygdom', gong: true },
};
function boss(realm) {
  const B = BOSS[realm] || BOSS.forest, R = B.R, s = song('boss:' + realm, B.bpm, 16, 24, R, false);
  const PROG = [[0, 0, 1, 0, -4, -2, 1, 1], [0, 3, 5, 3, 0, -2, -4, 1]], answer = [null, -5, -4, -5, -7, null, -11, -12], call = [12, null, 10, 8, 7, null, 5, 3];
  for (let b = 0; b < 24; b++) {
    const s0 = b * 16, half = b >= 12 ? 1 : 0, k = b % 12;
    if (k < 8) {
      const c = PROG[half][k], t = c === 0 || c === 5 ? MIN : MAJ;
      s.pat(b, half ? 'x.x...x.x.x..x..' : 'x..x..x.x..x..x.', (st) => s.add(st, 'kick', 0, 0.85, 'drive'));
      s.pat(b, k === 7 ? '....x...x.x.xxxx' : '....x.......x..x', (st) => s.add(st, 'snare', 0, k === 7 ? 0.45 : 0.55, 'drive'));
      s.pat(b, 'xxxxxxxxxxxxxx.x', (st) => s.add(st, 'hat', 0, 0.13, 'perc'));
      s.add(s0 + 14, 'ohat', 0, 0.22, 'perc');
      s.add(s0, 'orch', c, 0.5, 'drive'); if (half && k % 2) s.add(s0 + 10, 'orch', c, 0.32, 'drive');
      for (const st of half ? [3, 6, 11] : [4, 12]) { s.add(s0 + st, 'stab', R + 12 + c + t[1], 0.22, 'bed'); s.add(s0 + st, 'stab', R + 12 + c + t[2], 0.2, 'bed'); }
      for (let i = 0; i < 8; i++) s.add(s0 + i * 2, 'dbass', R + c + (half ? [0, 0, 12, 0, 7, 0, 12, 7][i] : i % 2 ? 12 : 0), 0.38, 'pulse');
      if (half) s.line(b, k % 2 ? call : MOTIF, 2, 'brass', R + 12, 0.36, 'lead'); else s.line(b, k % 2 ? answer : INV, 2, 'brass', R + 24, 0.34, 'lead');
      if (half) s.line(b, [null, null, null, null, 12, null, 15, null].map(n => (n === null ? null : n + c)), 2, 'strings', R + 12, 0.16, 'lead');
      if (k === 0 || k === 4) s.add(s0, 'crash', 0, 0.3, 'drive');
    } else {
      // the break: pedal, choir, heartbeat, toms into the top
      const ped = half && k >= 10 ? 1 : 0;
      for (let i = 0; i < 4; i++) s.add(s0 + i * 4, 'bass', R + ped, 0.5, 'pulse');
      s.add(s0, 'choir', R + 12 + ped, 0.16, 'bed'); s.add(s0, 'choir', R + 13 + ped, 0.12, 'bed'); s.add(s0 + 8, 'choir', R + 19 + ped, 0.12, 'bed');
      s.pat(b, 'x..x....x..x....', (st) => s.add(st, 'heart', 0, 0.6, 'perc'));
      if (k === 11) for (let i = 8; i < 16; i++) s.add(s0 + i, 'tom', -(i - 8), 0.45, 'drive');
      if (B.gong && k % 2 === 0) s.add(s0, 'gong', 0, 0.5, 'drive');
      s.line(b, k % 2 ? [null, null, null, null, -6, null, -7, null] : [-12, null, null, null, null, null, null, null], 2, 'brass', R + 24, 0.26, 'lead');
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
