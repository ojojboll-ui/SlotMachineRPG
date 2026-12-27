// The things in the dark: one creature() generator, a parameter set per enemy family (audio.md section 5).
// Registers v_<type>_<kind> for kind in wake | attack | hurt | death (and v_<boss>_summon for the bosses).
//   wake   0.6 s rising cry    (bend up from below, slow attack)
//   attack 0.25 s bark         (hard attack, index falling fast)
//   hurt   0.18 s yelp         (1.5 x pitch, bending down from above)
//   death  0.9 s falling moan  (long glide down, plus breath noise)
// Low families get a 100-250 Hz "body" partial so a phone speaker still hears them (rule 1 of the sound identity).

import { SFX, DRUMS, INSTRUMENTS, normalize, phone, tick2k, fm, noise, sweep, mix, crush, drive, am, reverse, formant, resample, fit, mtof, rnd } from './dsp.js';

const K = {
  wake:   { dur: 0.6, bend: -0.3, bendRate: 6, a: 0.12, d: 0.35, s: 0.5, r: 0.12, indexDecay: 1, fm: 1 },
  attack: { dur: 0.25, bend: 0.15, bendRate: 30, a: 0.005, d: 0.2, s: 0.2, r: 0.04, indexDecay: 6, fm: 1.1 },
  hurt:   { dur: 0.18, bend: 0.8, bendRate: 20, a: 0.004, d: 0.15, s: 0.1, r: 0.03, indexDecay: 4, fm: 1.5 },
  death:  { dur: 0.9, bend: 1.2, bendRate: 3, a: 0.01, d: 0.8, s: 0, r: 0.08, indexDecay: 1.5, fm: 0.9 },
};
const NOISE_DECAY = { wake: 4, attack: 12, hurt: 16, death: 3 };

/** p: { f, ratio, index, fb, vib, noiseLp, noiseGain, vowel, body, drive, sig(kind, k) -> extra mix layers, dur } */
export function creature(p, kind) {
  const k = { ...K[kind], ...(p[kind] || {}) };
  const o = { f: p.f * k.fm, dur: k.dur, ratio: p.ratio ?? 1, index: p.index ?? 4, fb: p.fb ?? 0.5, vib: p.vib ?? 0, bend: k.bend, bendRate: k.bendRate, a: k.a, d: k.d, s: k.s, r: k.r, indexDecay: k.indexDecay };
  const core = p.vowel ? formant({ ...o, vowel: p.vowel, vIndex: 0.9 }) : fm(o);
  const layers = [[core, 1]];
  if (p.body) layers.push([fm({ ...o, f: o.f * p.body, ratio: 1, index: 1.5, fb: 0.3 }), 0.6]);
  if (kind === 'attack' || kind === 'hurt') layers.push([tick2k(0.35)]);
  layers.push([noise({ dur: k.dur, lp: p.noiseLp ?? 0.3, decay: NOISE_DECAY[kind], a: k.a }), p.noiseGain ?? 0.35]);
  if (p.sig) layers.push(...p.sig(kind, k));
  return crush(phone(drive(normalize(mix(...layers), 0.8), p.drive ?? 1.8)), 7, 3);
}

const rasp = (dur, lp = 0.2, hz = 22) => am(noise({ dur, lp, decay: 3, a: 0.02 }), hz, 0.8, 'rnd');
const clicks = (n, span) => Array.from({ length: n }, (_, i) => [noise({ dur: 0.008, lp: 1, hp: 0.6, decay: 200 }), 0.6, i * span / n + rnd() * 0.02 + 0.02]);
const bubbles = (n, span) => Array.from({ length: n }, () => [sweep({ dur: 0.03, f0: 300, f1: 600, curve: 30, decay: 30 }), 0.35, Math.abs(rnd()) * span]);
const horn = (m, dur) => fit(INSTRUMENTS.brass(mtof(m)), dur, 0.08);

