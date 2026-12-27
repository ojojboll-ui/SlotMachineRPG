// Sounds the dungeon adds to the One-Armed Hero set: weapons, hit confirms, spells, reels, respin and gamble cues,
// doors, footsteps, keys, pickups, stingers and the things in the dark (voices.js). Recipes follow audio.md section 5.
// SFX_META says how loud each sound is built (a loudness category, levelled in engine.js), which mixer bus it
// plays on and its voice priority.

import { SFX, DRUMS, INSTRUMENTS, normalize, phone, fm, noise, sweep, mix, crush, drive, gain, lpf, hpf, am, echo, reverse, env, loopable, formant, resample, fit, seq, chord, mtof, rnd, SR } from './dsp.js';
import { VOICE_SFX, VOICE_TYPES } from './voices.js';

const twice = (b, g = 1, at = 0.04) => mix([b, g], [b, g * 0.85, at]);
const clamp = () => crush(mix([fm({ f: 300, dur: 0.09, ratio: 2.76, index: 4, indexDecay: 20, d: 0.08, s: 0, r: 0.01 }), 0.8], [noise({ dur: 0.04, lp: 0.5, decay: 70 }), 0.5]), 8);
const bellHit = (f, d = 0.3) => fm({ f, dur: d + 0.02, ratio: 3.5, index: 2, indexDecay: 5, d, s: 0, r: 0.02 });
const keyHits = () => mix(...[2200, 2900, 2500].map((f, i) => [fm({ f: f * (1 + rnd() * 0.02), dur: 0.15, ratio: 3.7, index: 2, indexDecay: 8, d: 0.14, s: 0, r: 0.01 }), 0.4, i * (0.05 + rnd() * 0.01 + 0.01)]));

// ------------------------------------------------------------------------------------------- player weapons
const barrel = () => mix([noise({ dur: 0.3, lp: 0.8, decay: 25 }), 1], [noise({ dur: 0.55, lp: 0.25, hp: 0.03, decay: 6 }), 1.4], [sweep({ dur: 0.35, f0: 420, f1: 160, curve: 16, decay: 12 }), 0.7], [sweep({ dur: 0.4, f0: 140, f1: 55, curve: 14, decay: 10 }), 0.45]);
const rifleShot = () => hpf(crush(drive(normalize(mix([noise({ dur: 0.06, lp: 1, hp: 0.5, decay: 140 }), 0.8], [sweep({ dur: 0.4, f0: 110, f1: 35, curve: 10, decay: 9 }), 0.6], [sweep({ dur: 0.22, f0: 260, f1: 120, curve: 18, decay: 14 }), 0.7], [noise({ dur: 0.45, lp: 0.55, hp: 0.02, decay: 9 }), 1]), 0.9), 2.4), 8, 2), 0.02);

