// Wall, floor, ceiling and door textures, 64 x 64, painted pixel by pixel per realm (palettes: art-direction.md
// §3.2), and the sky panorama over the wood. Each realm has base walls, prop walls (listed last; `props` counts
// them), an animated wall light (`frames` of 4 images, with `light` for the light map), door jambs, several floors
// (one per room, by hash) and a ceiling.

import { image, hex, rgb, mixc, shade, fbm, artRng, bayer, R, G, B } from './paint.js';

export const TS = 64;
const tex = fn => { const t = image(TS, TS); for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t.data[y * TS + x] = fn(x, y); return t; };
const H = s => s.split(' ').map(c => hex(c));
const EM = (c, a = 254) => ((c & 0xffffff) | (a << 24)) >>> 0;
/** Pick from a ramp by v in [0,1), with a light ordered dither (0.6 of a step). */
const rp = (cols, v, x, y, dither = 0.6) => { const t = Math.max(0, Math.min(0.9999, v + bayer(x, y) * dither / cols.length)) * cols.length; return cols[t | 0]; };
const animate = (fn, light, lightR = 4) => { const frames = [0, 1, 2, 3].map(f => tex((x, y) => fn(x, y, f))); const t = frames[0]; t.frames = frames; t.light = light; t.lightR = lightR; return t; };
/** A little flame at (cx, by) (base), frame f: alpha 252 so it flickers in the renderer. */
function flame(x, y, cx, by, f, w = 4, h = 10) {
  const dy = by - y; if (dy < 0 || dy > h) return 0;
  const sway = Math.sin(f * 1.7 + dy * 0.5) * (dy / h) * 1.5, half = w * (1 - dy / h) * (0.7 + 0.3 * Math.sin(dy * 0.9 + f * 2.1)) + 0.3;
  const dx = Math.abs(x - cx - sway); if (dx > half) return 0;
  const core = dx < half * 0.45 && dy < h * 0.6;
  return EM(hex(core ? '#fff0c0' : dy > h * 0.6 ? '#ff6a1a' : '#ffb040'), 252);
}

// ------------------------------------------------------------------------------------------------------------ forest
const BARK = H('#1a1420 #2e2234 #4a3a4a #6e5a5e #8e7a78'), MOSS = H('#16281a #2e5a3a #3e7448'), FAR = H('#0c0a1c #161232 #221c4a');
function wood(seed, prop) {
  const n = fbm(seed, TS, 8, 3), r = artRng(seed);
  const trunks = Array.from({ length: prop ? 2 : 3 }, (_, i) => ({ x: (prop ? 10 + i * 44 : 6 + i * 22) + r() * 6, w: 5 + r() * 4, lean: (r() - 0.5) * 0.2, mossy: r() < 0.6 }));
  const far = Array.from({ length: 4 }, (_, i) => ({ x: i * 16 + r() * 10, w: 2 + r() * 2 }));
  return (x, y) => {
    for (const t of trunks) {
      const cx = t.x + (y - 32) * t.lean + Math.sin(y * 0.18 + t.x) * 0.7, ww = t.w + (y > 54 ? (y - 54) * 0.6 : 0), dx = x - cx;
      if (Math.abs(dx) < ww) {
        const u = dx / ww;                                  // -1 left .. 1 right
        if (u > 0.8) return hex('#6a80c0');                 // moon rim on the right edge
        let v = 0.5 - u * 0.25 + (n(x * 0.6, y * 2.5) - 0.5) * 0.5;
        if (((y * 3 + (t.x | 0) * 7) % 11 === 0) && Math.abs(u) < 0.7) v -= 0.3;   // bark furrows
        if (t.mossy && y > 40 && n(x * 1.3, y * 0.7 + 50) > 0.55 && u < 0.2) return rp(MOSS, n(x * 3, y * 3), x, y);
        return rp(BARK, v, x, y);
      }
    }
    for (const t of far) if (Math.abs(x - t.x) < t.w && y < 56) return FAR[1];
    const v = n(x, y);
    if (y > 50) return v > 0.5 ? rp(H('#16201a #20301e #2c3e24 #3a5030'), n(x * 3, y * 3), x, y) : FAR[0];
    return v > 0.62 ? FAR[2] : v > 0.4 ? FAR[1] : FAR[0];
  };
}
const woodA = wood(11), woodB = wood(23);
function fungusWall() { const b = wood(37, true), n = fbm(5, TS, 8, 2); return tex((x, y) => {
  for (const [cx, cy, w] of [[30, 26, 7], [36, 34, 5], [28, 42, 6]]) { const dx = x - cx, dy = y - cy; if (dy >= 0 && dy < 3 && Math.abs(dx) < w - dy) return dy === 0 ? EM(hex('#9affe8')) : EM(hex('#5ae0c8')); if (dy === 3 && Math.abs(dx) < w - 3) return hex('#1e4a40'); }
  return b(x, y); }); }