/** Per family parameters. Types match ENEMIES in src/world/data.js. */
export const FAMILIES = {
  ghoul:   { f: 90, ratio: 0.5, index: 6, fb: 0.9, vib: 0.12, body: 2, sig: (kind, k) => [[rasp(k.dur), 0.6]] },
  hound:   { f: 170, ratio: 1, index: 4, fb: 0.7, noiseLp: 0.5,
    wake: { dur: 0.4, a: 0.005, d: 0.14, s: 0, r: 0.02, bend: 0.3, bendRate: 25 },
    sig: (kind) => kind === 'wake' ? [[creature({ f: 160, ratio: 1, index: 4, fb: 0.7, noiseLp: 0.5 }, 'attack'), 0.9, 0.18]]
      : kind === 'attack' ? [[noise({ dur: 0.05, lp: 1, hp: 0.5, decay: 90 }), 0.8, 0.06]] : [] },
  cultist: { f: 130, vowel: 560, index: 1, fb: 0.2, noiseLp: 0.5, noiseGain: 0.2, drive: 1.6,
    sig: (kind, k) => [[am(noise({ dur: k.dur, lp: 0.5, hp: 0.2, decay: 2, a: 0.03 }), 6, 0.9, 'rnd'), 0.5], ...(kind === 'attack' ? [[resample(SFX.revolver(), 0.8), 0.5, 0.04]] : [])] },
  priest:  { f: 110, vowel: 700, index: 1, fb: 0.2, noiseLp: 0.4, noiseGain: 0.15, drive: 1.6,
    wake: { dur: 0.7, a: 0.08, d: 0.2, s: 0.8, r: 0.15, bend: 0, indexDecay: 0.5 },
    sig: (kind, k) => kind === 'wake' ? [[formant({ f: 110 * 1.335, vowel: 700, dur: 0.4, a: 0.05, d: 0.1, s: 0.8, r: 0.1, vib: 0.02, indexDecay: 0.5 }), 0.8, 0.3]] : [] },
  shade:   { f: 220, ratio: 1.41, index: 3, fb: 0.4, vib: 0.2, noiseLp: 0.15,
    sig: (kind, k) => kind === 'wake' ? [[reverse(fm({ f: 330, dur: 0.6, ratio: 1.41, index: 4, indexDecay: 2, d: 0.55, s: 0, r: 0.05, vib: 0.1 })), 0.7]]
      : kind === 'hurt' ? [[fm({ f: 1320, dur: 0.16, ratio: 7.1, index: 5, indexDecay: 30, d: 0.15, s: 0, r: 0.01 }), 0.6]] : [] },
  servant: { f: 60, ratio: 3.3, index: 4, fb: 0.95, body: 3, noiseLp: 0.25, sig: (kind, k) => clicks(4, k.dur * 0.8) },
  drowned: { f: 70, ratio: 0.5, index: 5, fb: 0.8, body: 2.5, noiseLp: 0.1, noiseGain: 0.5, sig: (kind, k) => bubbles(6, k.dur * 0.85) },
  mass:    { f: 45, ratio: 0.5, index: 8, fb: 0.7, body: 3, noiseLp: 0.05, noiseGain: 0.5,
    death: { dur: 1.4, d: 1.3, bendRate: 2 },
    sig: (kind, k) => [[am(noise({ dur: k.dur, lp: 0.05, decay: 2, a: 0.03 }), 3, 0.8), 0.9], [sweep({ dur: Math.min(0.3, k.dur), f0: 180, f1: 110, curve: 10, decay: 8 }), 0.5]] },
  stag:    { f: 75, ratio: 0.5, index: 8, fb: 0.9, body: 2, noiseLp: 0.2,
    wake: { dur: 1.0, d: 0.6, s: 0.6, r: 0.2 },
    sig: (kind, k) => kind === 'wake' || kind === 'death' ? [[horn(43, k.dur * 0.8), 0.45, 0.08]] : [] },
  widow:   { f: 700, ratio: 1.01, index: 3, fb: 0.5, vib: 0.08, noiseLp: 0.9,
    wake: { dur: 1.0, bend: 0.3, bendRate: 4, a: 0.05, d: 0.6, s: 0.6, r: 0.2 },
    sig: (kind, k) => [[am(noise({ dur: k.dur, lp: 1, hp: 0.6, decay: 2, a: 0.02 }), 30, 0.9, 'rnd'), 0.5], ...(kind === 'wake' ? [[fm({ f: 1400, dur: 0.8, ratio: 1.01, index: 2, vib: 0.1, bend: 0.2, bendRate: 3, a: 0.1, d: 0.5, s: 0.4, r: 0.1 }), 0.4, 0.15]] : [])] },
  waiter:  { f: 110, ratio: 0.5, index: 6, fb: 0.95, body: 1.5, noiseLp: 0.1, noiseGain: 0.5,
    wake: { dur: 1.2, a: 0.3, d: 0.6, s: 0.5, r: 0.25 },
    death: { dur: 1.4, d: 1.3, bendRate: 2 },
    sig: (kind, k) => kind === 'wake' || kind === 'death' ? [[fit(DRUMS.gong(), k.dur), 0.6], [am(noise({ dur: k.dur, lp: 0.1, decay: 1, a: 0.2 }), 0.9, 0.9), 0.5]]
      : kind === 'attack' ? [[sweep({ dur: 0.25, f0: 90, f1: 30, curve: 10, decay: 8 }), 0.9], [noise({ dur: 0.2, lp: 1, hp: 0.4, decay: 18, a: 0.05 }), 0.6, 0.05]] : [] },
};
export const VOICE_TYPES = Object.keys(FAMILIES);
const SUMMON = {
  stag: () => crush(mix([horn(55, 0.45), 0.6], [horn(62, 0.7), 0.6, 0.4]), 8),
  widow: () => crush(mix([reverse(fm({ f: 700, dur: 0.8, ratio: 1.01, index: 3, vib: 0.1, d: 0.75, s: 0, r: 0.05 })), 0.6], [am(noise({ dur: 0.8, lp: 1, hp: 0.6, decay: 3 }), 30, 0.9, 'rnd'), 0.4]), 7, 3),
  waiter: () => crush(mix([fit(DRUMS.gong(), 1.2), 0.7], [sweep({ dur: 0.8, f0: 50, f1: 110, curve: 3, decay: 2, a: 0.2 }), 0.6]), 8),
};

export const VOICE_SFX = {};
for (const t of VOICE_TYPES) for (const kind of ['wake', 'attack', 'hurt', 'death']) VOICE_SFX[`v_${t}_${kind}`] = () => creature(FAMILIES[t], kind);
for (const t in SUMMON) VOICE_SFX[`v_${t}_summon`] = SUMMON[t];
