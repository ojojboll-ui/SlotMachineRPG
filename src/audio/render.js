// Offline mixdown of a song with the same samples and rates the live sequencer uses, for measuring and for WAV
// dumps (tools/audio-check.mjs, test/audio.test.mjs). Not used by the game at run time.

import { SR } from './dsp.js';
import { pickSample, unpack } from './engine.js';
import { LAYERS } from './music.js';

/** @returns {Float32Array} `loops` passes of the song, layer gains `gains` ({bed, pulse, ...}), scaled by `level`. */
export function renderSong(raw, song, gains, loops = 1, level = 1, bpm = song.bpm) {
  const sd = 60 / bpm / 4, total = song.steps * loops, out = new Float32Array(Math.ceil((total * sd + 3) * SR));
  const cache = new Map(), data = s => { let d = cache.get(s.key); if (!d) { d = unpack(s.p); cache.set(s.key, d); } return d; };
  for (let n = 0; n < total; n++) {
    const t0 = Math.round(n * sd * SR);
    for (const e of song.byStep[n % song.steps] || []) {
      const lg = gains[e[4]] ?? (LAYERS.includes(e[4]) ? 0 : 1); if (!lg) continue;
      const s = pickSample(raw, e[1], e[2]); if (!s) continue;
      const d = data(s), g = e[3] * lg * level * (song.trim || 1), len = Math.min(out.length - t0, Math.floor(d.length / s.rate));
      for (let i = 0; i < len; i++) { const x = i * s.rate, j = x | 0, f = x - j; out[t0 + i] += ((d[j] || 0) * (1 - f) + (d[j + 1] || 0) * f) * g; }
    }
  }
  return out.subarray(0, Math.round(total * sd * SR));
}
/** Most voices started on a single step. */
export function maxVoicesPerStep(song) { let m = 0; for (const s of song.byStep) if (s) m = Math.max(m, s.length); return m; }
/** 16-bit mono WAV bytes. */
export function wav(f) {
  const n = f.length, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, SR, true); b.setUint32(28, SR * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(f[i] * 32767))), true);
  return new Uint8Array(b.buffer);
}

/** Share of energy between lo and hi Hz (two cascaded RBJ biquads on each side). */
export function bandShare(f, lo, hi) {
  const biquad = (x, type, fc) => {
    const w = 2 * Math.PI * fc / SR, c = Math.cos(w), al = Math.sin(w) / (2 * 0.7071), a0 = 1 + al;
    const [b0, b1, b2] = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    const a1 = -2 * c, a2 = 1 - al, y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
    return y;
  };
  let y = f;
  if (lo > 0) y = biquad(biquad(y, 'hp', lo), 'hp', lo);
  if (hi < SR / 2) y = biquad(biquad(y, 'lp', hi), 'lp', hi);
  const e = b => { let s = 0; for (let i = 0; i < b.length; i++) s += b[i] * b[i]; return s; };
  return e(y) / Math.max(1e-12, e(f));
}
/**
 * Loop seam click: how far the jump from the last sample back to the first exceeds the signal's own normal
 * sample-to-sample motion (99th percentile of |x[i] - x[i-1]|). 0 = the seam is as smooth as the rest.
 */
export function seamClick(f) {
  const d = new Float32Array(f.length - 1); for (let i = 1; i < f.length; i++) d[i - 1] = Math.abs(f[i] - f[i - 1]);
  const p99 = d.sort()[Math.floor(d.length * 0.99)], jump = Math.abs(f[0] - f[f.length - 1]);
  return { jump, click: Math.max(0, jump - p99) };
}