function standingStone() { const b = wood(41, true), n = fbm(7, TS, 6, 3); return tex((x, y) => {
  const cx = 32, half = 13 - Math.max(0, (20 - y)) * 0.5;
  if (y > 8 && Math.abs(x - cx) < half) {
    const a = Math.atan2(y - 34, x - cx), d = Math.hypot(x - cx, y - 34);
    if (Math.abs(d - (a + Math.PI) * 1.4) < 0.8 && d < 9) return EM(hex('#ff3a2a'));      // a carved spiral, alight
    if (x - cx > half - 1.5) return hex('#8ab0ff');
    return rp(H('#262a30 #3e4448 #5e6466 #868a88'), 0.5 - (x - cx) / 40 + (n(x, y) - 0.5) * 0.5, x, y);
  }
  return b(x, y); }); }
function lanternWall() { const b = wood(43, true); return animate((x, y, f) => {
  if (x === 32 && y < 20) return hex('#2a2a36');
  if (x >= 27 && x <= 37 && y >= 20 && y <= 34) { if (y === 20 || y === 34 || x === 27 || x === 37) return hex('#3a3a46'); return flame(x, y, 32, 33, f, 4, 11) || EM(hex(f & 1 ? '#ffb547' : '#ffa030'), 252); }
  if (y === 19 && x >= 26 && x <= 38) return hex('#4a4a56');
  return b(x, y); }, [1.1, 0.72, 0.3], 4.5); }
function fenceWall() { const b = wood(47, true), n = fbm(9, TS, 4, 2); return tex((x, y) => {
  const post = x % 16 < 4 && y > 20 - (x % 32 < 16 ? 4 : 0), rail = (y > 30 && y < 35) || (y > 46 && y < 51);
  if (post || (rail && n(x * 0.5, y) > 0.3)) return rp(H('#2a1a14 #4a3022 #6a4a32 #8a6a48'), 0.5 + (x % 16 === 0 ? 0.3 : 0) - (y % 7 === 0 ? 0.2 : 0) + (n(x, y * 2) - 0.5) * 0.4, x, y);
  return b(x, y); }); }
function timberJamb() { const b = wood(53); return tex((x, y) => {
  if (x < 9 || x > 54) return rp(H('#1e120c #3a2416 #5a3a20 #7a5430'), 0.5 + (x === 1 || x === 56 ? 0.35 : 0) - (x === 8 || x === 63 ? 0.3 : 0) + (((y * 7) % 13) === 0 ? -0.2 : 0), x, y);
  if (y < 8) return rp(H('#1e120c #3a2416 #5a3a20 #7a5430'), 0.45 + (y === 1 ? 0.3 : 0), x, y);
  return b(x, y); }); }
function forestFloor(seed, kind) {
  const n = fbm(seed, TS, 6, 3), r = artRng(seed), stones = Array.from({ length: 6 }, () => [r() * 64, r() * 64, 3 + r() * 4]);
  const dirt = H('#1a1410 #2e241a #4a3a28 #6a5638'), grass = H('#101a16 #1a2e2a #2a4634 #3e6040 #5a7e4a');
  return tex((x, y) => {
    const v = n(x, y);
    if (kind === 0) {   // path with stones
      for (const [sx, sy, sr] of stones) { const d = Math.hypot(((x - sx + 96) % 64) - 32, ((y - sy + 96) % 64) - 32); if (d < sr) return rp(H('#3a3a4a #4a4a5a #6e6a7a #8a86a0'), 0.7 - d / sr * 0.5 + (((x - sx + 96) % 64) - 32 < 0 ? 0.1 : -0.1), x, y); }
      return rp(dirt, v * 1.1 - 0.05, x, y);
    }
    if (kind === 1) {   // grass and leaf litter
      if (n(x * 3, y * 3) > 0.74) return hex(n(x * 5, y) > 0.5 ? '#4a2a14' : '#6a4a20');
      return rp(grass, v * 1.2 - 0.15, x, y);
    }
    if (n(x * 2, y * 2) > 0.7) return hex('#5a7e4a');    // roots and moss
    return rp(H('#101a1e #1a2e2a #2a4634 #3e6040'), v, x, y);
  });
}

