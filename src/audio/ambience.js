// Ambience beds per realm (audio.md section 5, last block): seamless loops on the amb bus, built lazily when a realm
// is entered, plus one-shots the engine drops in every 8-20 s. Beds are highpassed (hpf .05) to save phone headroom.

import { DRUMS, noise, mix, crush, am, hpf, loopable, resample, SR } from './dsp.js';

/** Overlay `b2` into `b` at whole-second marks (after looping, so a clock stays regular across the seam). */
function ticks(b, hit, every, g) {
  for (let t = 0; t + hit.length <= b.length; t += Math.round(every * SR)) for (let i = 0; i < hit.length; i++) b[t + i] += hit[i] * g;
  return b;
}

/** Each realm: a list of beds { name, build() -> Float32Array loop } and the names of its one-shot SFX. */
export const AMB = {
  forest: {
    beds: [{ name: 'wind', build: () => loopable(hpf(mix([am(noise({ dur: 6.5, lp: 0.03, decay: 0, a: 0.3 }), 0.15, 0.6), 1], [am(noise({ dur: 6.5, lp: 0.2, hp: 0.1, decay: 0, a: 0.3 }), 0.31, 0.85), 0.25]), 0.05), 0.4) }],
    shots: ['ambCrow', 'ambOwl', 'ambBranch'],
  },
  mansion: {
    // 6.4 s of rain looped to exactly 6.0 s, then a grandfather clock tick every 1.0 s
    beds: [{ name: 'rain', build: () => ticks(loopable(hpf(mix([am(noise({ dur: 6.4, lp: 1, hp: 0.4, decay: 0, a: 0.2 }), 50, 0.3, 'rnd'), 0.7], [noise({ dur: 6.4, lp: 0.08, decay: 0, a: 0.2 }), 0.5]), 0.05), 0.4), crush(resample(DRUMS.woodblock(), 0.6), 7), 1.0, 0.5) }],
    shots: ['ambCreak', 'ambMusicbox', 'ambCreak'],
  },
  crypt: {
    // rumble, and something vast breathing: one breath every 5 s (the engine speeds it up near the guardian room)
    beds: [
      { name: 'rumble', db: -28, build: () => loopable(hpf(noise({ dur: 6.4, lp: 0.02, decay: 0, a: 0.2 }), 0.02), 0.4) },
      { name: 'breath', db: -29, build: () => { const b = loopable(hpf(noise({ dur: 5.4, lp: 0.1, decay: 0, a: 0.2 }), 0.03), 0.4); return am(b, 0.2, 0.9); } },
    ],
    shots: ['ambDrip', 'ambDrip', 'ambChain'],
  },
};