Object.assign(SFX, {
  // kept from round 1 (names the UI already uses)
  click2: () => crush(mix([noise({ dur: 0.03, lp: 1, hp: 0.6, decay: 150 }), 0.6], [fm({ f: 2400, dur: 0.03, ratio: 1.5, index: 2, d: 0.02, s: 0, r: 0.005 }), 0.3]), 6),
  door:   () => crush(mix([sweep({ dur: 0.5, f0: 90, f1: 60, curve: 2, decay: 3, a: 0.05 }), 0.6], [noise({ dur: 0.5, lp: 0.08, decay: 5, a: 0.05 }), 0.9], [fm({ f: 310, dur: 0.4, ratio: 1.01, index: 3, vib: 0.05, a: 0.1, d: 0.3, s: 0, r: 0.05 }), 0.18], [sweep({ dur: 0.1, f0: 220, f1: 110, curve: 30, decay: 30 }), 0.4, 0.42]), 8, 2),
  step:   () => crush(mix([noise({ dur: 0.07, lp: 0.15, decay: 45 }), 1], [noise({ dur: 0.01, lp: 1, hp: 0.5, decay: 300 }), 0.3]), 6, 2),
  unlock: () => crush(mix([fm({ f: 1200, dur: 0.06, ratio: 2.7, index: 2, d: 0.05, s: 0, r: 0.01 }), 0.6], [fm({ f: 900, dur: 0.1, ratio: 2.7, index: 2, d: 0.08, s: 0, r: 0.01 }), 0.6, 0.12], [noise({ dur: 0.05, lp: 0.5, decay: 60 }), 0.5, 0.12]), 8),
  growl:  () => crush(phone(drive(mix([fm({ f: 55, dur: 0.9, ratio: 0.51, index: 7, indexDecay: 1, fb: 0.95, vib: 0.08, a: 0.15, d: 0.6, s: 0.2, r: 0.2 }), 1], [fm({ f: 165, dur: 0.8, ratio: 0.5, index: 3, fb: 0.6, vib: 0.08, a: 0.15, d: 0.5, s: 0.2, r: 0.2 }), 0.4], [noise({ dur: 0.9, lp: 0.08, decay: 3, a: 0.2 }), 0.7]), 2)), 7, 3),
  bump:   () => crush(mix([sweep({ dur: 0.1, f0: 110, f1: 60, curve: 30, decay: 30 }), 1], [sweep({ dur: 0.06, f0: 240, f1: 150, curve: 40, decay: 50 }), 0.4], [noise({ dur: 0.02, lp: 0.6, hp: 0.2, decay: 150 }), 0.3]), 7, 2),
  chest:  () => crush(mix([sweep({ dur: 0.35, f0: 140, f1: 220, curve: 4, decay: 6, a: 0.05 }), 0.5], [noise({ dur: 0.3, lp: 0.2, decay: 8 }), 0.6], [fm({ f: 280, dur: 0.35, ratio: 1.01, index: 2.5, vib: 0.08, a: 0.06, d: 0.25, s: 0, r: 0.05 }), 0.2]), 8, 2),
  sabre:    () => crush(mix([am(noise({ dur: 0.16, lp: 0.9, hp: 0.5, decay: 26, a: 0.03 }), 40, 0.3), 0.9], [fm({ f: 1850, dur: 0.27, ratio: 3.71, index: 3, indexDecay: 12, a: 0.003, d: 0.25, s: 0, r: 0.02 }), 0.28, 0.02], [sweep({ dur: 0.1, f0: 2600, f1: 1500, curve: 25, decay: 30 }), 0.12]), 7, 1),
  revolver: () => mix([crush(drive(mix([noise({ dur: 0.03, lp: 1, hp: 0.45, decay: 120 }), 1], [sweep({ dur: 0.3, f0: 240, f1: 70, curve: 35, decay: 22 }), 0.9], [noise({ dur: 0.35, lp: 0.35, decay: 10 }), 0.5]), 2.5), 8, 2), 1], [SFX.click2(), 0.3, 0.32]),
  coachgun: () => mix([hpf(crush(drive(normalize(mix([barrel(), 1], [barrel(), 0.9, 0.025]), 0.9), 2.6), 7, 3), 0.02), 1], [crush(mix([fm({ f: 900, dur: 0.08, ratio: 2.7, index: 2, indexDecay: 20, d: 0.07, s: 0, r: 0.01 }), 0.7], [noise({ dur: 0.05, lp: 0.6, hp: 0.2, decay: 80 }), 0.5]), 7), 0.35, 0.6]),
  rifle:    () => mix([echo(rifleShot(), 0.18, 0.35, 2, 0.3), 1], [SFX.click2(), 0.3, 0.7], [SFX.click2(), 0.28, 0.85]),
  dryfire:  () => mix([resample(SFX.click2(), 0.7), 1], [crush(fm({ f: 110, dur: 0.06, ratio: 1, index: 4, fb: 0.7, d: 0.05, s: 0, r: 0.01 }), 6, 2), 0.3]),
  // hit confirms by e.mod: normal `hit`, `hitWeak` (heavy + a bright "it works" ping), `hitResist` (dull thunk)
  hitWeak:  () => crush(mix([SFX.heavy(), 1], [bellHit(1568), 0.5, 0.06]), 8),
  hitResist: () => mix([lpf(SFX.block(), 0.2), 1], [resample(SFX.hit(), 0.8), 0.4]),
  miss:     () => resample(SFX.slash(), 1.3),
  ward:     () => crush(mix([seq('bell', [79, 86], 0.05, 0.4), 1], [sweep({ dur: 0.3, f0: 300, f1: 900, curve: 6, decay: 6, a: 0.03 }), 0.25]), 8),
  outOfRange: () => crush(mix([fm({ f: 330, dur: 0.08, ratio: 1, index: 2, d: 0.07, s: 0, r: 0.01 }), 0.6], [fm({ f: 247, dur: 0.12, ratio: 1, index: 2, d: 0.11, s: 0, r: 0.01 }), 0.6, 0.08]), 6),

  // ----------------------------------------------------------------------------------------- spells and items
  banish:   () => fit(mix([reverse(sweep({ dur: 0.35, f0: 200, f1: 1200, curve: 6, decay: 2 })), 0.5], [seq('bell', [84, 90, 96], 0.03, 0.4), 1, 0.33], [SFX.hit(), 0.7, 0.35]), 0.8),
  flame:    () => {
    const crackles = Array.from({ length: 10 }, (_, i) => [noise({ dur: 0.012, lp: 1, hp: 0.6, decay: 200 }), 0.7, 0.05 + i * 0.09 + rnd() * 0.03]);
    return crush(mix([am(noise({ dur: 1.1, lp: 0.35, a: 0.05, decay: 3 }), 18, 0.5, 'rnd'), 1], [fm({ f: 73, dur: 1.0, ratio: 1, index: 3, indexDecay: 1, fb: 0.9, a: 0.05, d: 0.8, s: 0.3, r: 0.15 }), 0.45], [sweep({ dur: 0.5, f0: 120, f1: 260, curve: 5, decay: 5 }), 0.3], ...crackles), 7, 3);
  },
  leech:    () => fit(mix([am(sweep({ dur: 0.8, f0: 900, f1: 150, curve: 4, decay: 2 }), 12, 0.6), 0.6], [DRUMS.heart(), 0.8, 0.1], [DRUMS.heart(), 0.6, 0.38], [reverse(SFX.heal()), 0.4, 0.3]), 0.9),
  dread:    () => crush(mix([fm({ f: 147, dur: 1.4, ratio: 1.41, index: 3, indexDecay: 0.6, vib: 0.05, a: 0.3, d: 0.8, s: 0.4, r: 0.3 }), 0.4], [fm({ f: 156, dur: 1.4, ratio: 1, index: 2, indexDecay: 0.6, vib: 0.05, a: 0.3, d: 0.8, s: 0.4, r: 0.3 }), 0.4], [fm({ f: 208, dur: 1.4, ratio: 2, index: 2, indexDecay: 0.6, vib: 0.06, a: 0.35, d: 0.8, s: 0.4, r: 0.3 }), 0.3], [reverse(DRUMS.crash()), 0.4, 0.4]), 8, 2),
  medkit:   () => fit(mix([am(noise({ dur: 0.15, lp: 1, hp: 0.5, decay: 10 }), 40, 0.8, 'rnd'), 0.8], [SFX.heal(), 0.8, 0.12]), 0.6),
  enemyHeal: () => reverse(resample(SFX.heal(), 0.7)),
  summon:   () => crush(mix([reverse(DRUMS.crash()), 0.6], [fm({ f: 62, dur: 1.1, ratio: 0.5, index: 6, indexDecay: 0.5, fb: 0.8, a: 0.5, d: 0.5, s: 0.4, r: 0.1, vib: 0.06 }), 0.7], [fm({ f: 124, dur: 1.1, ratio: 1.41, index: 2, a: 0.6, d: 0.4, s: 0.4, r: 0.1 }), 0.4]), 7, 3),
  intentAim: () => crush(mix([SFX.click2(), 0.7], [fm({ f: 1300, dur: 0.06, ratio: 2.76, index: 3, indexDecay: 30, d: 0.05, s: 0, r: 0.01 }), 0.4, 0.07], [noise({ dur: 0.03, lp: 0.8, hp: 0.3, decay: 100 }), 0.4, 0.07]), 7),
  intentWindup: () => crush(drive(mix([sweep({ dur: 0.6, f0: 60, f1: 140, curve: 3, decay: 2, a: 0.2 }), 0.8], [noise({ dur: 0.6, lp: 0.15, decay: 2, a: 0.3 }), 0.6], [fm({ f: 120, dur: 0.6, ratio: 0.5, index: 5, fb: 0.8, a: 0.3, d: 0.2, s: 0.6, r: 0.1 }), 0.5]), 2), 7, 3),

  // ----------------------------------------------------------------------------------------- reels, respin, gamble
  // 0.5 s seamless motor + ratchet: 56 Hz motor (28 whole cycles) and 12 ticks at 24 Hz, so the loop has no seam.
  spinLoop: () => {
    const b = mix([fm({ f: 56, dur: 0.5, ratio: 2, index: 2.2, indexDecay: 0, a: 0, d: 0, s: 1, r: 0 }), 0.14]);
    for (let k = 0; k < 12; k++) { const t = noise({ dur: 0.012, lp: 1, hp: 0.6, decay: 300 }), o = Math.round(k * SR / 24); for (let i = 0; i < t.length && o + i < b.length; i++) b[o + i] += t[i] * 0.8; }
    return crush(b, 8);
  },
  nearMiss: () => env(crush(mix([sweep({ dur: 1.2, f0: 200, f1: 800, curve: 1.2, decay: 0, a: 0.3 }), 0.5], [DRUMS.heart(), 0.8], [DRUMS.heart(), 0.55, 0.22], [DRUMS.heart(), 0.8, 0.6], [DRUMS.heart(), 0.55, 0.82]), 8), [[0, 0], [0.01, 1], [1.17, 1], [1.2, 0]]),
  winMed:   () => mix([seq('brass', [67, 72, 76], 0.08, 0.5), 1], [seq('bell', [84, 88], 0.08, 0.35), 1, 0.24]),
  holdReset: () => seq('bell', [79, 79, 84], 0.06, 0.5),
  holdTick: () => resample(SFX.bump(), 0.7),
  respinOffer: () => fit(seq('lead', [76, 83], 0.09, 0.5), 0.25),
  respinBuy: () => mix([SFX.buy(), 0.8], ...[0, 1, 2, 3].map(i => [clamp(), 0.6, 0.12 + i * 0.05])),
  // 0.2 s loop: 523 / 659 Hz square-ish flicker, 100 ms each, every note enveloped to silence at its edges
  gambleLoop: () => crush(mix([fm({ f: 523.25, dur: 0.1, ratio: 1, index: 1.6, indexDecay: 0, fb: 0.9, a: 0.004, d: 0, s: 1, r: 0.012 }), 0.6], [fm({ f: 659.25, dur: 0.1, ratio: 1, index: 1.6, indexDecay: 0, fb: 0.9, a: 0.004, d: 0, s: 1, r: 0.012 }), 0.6, 0.1]), 7),
  collect:  () => mix([SFX.coin(), 0.7], [SFX.coin(), 0.6, 0.07], [SFX.coin(), 0.5, 0.14], ...[0, 1, 2, 3, 4].map(i => [SFX.count(), 0.4, 0.22 + i * 0.05])),

  // ----------------------------------------------------------------------------------------- world and UI
  stepForest: () => crush(mix([noise({ dur: 0.09, lp: 0.3, hp: 0.05, decay: 35 }), 1], ...[0, 1, 2].map(i => [noise({ dur: 0.004, lp: 1, hp: 0.6, decay: 600 }), 0.5, 0.01 + i * 0.018 + rnd() * 0.008]), [sweep({ dur: 0.06, f0: 160, f1: 90, curve: 40, decay: 40 }), 0.4]), 7, 2),
  stepManor: () => crush(mix([sweep({ dur: 0.12, f0: 180, f1: 120, curve: 30, decay: 40 }), 0.9], [noise({ dur: 0.06, lp: 0.5, decay: 80 }), 0.7]), 8, 2),
  stepManorCreak: () => crush(mix([SFX.stepManor(), 1], [fm({ f: 240, dur: 0.35, ratio: 1.01, index: 3, indexDecay: 1, vib: 0.1, a: 0.06, d: 0.25, s: 0, r: 0.04 }), 0.35, 0.05]), 8, 2),
  stepCrypt: () => crush(mix([noise({ dur: 0.08, lp: 0.6, hp: 0.3, decay: 90 }), 1], [sweep({ dur: 0.06, f0: 220, f1: 140, curve: 40, decay: 50 }), 0.45]), 7, 2),
  stepCryptSplash: () => crush(mix([SFX.stepCrypt(), 0.8], [am(noise({ dur: 0.12, lp: 0.4, hp: 0.05, decay: 18 }), 30, 0.7, 'rnd'), 0.8, 0.01]), 7, 2),
  turn:     () => crush(noise({ dur: 0.12, lp: 0.9, hp: 0.3, decay: 25, a: 0.02 }), 6, 2),
  doorForest: () => crush(mix([fm({ f: 410, dur: 0.7, ratio: 1.003, index: 3, indexDecay: 0.5, vib: 0.2, bend: -0.2, bendRate: 3, a: 0.08, d: 0.5, s: 0.2, r: 0.1 }), 0.4], [noise({ dur: 0.5, lp: 0.12, decay: 5, a: 0.05 }), 0.6], [DRUMS.clank(), 0.5, 0.62]), 8, 2),
  doorManor: () => mix([SFX.door(), 1], [SFX.click2(), 0.5, 0.02]),
  doorCrypt: () => crush(phone(mix([am(noise({ dur: 0.9, lp: 0.05, decay: 2, a: 0.05 }), 30, 0.6, 'rnd'), 1], [sweep({ dur: 0.9, f0: 70, f1: 50, curve: 2, decay: 2, a: 0.05 }), 0.6], [noise({ dur: 0.9, lp: 0.3, hp: 0.1, decay: 3, a: 0.1 }), 0.5], [sweep({ dur: 0.15, f0: 260, f1: 110, curve: 20, decay: 20 }), 0.6, 0.8]), 0.03), 8, 2),
  locked:   () => mix(...[0, 1, 2].map(i => [crush(noise({ dur: 0.05, lp: 0.5, hp: 0.1, decay: 60 }), 7), 0.8, i * 0.06]), [SFX.error(), 0.4, 0.2]),
  keyGet:   () => crush(keyHits(), 8),
  sparkle:  () => seq('bell', [88, 91, 96], 0.04, 0.4),
  ammo:     () => crush(twice(fm({ f: 2600, dur: 0.09, ratio: 2.76, index: 2, indexDecay: 20, d: 0.08, s: 0, r: 0.01 }), 0.6), 8),
  shells:   () => crush(mix([twice(fm({ f: 1300, dur: 0.12, ratio: 2.76, index: 2.5, indexDecay: 16, d: 0.11, s: 0, r: 0.01 }), 0.6), 1], [sweep({ dur: 0.1, f0: 160, f1: 80, curve: 30, decay: 30 }), 0.5, 0.06]), 8),
  pageGet:  () => crush(mix([am(noise({ dur: 0.3, lp: 1, hp: 0.4, decay: 9 }), 25, 0.7, 'rnd'), 0.6], ...[57, 60, 64].map(m => [formant({ f: mtof(m), vowel: 500, dur: 0.6, a: 0.15, d: 0.4, s: 0, r: 0.05, vib: 0.02 }), 0.18, 0.1]), [noise({ dur: 0.5, lp: 0.6, hp: 0.3, decay: 4, a: 0.1 }), 0.15, 0.1]), 7, 2),
  menuOpen: () => mix([crush(noise({ dur: 0.06, lp: 1, hp: 0.5, decay: 40 }), 6), 0.6], [SFX.click(), 0.6, 0.02]),

  // ----------------------------------------------------------------------------------------- stingers (built in C;
  // the engine transposes them to the realm's key by playback rate, except the realm-entry ones)
  stWake:   () => mix([env(chord('brass', [60, 61, 67], 0.35), [[0, 1], [0.22, 1], [0.27, 0]]), 1], [DRUMS.crash(), 0.4], [DRUMS.kick(), 0.8]).subarray(0, Math.round(0.6 * SR)).slice(),
  stBoss:   () => fit(mix([env(chord('organ', [48, 49, 54, 60], 0.3), [[0, 0], [0.8, 1]]), 1], [env(chord('organ', [48, 49, 54, 60], 0.3), [[0, 1]]), 0.7, 0.8], [reverse(DRUMS.crash()), 0.5], [DRUMS.gong(), 0.8, 0.9], [DRUMS.orch(), 0.6, 0.9]), 2.2, 0.3),
  stClear:  () => fit(mix([seq('bell', [72, 79, 80, 79], 0.1, 0.45), 1], [SFX.coin(), 0.5, 0.42]), 1.0, 0.2),
  stRealm:  () => fit(mix([seq('brass', [60, 67, 68, 67, 66, 67], 0.15, 0.45), 1], [INSTRUMENTS.brass(mtof(72)), 0.5, 1.05], [chord('organ', [48, 51, 55], 0.25), 1], [chord('organ', [48, 51, 55], 0.22), 1, 1.4], [DRUMS.crash(), 0.45], [DRUMS.crash(), 0.45, 1.05], [DRUMS.kick(), 0.7, 1.05]), 3.0, 0.5),
  stVictory: () => fit(mix([SFX.stRealm(), 1], [seq('brass', [65, 72, 73, 72, 71, 72], 0.13, 0.45), 1, 2.4], [chord('brass', [65, 69, 72, 77], 0.32), 1, 3.3], [chord('organ', [53, 57, 60, 65], 0.25), 1, 3.3], [chord('organ', [53, 57, 60, 65], 0.22), 1, 4.6], [chord('strings', [77, 81], 0.25), 1, 3.3], [DRUMS.crash(), 0.5, 3.3], [DRUMS.kick(), 0.8, 3.3]), 6.0, 1.2),
  stDeath:  () => fit(mix([seq('organ', [57, 53, 50, 45], 0.32, 0.4), 1], ...[0, 1, 2].map(i => [crush(fm({ f: 110, dur: 2.4, ratio: 3.5, index: 3, indexDecay: 1.2, d: 2.3, s: 0, r: 0.1 }), 8), 0.5, 0.3 + i]), [SFX.die(), 0.5, 0.1]), 3.5, 0.6),
  stKey:    () => mix([keyHits(), 1], [seq('bell', [72, 79, 84], 0.07, 0.4), 1, 0.18]),
  stEnterForest: () => fit(mix([seq('flute', [81, 79, 77, 74], 0.22, 0.5), 1], [INSTRUMENTS.drone(mtof(50)), 0.4]), 1.6, 0.4),
  stEnterManor: () => fit(mix([seq('musicbox', [91.07, 87.07, 84.07], 0.3, 0.5), 1], [DRUMS.woodblock(), 0.3, 1.0], [DRUMS.woodblock(), 0.25, 1.3]), 1.6, 0.3),
  stEnterCrypt: () => fit(mix([env(chord('choir', [58, 65], 0.4), [[0, 0], [0.9, 1], [1.6, 0.6]]), 1], [DRUMS.drip(), 0.5, 0.5], [DRUMS.drip(), 0.4, 1.15]), 1.6, 0.3),

  // ----------------------------------------------------------------------------------------- ambience one-shots
  ambCrow:  () => crush(mix([fm({ f: 900, dur: 0.22, ratio: 1, index: 3, bend: 0.4, bendRate: 12, fb: 0.5, a: 0.01, d: 0.2, s: 0, r: 0.02 }), 0.6], [fm({ f: 860, dur: 0.25, ratio: 1, index: 3, bend: 0.4, bendRate: 12, fb: 0.5, a: 0.01, d: 0.22, s: 0, r: 0.02 }), 0.55, 0.3]), 7, 2),
  ambOwl:   () => crush(mix([fm({ f: 380, dur: 0.35, ratio: 1, index: 0.4, a: 0.05, d: 0.25, s: 0.3, r: 0.05, bend: 0.06, bendRate: 8 }), 0.6], [fm({ f: 360, dur: 0.5, ratio: 1, index: 0.4, a: 0.05, d: 0.4, s: 0.2, r: 0.05 }), 0.6, 0.45]), 8),
  ambBranch: () => crush(mix([noise({ dur: 0.12, lp: 1, hp: 0.3, decay: 60 }), 0.8], [noise({ dur: 0.05, lp: 0.7, hp: 0.3, decay: 90 }), 0.5, 0.09]), 7),
  ambCreak: () => lpf(crush(fm({ f: 200, dur: 0.8, ratio: 1.01, index: 3, indexDecay: 0.6, vib: 0.15, a: 0.2, d: 0.5, s: 0, r: 0.1 }), 8), 0.4),
  ambMusicbox: () => lpf(INSTRUMENTS.musicbox(mtof(84.07)), 0.15),
  ambDrip:  () => mix([DRUMS.drip(), 0.8], [DRUMS.drip(), 0.3, 0.18]),
  ambChain: () => mix([DRUMS.clank(), 0.6], [DRUMS.clank(), 0.4, 0.14], [DRUMS.clank(), 0.25, 0.3]),
}, VOICE_SFX);