// ------------------------------------------------------------------------------------------------------------- manor
const WOOD_M = H('#2a160e #4a2a18 #7a4a26 #a86a34'), GILT = hex('#d8a040'), GILT_HI = hex('#ffd27a');
function wallpaperFn(seed, col) {
  const n = fbm(seed, TS, 8, 2);
  const paper = col === 0 ? H('#3a0e1c #5a1628 #82263a #a8404a') : H('#1a1a30 #2a2a48 #3e3e64 #585884'), motif = col === 0 ? H('#6e2236 #8e3046') : H('#3a3a5e #4e4e78');
  return (x, y) => {
    if (y >= 42) {                                     // wainscot under a gilt rail
      if (y === 42) return GILT_HI; if (y === 43) return GILT; if (y === 44) return hex('#2a170e');
      const px = x % 32, py = y - 45, inPanel = px > 3 && px < 29 && py > 2 && py < 17;
      let v = 0.5 + (n(x * 0.3, y * 2) - 0.5) * 0.4 + (inPanel ? -0.1 : 0.08);
      if (inPanel && (px === 4 || py === 3)) v -= 0.3; if (inPanel && (px === 28 || py === 16)) v += 0.3;
      return rp(WOOD_M, v, x, y);
    }
    if (y < 3) return y === 2 ? GILT : hex('#1b0e12');
    const u = ((x + 8) % 16) - 8, v = ((y + (((x + 8) / 16 | 0) % 2) * 8) % 16) - 8;
    const d = Math.abs(u) + Math.abs(v), fleur = (Math.abs(u) < 2 && Math.abs(v) < 5) || (Math.abs(v + 2) < 1.5 && Math.abs(u) < 4) || (d > 6.5 && d < 7.6);
    if (fleur) return rp(motif, n(x, y), x, y);
    return rp(paper, 0.55 + (n(x, y) - 0.5) * 0.6 - (y < 8 ? 0.2 : 0), x, y);
  };
}
const paperA = wallpaperFn(13, 0), paperB = wallpaperFn(14, 1);
function portraitWall() { const n = fbm(15, TS, 8, 2); return tex((x, y) => {
  if (x >= 14 && x < 50 && y >= 6 && y < 38) {
    const px = x - 14, py = y - 6, W = 36, Hh = 32;
    if (px < 3 || py < 3 || px >= W - 3 || py >= Hh - 3) { const e = Math.min(px, py, W - 1 - px, Hh - 1 - py); return e === 0 ? hex('#6a4410') : e === 1 ? GILT_HI : GILT; }
    const cx = px - W / 2, cy = py - 14;
    if (cx * cx / 36 + cy * cy / 64 < 1) {
      if ((Math.abs(cx + 3) < 1.2 || Math.abs(cx - 3) < 1.2) && Math.abs(cy + 1) < 1) return EM(hex('#ff3030'));
      return rp(H('#3a2a2a #6a5048 #9a7a68 #c8a890'), 0.65 - cy / 20 - cx / 30, x, y);
    }
    if (py > 22 && Math.abs(cx) < 8 + (py - 22)) return rp(H('#120a10 #22141c #3a2030'), n(x, y), x, y);
    return rp(H('#0e0a0c #1c1418 #2a1e1c'), n(x * 0.5, y * 0.5), x, y);
  }
  return paperA(x, y); }); }
function windowWall() { const n = fbm(16, TS, 8, 2); return animate((x, y, f) => {
  if (x >= 16 && x < 48 && y >= 4 && y < 40) {
    const px = x - 16, py = y - 4;
    if (px < 2 || px >= 30 || py < 2 || py >= 34 || px === 15 || px === 16 || py === 17) return rp(H('#1a0f0c #3a2416 #5a3a20'), px < 2 || py < 2 ? 0.8 : 0.4, x, y);
    if (py < 13 && Math.hypot(px - 22, py - 8) < 4.5) return EM(hex('#f2e8c8'));
    if (((px * 5 + py * 2 + f * 9) % 23) === 0 || ((px * 3 + py + f * 7) % 31) === 0) return EM(hex('#8a9ac8'), 252);   // rain on the glass
    return rp(H('#120c22 #1e1434 #2c1c44 #40264e'), 0.2 + py / 36 * 0.7 + (n(x, y) - 0.5) * 0.3, x, y);
  }
  return paperB(x, y); }, null); }
function bookshelfWall() { const r = artRng(17), books = []; for (let s = 0; s < 4; s++) { let x = 4; while (x < 60) { const w = 2 + ((r() * 3) | 0); books.push([s, x, w, 7 + ((r() * 5) | 0), (r() * 6) | 0]); x += w; } }
  const hues = [H('#3a0e1c #82263a #a8404a'), H('#1a2a3a #2e4a6a #4a6a8a'), H('#1a3a1e #2e5a32 #4a7a40'), H('#3a2a0e #7a5a1a #a87a2a'), H('#2a1a3a #4a2e6a #6a4a8a'), H('#2a1a12 #4a2e1e #6a4a32')];
  return tex((x, y) => {
    if (x < 3 || x > 60 || y < 3) return rp(WOOD_M, x < 3 ? 0.7 : 0.4, x, y);
    const s = ((y - 3) / 15) | 0, ly = (y - 3) % 15;
    if (ly >= 13 || s > 3) return rp(WOOD_M, ly === 13 ? 0.8 : 0.35, x, y);
    for (const [bs, bx, bw, bh, hi] of books) if (bs === s && x >= bx && x < bx + bw) { if (ly < 13 - bh) return hex('#0c0608'); if (ly === 13 - bh + 2) return GILT; return rp(hues[hi], x === bx ? 0.2 : x === bx + bw - 1 ? 0.9 : 0.55, x, y); }
    return hex('#0c0608');
  }); }
function sconceWall() { return animate((x, y, f) => {
  if (x >= 29 && x <= 35 && y >= 22 && y <= 30) return x === 29 || y === 30 ? GILT : GILT_HI;
  if (x >= 30 && x <= 34 && y >= 14 && y < 22) return rp(H('#b8a684 #e4d8b8 #fff8e0'), (x - 30) / 4, x, y);
  const fl = flame(x, y, 32, 13, f, 2.5, 8); if (fl) return fl;
  const d = Math.hypot(x - 32, y - 10); if (d < 12 && ((x + y) & 1) && d > 4) return mixc(paperA(x, y), hex('#ffcf6a'), 0.25 * (1 - d / 12));
  return paperA(x, y); }, [1.0, 0.7, 0.32], 4); }
function tornWall() { const n = fbm(18, TS, 6, 3); return tex((x, y) => {
  if (y < 42 && n(x, y) > 0.6) { const by = y % 8, bx = (x + (((y / 8) | 0) % 2) * 8) % 16; if (by === 0 || bx === 0) return hex('#1a0c0a'); return rp(H('#3a1a14 #5a2a1e #7a3a26'), 0.5 + (by === 1 ? 0.2 : 0), x, y); }
  if (y < 42 && n(x, y) > 0.57) return hex('#d8c8a8');
  if (y > 18 && y < 34 && x > 40 && x < 52 && n(x * 2, y * 2) > 0.45) return hex('#5a0a14');      // a bloody hand
  return paperA(x, y); }); }
function woodJamb() { return tex((x, y) => {
  if (x < 8 || x > 55 || y < 7) { const e = x < 8 ? x : x > 55 ? 63 - x : y; return e === 1 ? GILT_HI : e === 2 ? GILT : rp(WOOD_M, 0.5 + (e === 0 ? -0.3 : 0), x, y); }
  return paperA(x, y); }); }
function parquet(seed) { const n = fbm(seed, TS, 4, 3); return tex((x, y) => {
  const u = (x + y) % 16, v = (x - y + 64) % 16, k = ((((x + y) / 16) | 0) + (((x - y + 64) / 16) | 0)) & 1;
  if ((k ? u : v) === 0) return hex('#1a0c06');
  return rp(H('#2a160c #4a2a18 #6a4024 #8a5a30'), 0.5 + (n(x * 0.5, y * 0.5) - 0.5) * 0.5 + (k ? 0.08 : -0.08), x, y); }); }