// The old one-shots get the improvements that keep their names working.
SFX.gambleWin = (orig => () => mix([orig(), 1], ...[0, 1, 2, 3, 4].map(i => [resample(SFX.coin(), 1 + i * 0.1), 0.35, 0.3 + i * 0.05])))(SFX.gambleWin);
SFX.gambleLose = (orig => () => mix([orig(), 1], [crush(noise({ dur: 0.6, lp: 0.3, decay: 6 }), 7, 2), 0.5, 0.25]))(SFX.gambleLose);
SFX.gun = () => SFX.revolver();
SFX.heroDie = () => SFX.stDeath();
SFX.special = () => SFX.stRealm();

/** Names that are the same buffer as another (built once). */
export const ALIASES = { gun: 'revolver', heroDie: 'stDeath', special: 'stRealm', shotgun: 'coachgun' };
SFX.shotgun = () => SFX.coachgun();

// ------------------------------------------------------------------------------------------- loudness and mix data
/** Loudness targets in dB (loudest 100 ms window, see dsp.loud), peaks clamped at 0.95. */
export const LEVEL = { weapon: -9, hit: -10, hurt: -10, stinger: -11, win: -11, spell: -12, enemy: -14, voice: -14, world: -16, reels: -17, ui: -18, miss: -19, step: -22, ambShot: -22, amb: -26 };
/** Category -> [bus, priority (1 = most important, never stolen by lower)] */
export const CATEGORY = {
  weapon: ['weapon', 1], hurt: ['weapon', 2], stinger: ['stinger', 3], win: ['stinger', 3], hit: ['weapon', 4], spell: ['weapon', 5],
  enemy: ['enemy', 6], voice: ['enemy', 7], reels: ['reels', 8], ui: ['ui', 9], miss: ['weapon', 9], world: ['world', 10], step: ['world', 10],
  ambShot: ['amb', 11], amb: ['amb', 11],
};
const CAT_OF = {
  weapon: 'sabre revolver gun coachgun shotgun rifle slash',
  hit: 'hit heavy hitWeak hitResist block stun',
  hurt: 'hurt',
  stinger: 'stWake stBoss stClear stRealm stVictory stDeath stKey stEnterForest stEnterManor stEnterCrypt heroDie special freeSpins scatter wild',
  win: 'winSmall winMed winBig jackpot gambleWin gambleLose crit',
  spell: 'banish flame leech dread curse fire heal medkit ward charge',
  enemy: 'enemyAtk growl enemyHeal summon intentAim intentWindup',
  voice: 'die',
  world: 'door doorForest doorManor doorCrypt unlock locked chest keyGet sparkle ammo shells pageGet bump',
  reels: 'tick reelStop coin count holdLand holdReset holdTick spinLoop nearMiss respinOffer respinBuy gambleLoop collect buy',
  ui: 'click click2 select error power menuOpen outOfRange dryfire',
  miss: 'miss',
  step: 'step stepForest stepManor stepManorCreak stepCrypt stepCryptSplash turn',
  ambShot: 'ambCrow ambOwl ambBranch ambCreak ambMusicbox ambDrip ambChain',
};
/** Music ducking per sound: [music gain, hold seconds or 'len' for the sound's length]. */
const DUCK = {
  sabre: [0.5, 0.15], revolver: [0.5, 0.25], gun: [0.5, 0.2], coachgun: [0.5, 0.35], shotgun: [0.5, 0.35], rifle: [0.5, 0.4],
  crit: [0.5, 0.3], hitWeak: [0.5, 0.2], winMed: [0.5, 0.5], winBig: [0.5, 'len'], jackpot: [0.4, 'len'], freeSpins: [0.3, 'len'],
  dread: [0.15, 1.5], stWake: [0.15, 'len'], stBoss: [0.15, 'len'], stClear: [0.15, 'len'], stRealm: [0.15, 'len'], stVictory: [0.15, 'len'],
  stKey: [0.15, 'len'], stEnterForest: [0.15, 'len'], stEnterManor: [0.15, 'len'], stEnterCrypt: [0.15, 'len'], special: [0.15, 'len'],
};
/** Per-name voice caps (default 2). */
const MAX = { reelStop: 5, holdLand: 4, count: 1 };