function rug(seed) { const n = fbm(seed, TS, 8, 2); return tex((x, y) => {
  const e = Math.min(x, 63 - x);
  if (e < 3) return rp(H('#2a160c #4a2a18 #6a4024'), 0.5, x, y);
  if (e < 7) return e === 4 || e === 5 ? hex('#c8902a') : hex('#4a0e18');
  const u = (x - 32), v = ((y % 32) - 16), d = Math.abs(u) * 0.8 + Math.abs(v);
  if (Math.abs(d - 10) < 1) return hex('#c8902a');
  return rp(H('#4a0e18 #7a1a26 #a83a30'), 0.5 + (n(x, y) - 0.5) * 0.5 + (d < 10 ? 0.2 : 0), x, y); }); }
function coffered() { const n = fbm(19, TS, 8, 2); return tex((x, y) => {
  const px = x % 32, py = y % 32;
  if (px < 3 || py < 3) return rp(H('#20101a #34202a #4a3038'), px === 1 || py === 1 ? 0.8 : 0.4, x, y);
  if (px === 3 || py === 3) return hex('#120810');
  return rp(H('#20101a #2a1620 #34202a'), n(x, y), x, y); }); }

// ------------------------------------------------------------------------------------------------------------- crypt
const STONE_C = H('#161c20 #26323a #3e504e #5e7066 #829282'), BONE_C = H('#5a4c38 #b0a080 #e8dcb8');
function bricksFn(seed, opt = {}) {
  const n = fbm(seed, TS, 8, 3), r = artRng(seed), tones = Array.from({ length: 16 }, () => r() * 0.3 - 0.12), cracks = Array.from({ length: 16 }, () => r() < 0.25);
  return (x, y) => {
    const row = (y / 16) | 0, ly = y % 16, off = row % 2 ? 16 : 0, lx = ((x - off) % 32 + 32) % 32, bi = row * 4 + (((x - off + 64) / 32) | 0) % 4;
    if (ly === 0 || lx === 0) return hex('#0c1012');
    let v = 0.5 + tones[bi] + (n(x, y) - 0.5) * 0.45;
    if (ly === 1 || lx === 1) v += 0.25; if (ly === 15 || lx === 31) v -= 0.22;
    if (cracks[bi] && Math.abs(lx - 10 - ly * 0.7) < 0.7 && ly > 3 && ly < 13) return hex('#0c1012');
    if (opt.verd && n(x * 0.4, y * 0.15 + 20) > 0.6 && (x % 5 === 0 || n(x * 3, y) > 0.6)) return rp(H('#1e4a40 #2e6a5a #4ac0a0'), n(x * 2, y * 2), x, y);
    return rp(STONE_C, v, x, y);
  };
}
const brickA = bricksFn(41), brickB = bricksFn(43, { verd: true });
function ossuary() { const r = artRng(44); return tex((x, y) => {
  if (x >= 10 && x < 54 && y >= 10 && y < 46) {
    if (x < 12 || y < 12 || x >= 52 || y >= 44) return rp(STONE_C, x < 12 || y < 12 ? 0.85 : 0.3, x, y);
    const cx = ((x - 12) % 10) - 5, cy = ((y - 12) % 11) - 5;      // rows of skulls
    if (cx * cx / 16 + cy * cy / 14 < 1) { if ((Math.abs(cx + 2) < 1.2 || Math.abs(cx - 2) < 1.2) && cy > -2 && cy < 1) return hex('#0a0806'); return rp(BONE_C, 0.75 - cy / 10 - cx / 14, x, y); }
    return hex('#07080a');
  }
  return brickA(x, y); }); }
function elderRelief() { return tex((x, y) => {
  const d = Math.hypot(x - 32, y - 28);
  if (d < 18) {
    const a = Math.atan2(y - 28, x - 32); let star = false;
    for (let i = 0; i < 5; i++) { const a0 = -Math.PI / 2 + i * Math.PI * 4 / 5, a1 = -Math.PI / 2 + (i + 1) * Math.PI * 4 / 5; const x0 = 32 + Math.cos(a0) * 14, y0 = 28 + Math.sin(a0) * 14, x1 = 32 + Math.cos(a1) * 14, y1 = 28 + Math.sin(a1) * 14; const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2))); if (Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)) < 1.1) star = true; }
    if (star) return EM(hex('#4ac0a0'));
    if (d > 16) return rp(STONE_C, a < 0 ? 0.85 : 0.25, x, y);
    return rp(STONE_C, 0.45, x, y);
  }
  return brickA(x, y); }); }
function torchWall() { return animate((x, y, f) => {
  if (x >= 30 && x <= 34 && y >= 26 && y <= 40) return rp(H('#2a1a10 #4a3020 #6a4a30'), (x - 30) / 4, x, y);
  if (x >= 28 && x <= 36 && y >= 23 && y <= 26) return rp(H('#22262e #3e4450 #66707e'), y === 23 ? 0.9 : 0.4, x, y);
  const fl = flame(x, y, 32, 22, f, 4, 13); if (fl) return fl;
  const d = Math.hypot(x - 32, y - 18); if (d < 16 && ((x + y) & 1) && d > 5) return mixc(brickA(x, y), hex('#ff7a2a'), 0.3 * (1 - d / 16));
  return brickA(x, y); }, [1.2, 0.6, 0.22], 4.5); }
function grateWall() { return animate((x, y, f) => {
  if (x >= 14 && x < 50 && y >= 14 && y < 50) {
    if (x < 16 || y < 16 || x >= 48 || y >= 48) return rp(STONE_C, 0.8, x, y);
    if ((x - 16) % 6 < 2 || (y - 16) % 8 < 2) return rp(H('#0e1016 #22262e #3e4450 #66707e'), (x - 16) % 6 === 0 ? 0.8 : 0.4, x, y);
    const dy = (y - 16 + f * 4) % 32; if (x === 30 && dy < 5) return EM(hex('#ff9a3a'));
    return hex('#050608');
  }
  if (x > 20 && x < 44 && y > 50 && ((x * 7 + y) % 9 === 0)) return hex('#2e6a5a');
  return brickB(x, y); }, null); }
function stoneJamb() { return tex((x, y) => {
  if (x < 9 || x > 54) { const ly = y % 12, e = x < 9 ? x : 63 - x; if (ly === 0) return hex('#0c1012'); return rp(STONE_C, 0.55 + (e === 0 ? -0.3 : e === 1 ? 0.3 : 0) + (ly === 1 ? 0.2 : 0), x, y); }
  if (y < 8) return rp(STONE_C, y === 1 ? 0.85 : 0.45, x, y);
  return brickA(x, y); }); }
function flags(seed, wet) { const n = fbm(seed, TS, 6, 3), r = artRng(seed), tones = Array.from({ length: 16 }, () => r() * 0.3 - 0.15); return tex((x, y) => {
  const sy = (y / 32) | 0, ox = (sy % 2) * 16, lx = (x + ox) % 32, ly = y % 32;
  if (lx === 0 || ly === 0) return wet && ((x + y) % 7 === 0) ? hex('#6a8a8a') : hex('#0c1012');
  let v = 0.5 + tones[(sy * 2 + (((x + ox) / 32) | 0)) % 16] + (n(x, y) - 0.5) * 0.5;
  if (lx === 1 || ly === 1) v += 0.18; if (lx === 31 || ly === 31) v -= 0.18;
  if (wet && n(x * 0.7 + 30, y * 0.7) > 0.62) return rp(H('#102224 #1a3236 #2a4a4e'), n(x * 2, y * 2), x, y);   // a puddle
  return rp(H('#1a2226 #2a3638 #3e4c4c #5a6a66'), v, x, y); }); }
function boneSoil(seed) { const n = fbm(seed, TS, 6, 3), r = artRng(seed), bones = Array.from({ length: 5 }, () => [r() * 64, r() * 64, r() * Math.PI, 4 + r() * 5]); return tex((x, y) => {
  for (const [bx, by, a, l] of bones) { const dx = x - bx, dy = y - by, t = dx * Math.cos(a) + dy * Math.sin(a), s = -dx * Math.sin(a) + dy * Math.cos(a); if (Math.abs(t) < l && Math.abs(s) < (Math.abs(t) > l - 1.5 ? 1.5 : 0.8)) return rp(BONE_C, 0.7 - s * 0.2, x, y); }
  return rp(H('#141618 #1e2424 #2a3232 #3a4440'), n(x, y), x, y); }); }
function vault() { const n = fbm(33, TS, 6, 2); return tex((x, y) => {
  const px = x % 32, py = y % 32;
  if (px < 3 || py < 3) return rp(STONE_C, px === 1 || py === 1 ? 0.6 : 0.3, x, y);
  return rp(H('#0c1012 #141a1e #1e262a'), n(x, y), x, y); }); }