export const SFX_META = {};
for (const cat in CAT_OF) for (const n of CAT_OF[cat].split(' ')) SFX_META[n] = { cat };
for (const t of VOICE_TYPES) for (const k of ['wake', 'attack', 'hurt', 'death', 'summon']) { const n = `v_${t}_${k}`; if (SFX[n]) SFX_META[n] = { cat: k === 'attack' || k === 'summon' ? 'enemy' : 'voice' }; }
SFX_META.dryfire.bus = 'weapon'; SFX_META.dryfire.prio = 1;
for (const n in SFX_META) {
  const m = SFX_META[n], [bus, prio] = CATEGORY[m.cat];
  m.db = LEVEL[m.cat]; m.bus ??= bus; m.prio ??= prio; m.max = MAX[n] || 2;
  if (DUCK[n]) m.duck = DUCK[n];
}
/** Meta for any name (unknown names fall back to the UI category). */
export const metaOf = n => SFX_META[n] || { cat: 'ui', db: LEVEL.ui, bus: 'ui', prio: 9, max: 2 };
/** Realm-specific variants of generic world sounds. */
export const REALM_SFX = {
  door: { forest: 'doorForest', mansion: 'doorManor', crypt: 'doorCrypt' },
  enter: { forest: 'stEnterForest', mansion: 'stEnterManor', crypt: 'stEnterCrypt' },
};
/** Stinger short names for audio.stinger(name). */
export const STINGERS = { wake: 'stWake', boss: 'stBoss', clear: 'stClear', realm: 'stRealm', victory: 'stVictory', death: 'stDeath', key: 'stKey', enter: 'enter' };