// ------------------------------------------------------------------------------------------------------------- doors
function door(seed, kind, base) {
  const n = fbm(seed, TS, 4, 3), wood = base || H('#1e120c #3a2416 #5a3a20 #7a5430');
  const lock = kind === 'brass' ? H('#6a4a10 #b08020 #e8c050 #fff0a0') : kind === 'bone' ? H('#6a6050 #b0a890 #e8e0cc #ffffff') : null;
  return tex((x, y) => {
    const band = (y >= 10 && y < 14) || (y >= 50 && y < 54);
    if (x < 2 || x > 61) return hex('#0c0806');
    if (band) return (x % 8 === 4 && (y === 11 || y === 51)) ? hex('#c8d0e8') : rp(H('#22262e #3e4450 #66707e'), y % 4 === 2 ? 0.9 : 0.4, x, y);
    if (lock && x >= 38 && x < 54 && y >= 24 && y < 42) {
      const kx = x - 46, ky = y - 31;
      if ((kx * kx + ky * ky < 4) || (Math.abs(kx) < 1 && ky > 0 && ky < 6)) return hex('#050304');
      return EM(rp(lock, 0.55 + (x === 38 || y === 24 ? 0.4 : 0) - (x === 53 || y === 41 ? 0.35 : 0), x, y));   // locks glow so they read across a room
    }
    if (!lock && (x - 48) ** 2 + (y - 32) ** 2 < 16 && (x - 48) ** 2 + (y - 32) ** 2 > 6) return hex('#8a90a0');
    const px = x % 12; if (px === 0) return hex('#120a06');
    return rp(wood, 0.5 + (n(x * 0.3, y * 2) - 0.5) * 0.8 + (px === 1 ? 0.2 : 0) - (px === 11 ? 0.2 : 0), x, y);
  });
}
function gate(seed) {   // the wood's iron gate with a red glow beyond
  const n = fbm(seed, TS, 6, 2);
  return tex((x, y) => {
    const bar = x % 8 < 2 || y < 4 || (y >= 30 && y < 33);
    if (bar) return rp(H('#14141c #2a2a36 #44444e #6a6a78'), (x % 8 === 0 ? 0.85 : 0.35) + (n(x, y) - 0.5) * 0.3, x, y);
    if (y < 10 && x % 8 === 4) return hex('#2a2a36');
    const g = Math.max(0, 1 - Math.abs(y - 44) / 30) * (0.6 + n(x, y) * 0.5);
    return g > 0.72 ? rgb(110 + g * 90, 16 + g * 20, 14, 254) : rp(H('#050306 #12040a #2a080c #4a0c10'), g * 1.3, x, y);
  });
}
function stairsDown(seed) {
  const n = fbm(seed, TS, 6, 2);
  return tex((x, y) => {
    const arch = Math.abs(x - 32) < 22 && (y > 16 || Math.hypot(x - 32, y - 16) < 22);
    if (!arch) return paperA(x, y);
    if (Math.abs(x - 32) > 20 || (y <= 16 && Math.hypot(x - 32, y - 16) > 20)) return GILT;
    const step = ((y - 20) / 6) | 0;
    if (y > 20 && (y - 20) % 6 === 0) return rgb(200, 60, 30, 254);
    return rp(H('#050306 #160608 #2c080a'), Math.max(0, step / 7) + bayer(x, y) * 0.1 + n(x, y) * 0.05, x, y);
  });
}
function seal(seed) {   // a great round seal of stone, its runes alight
  const n = fbm(seed, TS, 8, 3);
  return tex((x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5), a = Math.atan2(y - 31.5, x - 31.5);
    if (d > 30) return brickA(x, y);
    if ((d > 24 && d < 26) || (d < 10 && d > 8.5)) return rgb(230, 40, 40, 254);
    if (d > 13 && d < 21 && Math.abs(Math.sin(a * 5)) < 0.12) return rgb(200, 30, 40, 254);
    if (d < 4 && Math.abs(y - 31.5) < 1.5) return rgb(255, 80, 60, 254);
    return rp(STONE_C, 0.45 + (n(x, y) - 0.5) * 0.6 - d / 80, x, y);
  });
}

/** Everything one realm needs. walls: base images first, then `props` prop images (see raycast.js wallVariant). */
export function realmTextures(id) {
  if (id === 'forest') {
    return { walls: [tex(woodA), tex(woodB), fungusWall(), standingStone(), lanternWall(), fenceWall()], props: 4, jamb: timberJamb(),
             floors: [forestFloor(5, 0), forestFloor(6, 1), forestFloor(7, 2)], floor: null, ceil: null,
             door: door(3, null), lockBrass: door(4, 'brass'), lockBone: door(5, 'bone'), exit: gate(9) };
  }
  if (id === 'mansion') {
    return { walls: [tex(paperA), tex(paperB), portraitWall(), windowWall(), bookshelfWall(), sconceWall(), tornWall()], props: 5, jamb: woodJamb(),
             floors: [parquet(7), rug(8), parquet(9)], floor: null, ceil: coffered(),
             door: door(6, null), lockBrass: door(7, 'brass'), lockBone: door(8, 'bone'), exit: stairsDown(9) };
  }
  return { walls: [tex(brickA), tex(brickB), ossuary(), elderRelief(), torchWall(), grateWall()], props: 4, jamb: stoneJamb(),
           floors: [flags(31, true), flags(32, false), boneSoil(34)], floor: null, ceil: vault(),
           door: door(9, null, H('#1a1010 #2a1814 #4a2a1e #6a4030')), lockBrass: door(10, 'brass'), lockBone: door(11, 'bone'), exit: seal(12) };
}

/** The sky over the wood: a 512 x 96 panorama that wraps around the full turn (art-direction.md §3.2). */
export function skyPanorama() {
  const W = 512, Hh = 96, t = image(W, Hh), n = fbm(77, 512, 8, 4), r = artRng(5);
  const sky = H('#0e0a24 #1b1440 #2e2260 #4a2e72 #7a3a6a');
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const v = y / Hh;
    let c = rp(sky, Math.pow(v, 1.6) * 1.05, x, y, 1);
    // cloud bands stretched 4:1, lit from the moon underneath
    const cl = n(x * 0.5, y * 2.4) - (0.58 - v * 0.15);
    if (cl > 0 && y < Hh - 22) c = cl > 0.08 ? hex('#2e2260') : cl > 0.04 ? hex('#4a3a7a') : (y > 0 && n(x * 0.5, (y - 1) * 2.4) - (0.58 - (y - 1) / Hh * 0.15) > 0.04 ? hex('#6a5a9a') : c);
    t.data[y * W + x] = c;
  }
  for (let i = 0; i < 140; i++) {   // stars of three brightnesses
    const x = (r() * W) | 0, y = (r() * 56) | 0, b = r();
    if (R(t.data[y * W + x]) < 0x30) t.data[y * W + x] = b < 0.15 ? rgb(255, 250, 230, 254) : b < 0.5 ? rgb(180, 170, 220, 255) : rgb(110, 100, 160, 255);
  }
  const mx = 140, my = 26;   // the moon with craters and a two-ring halo
  for (let y = 0; y < 60; y++) for (let x = mx - 30; x < mx + 30; x++) {
    const d = Math.hypot(x - mx, y - my);
    if (d < 11) { const cr = n(x * 5, y * 5) > 0.6; t.data[y * W + x] = cr ? rgb(200, 190, 170, 254) : d > 9.5 ? rgb(230, 220, 196, 254) : rgb(242, 232, 200, 254); }
    else if (d < 15 && ((x + y) & 1)) t.data[y * W + x] = hex('#9a8ab8');
    else if (d < 21 && ((x + y) % 3 === 0)) t.data[y * W + x] = hex('#4a3a78');
  }
  // two layers of tree silhouettes against the horizon
  for (const [col, base, amp, seed] of [[hex('#161232'), 30, 12, 3], [hex('#0c0a1c'), 18, 14, 9]]) {
    const rr = artRng(seed); const tops = new Float32Array(W);
    for (let x = 0; x < W; x++) tops[x] = base;
    for (let k = 0; k < 40; k++) { const cx = rr() * W, w = 5 + rr() * 9, h = amp * (0.5 + rr()); for (let x = Math.floor(cx - w); x < cx + w; x++) { const xx = (x + W) % W, q = 1 - Math.abs(x - cx) / w; tops[xx] = Math.max(tops[xx], base + h * q * (0.85 + ((x & 1) ? 0.15 : 0))); } }
    for (let x = 0; x < W; x++) for (let y = Hh - Math.round(tops[x]); y < Hh; y++) if (y >= 0) t.data[y * W + x] = col;
  }
  return t;
}

export const texAvg = t => { let r = 0, g = 0, b = 0; for (const c of t.data) { r += R(c); g += G(c); b += B(c); } const k = t.data.length; return [r / k, g / k, b / k]; };
export { shade };
