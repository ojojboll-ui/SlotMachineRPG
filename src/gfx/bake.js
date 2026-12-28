// The sprite bake pipeline (graphics.md §1): parts are painted with Canvas 2D as flat "ID colours" (one per
// material, depth and tone), then each pixel is shaded from a pillow height field with a top-left key light,
// ambient occlusion under nearer parts, quantised to the material's hand-picked ramp with dither only on tone
// edges, specular on shiny materials, selective outline, interior depth lines and a baked rim marker (alpha 253).
//
// Usage: bake(w, h, (c, m) => { ell(c, 30, 40, 10, 12, m('skin', 140)); ell(c, 28, 30, 2, 2, m.e('#ff3a2a')); })
//   m(mat, z = 128, tone = 0)   a lit part; z 0..255 (nearer is higher), tone -0.5..0.5 (painted crease or highlight)
//   m.g(mat, z, tone)           a ghost part (alpha 251, drawn on a checker: translucent)
//   m.e(hex) / m.f(hex)         emissive (alpha 254) / flickering emissive (alpha 252)
//   m.flat(hex)                 a lit flat colour with no shading (tiny details)

import { image, hex, rgb, R, G, B } from './paint.js';

const H = a => a.map(c => hex(c));
/** Material ramps, dark to light. Shadows lean cool, highlights warm. */
export const MATS = {
  skin:     { ramp: H(['#141a16', '#26332a', '#3e5240', '#5e7a58', '#8aa278', '#bccb98']) },
  hand:     { ramp: H(['#2c1414', '#5e3026', '#935640', '#c08060', '#e2ab84', '#f8d2ae']) },
  nail:     { ramp: H(['#6a3c30', '#b07c62', '#dcae92', '#f6d8c0', '#ffeede']) },
  coat:     { ramp: H(['#0c0a14', '#1a1726', '#2b2740', '#403b5e', '#5c5680', '#7e78a4']) },
  bone:     { ramp: H(['#2a2018', '#5a4c38', '#9a8a68', '#cfc29c', '#f2ead0']), spec: 1 },
  fur:      { ramp: H(['#0c0a12', '#1c1626', '#2e2440', '#463860', '#66548a', '#8a78b0']) },
  robe:     { ramp: H(['#0e0814', '#1e1030', '#34204e', '#4e3272', '#6e4a96', '#9070bc']) },
  crimson:  { ramp: H(['#2a0408', '#5a0a14', '#8e1a22', '#c43a32', '#ee7a5a']), spec: 1 },
  void:     { ramp: H(['#020104', '#0a0614', '#160e26', '#2a1a48', '#4a2e8a']) },
  cloth:    { ramp: H(['#08070c', '#15131c', '#24202e', '#3a3448', '#565070']) },
  porcelain:{ ramp: H(['#3a3438', '#6e6460', '#a89c92', '#ddd2c4', '#fbf3e6']), spec: 1 },
  drowned:  { ramp: H(['#081618', '#12282a', '#1e4440', '#326858', '#54907a', '#8ac0a0']), spec: 1 },
  flesh:    { ramp: H(['#1e0612', '#3e0c26', '#66183e', '#92305a', '#c25c7c', '#ec98a8']), spec: 1 },
  gold:     { ramp: H(['#2e1c06', '#6a4410', '#a87420', '#e0b040', '#fff0a0']), spec: 1 },
  iron:     { ramp: H(['#0e1016', '#22262e', '#3e4450', '#66707e', '#a4aebc', '#dce4f0']), spec: 1 },
  wood:     { ramp: H(['#1a0c06', '#36190c', '#5a2e14', '#84481e', '#b06e32']) },
  ichor:    { ramp: H(['#06140e', '#0e3a24', '#1e6a3a', '#46a050', '#9ae070']), spec: 1 },
  leather:  { ramp: H(['#120a08', '#24140c', '#3e2414', '#5e3a20', '#82542e']) },
  antler:   { ramp: H(['#1a120c', '#3a2a1c', '#6a5038', '#9a7c58', '#c8ac80']) },
  paper:    { ramp: H(['#16101c', '#2e2438', '#4e4058', '#786a80', '#a89aa8', '#d8ccd0']) },
  pale:     { ramp: H(['#2a2028', '#5a4a52', '#9a8a8e', '#cfc2c0', '#f6eee8']), spec: 1 },
  hair:     { ramp: H(['#040306', '#0c0a12', '#16121e', '#22202e']) },
  stone:    { ramp: H(['#121418', '#262a30', '#3e4448', '#5e6466', '#868a88', '#b0b0a8']) },
  marble:   { ramp: H(['#2a2830', '#4e4a56', '#7a7684', '#a8a4b0', '#d4d0d8', '#f4f0f4']), spec: 1 },
  moss:     { ramp: H(['#0a140c', '#16281a', '#244026', '#3a5e34', '#5a8048']) },
  wax:      { ramp: H(['#3a2e22', '#7a6a50', '#b8a684', '#e4d8b8', '#fff8e0']) },
  velvet:   { ramp: H(['#1a040a', '#360a16', '#5a1424', '#822236', '#a8404a']) },
  glass:    { ramp: H(['#0a1018', '#18283a', '#2e4a60', '#5a8098', '#a8d0e0']), spec: 1 },
  ink:      { ramp: H(['#07040b', '#100a16']) },
};
const MAT_KEYS = Object.keys(MATS);
const INK = hex('#07040b'), SPEC_HI = rgb(255, 246, 216);
const Lx = -0.5, Ly = -0.7, Lz = 0.5, Ln = Math.hypot(Lx, Ly, Lz), LX = Lx / Ln, LY = Ly / Ln, LZ = Lz / Ln;
const HX = LX, HY = LY, HZ = LZ + 1, Hn = Math.hypot(HX, HY, HZ);

const canvases = {};
function canvasFor(w, h) {
  const k = w + 'x' + h;
  let c = canvases[k];
  if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; canvases[k] = c; }
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, w, h);
  return ctx;
}

/** Per-bake stats, for the start-up budget. */
export const bakeStats = { n: 0, ms: 0 };

/**
 * opt: { round: pillow radius in px (default 6), relief: normal strength (default 3), rim: 0 | 1 | 2 (px), outline: true,
 *        pre(ctx): called before draw (for transforms), dim: 0..1 darken everything (corpses) }
 */
export function bake(w, h, draw, opt = {}) {
  const t0 = performance.now();
  const ctx = canvasFor(w, h);
  const parts = [], byKey = new Map();
  const reg = (key, p) => {
    let k = byKey.get(key);
    if (k === undefined) {
      k = parts.length; parts.push(p); byKey.set(key, k);
      // an ID colour well away from its neighbours in the list
      const hsh = Math.imul(k + 1, 2654435761) >>> 0;
      p.col = [(hsh & 255), (hsh >>> 8) & 255, (hsh >>> 16) & 255];
      p.css = `rgb(${p.col[0]},${p.col[1]},${p.col[2]})`;
    }
    return parts[k].css;
  };
  const matIndex = name => { const i = MAT_KEYS.indexOf(name); if (i < 0) throw new Error('no material ' + name); return i; };
  const m = (mat, z = 128, tone = 0) => reg(`${mat}|${z}|${tone}`, { mat: matIndex(mat), z, tone, kind: 0 });
  m.g = (mat, z = 128, tone = 0) => reg(`g${mat}|${z}|${tone}`, { mat: matIndex(mat), z, tone, kind: 3 });
  m.e = col => reg('e' + col, { mat: -1, z: 250, tone: 0, kind: 1, emit: hex(col) });
  m.f = col => reg('f' + col, { mat: -1, z: 250, tone: 0, kind: 2, emit: hex(col) });
  m.flat = (col, z = 200) => reg('c' + col + z, { mat: -1, z, tone: 0, kind: 4, emit: hex(col) });
  if (opt.pre) opt.pre(ctx);
  draw(ctx, m);
  const d = ctx.getImageData(0, 0, w, h).data, N = w * h, NP = parts.length;
  // per-part tables
  const pKind = new Uint8Array(NP), pZ = new Uint8Array(NP), pTone = new Float32Array(NP), pGrp = new Int32Array(NP), pSpec = new Uint8Array(NP);
  const pRamp = [], pDark = new Uint32Array(NP), pLine = new Uint32Array(NP), pLineL = new Float32Array(NP), pRim = new Uint32Array(NP), pEmit = new Uint32Array(NP);
  parts.forEach((p, k) => {
    pKind[k] = p.kind; pZ[k] = p.z; pTone[k] = p.tone;
    pGrp[k] = p.kind === 0 || p.kind === 3 ? p.mat * 256 + p.z : 100000 + k;
    const M = p.mat >= 0 ? MATS[MAT_KEYS[p.mat]] : null, r = M ? M.ramp : [INK, INK];
    pRamp[k] = r; pSpec[k] = M && M.spec ? 1 : 0; pDark[k] = r[0]; pLine[k] = r[1]; pLineL[k] = R(r[1]) + G(r[1]) + B(r[1]);
    pRim[k] = r[Math.max(1, r.length - 2 - (opt.dim ? 1 : 0))]; pEmit[k] = p.emit || 0;
  });

  // ---- resolve part ids: exact colour matches first, then anti-aliased pixels take the commonest exact neighbour
  const exact = new Map(); parts.forEach((p, k) => exact.set((p.col[0] << 16) | (p.col[1] << 8) | p.col[2], k));
  const id = new Int16Array(N).fill(-1), fuzzy = [], nb = new Int16Array(9);
  for (let i = 0; i < N; i++) {
    const j = i * 4; if (d[j + 3] < 128) continue;
    const k = exact.get((d[j] << 16) | (d[j + 1] << 8) | d[j + 2]);
    if (k !== undefined) id[i] = k; else fuzzy.push(i);
  }
  for (const i of fuzzy) {
    const x = i % w, y = (i / w) | 0;
    let n = 0, best = -1, bn = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const k = id[yy * w + xx]; if (k >= 0) nb[n++] = k;
    }
    for (let a = 0; a < n; a++) { let c = 0; for (let b = 0; b < n; b++) if (nb[b] === nb[a]) c++; if (c > bn) { bn = c; best = nb[a]; } }
    if (best < 0) {   // nearest ID colour
      const j = i * 4; let bd = 1e9;
      for (let k = 0; k < NP; k++) { const c = parts[k].col, e = (c[0] - d[j]) ** 2 + (c[1] - d[j + 1]) ** 2 + (c[2] - d[j + 2]) ** 2; if (e < bd) { bd = e; best = k; } }
    }
    id[i] = best;
  }
  // group = same material and depth (tone creases do not break the pillow)
  const grp = new Int32Array(N).fill(-1), zz = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const k = id[i]; if (k >= 0) { grp[i] = pGrp[k]; zz[i] = pZ[k]; } }

  // ---- chamfer distance to the group edge (3-4 weights), two passes
  const dist = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, g = grp[i]; if (g < 0) continue;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || grp[i - 1] !== g || grp[i + 1] !== g || grp[i - w] !== g || grp[i + w] !== g) { dist[i] = 3; continue; }
    let v = 1e6, q;
    if ((q = dist[i - 1] + 3) < v) v = q; if ((q = dist[i - w] + 3) < v) v = q;
    if (grp[i - w - 1] === g && (q = dist[i - w - 1] + 4) < v) v = q; if (grp[i - w + 1] === g && (q = dist[i - w + 1] + 4) < v) v = q;
    dist[i] = v;
  }
  for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) {
    const i = y * w + x, g = grp[i]; if (g < 0 || dist[i] === 3) continue;
    let v = dist[i], q;
    if ((q = dist[i + 1] + 3) < v) v = q; if ((q = dist[i + w] + 3) < v) v = q;
    if (grp[i + w + 1] === g && (q = dist[i + w + 1] + 4) < v) v = q; if (grp[i + w - 1] === g && (q = dist[i + w - 1] + 4) < v) v = q;
    dist[i] = v;
  }
  const RR = (opt.round || 6) * 3, hf = new Float32Array(N);
  for (let i = 0; i < N; i++) if (grp[i] >= 0) hf[i] = Math.sqrt((dist[i] < RR ? dist[i] : RR) / RR);

  // ---- shade
  const out = image(w, h), o = out.data, S = opt.relief || 3, dim = opt.dim || 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = id[i]; if (k < 0) continue;
    const kind = pKind[k];
    if (kind === 1 || kind === 2) { o[i] = ((pEmit[k] & 0xffffff) | ((kind === 1 ? 254 : 252) << 24)) >>> 0; continue; }
    if (kind === 4) { o[i] = pEmit[k]; continue; }
    const g = grp[i], hc = hf[i];
    const hr = x < w - 1 && grp[i + 1] === g ? hf[i + 1] : hc, hl = x > 0 && grp[i - 1] === g ? hf[i - 1] : hc;
    const hd = y < h - 1 && grp[i + w] === g ? hf[i + w] : hc, hu = y > 0 && grp[i - w] === g ? hf[i - w] : hc;
    let nx = -(hr - hl) * S, ny = -(hd - hu) * S, nz = 1; const nl = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= nl; ny *= nl; nz = nl;
    const ndl = nx * LX + ny * LY + nz * LZ;
    let v = 0.25 + 0.75 * (ndl > 0 ? ndl : 0) + pTone[k] - dim;
    // ambient occlusion: a nearer part just above or beside
    const z = pZ[k] + 16;
    if ((y > 0 && zz[i - w] > z) || (y > 1 && zz[i - 2 * w] > z) || (x > 0 && zz[i - 1] > z) || (x < w - 1 && zz[i + 1] > z)) v -= 0.18;
    const ramp = pRamp[k], n = ramp.length;
    const t = (v < 0 ? 0 : v > 0.999 ? 0.999 : v) * (n - 1), fl = t | 0, fr = t - fl;
    let idx = fr > 0.35 && fr < 0.65 ? fl + ((x + y) & 1) : Math.round(t);
    if (idx > n - 1) idx = n - 1;
    let c = ramp[idx];
    if (pSpec[k] && !dim) { const nh = (nx * HX + ny * HY + nz * HZ) / Hn; if (nh > 0.985) c = SPEC_HI; else if (nh > 0.95) c = ramp[n - 1]; }
    o[i] = ((c & 0xffffff) | ((kind === 3 ? 251 : 255) << 24)) >>> 0;
  }
  // interior depth lines: a pixel with a much nearer neighbour gets the darker material's step 1
  const line = o.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = id[i]; if (k < 0 || pKind[k] === 1 || pKind[k] === 2) continue;
    const z = zz[i] + 24;
    let j = -1;
    if (x > 0 && zz[i - 1] > z && id[i - 1] >= 0) j = i - 1; else if (x < w - 1 && zz[i + 1] > z && id[i + 1] >= 0) j = i + 1;
    else if (y > 0 && zz[i - w] > z && id[i - w] >= 0) j = i - w; else if (y < h - 1 && zz[i + w] > z && id[i + w] >= 0) j = i + w;
    if (j < 0) continue;
    const kb = id[j]; if (pKind[kb] === 1 || pKind[kb] === 2) continue;
    line[i] = (((pLineL[k] < pLineL[kb] ? pLine[k] : pLine[kb]) & 0xffffff) | (o[i] & 0xff000000)) >>> 0;
  }
  o.set(line);
  // rim marker on the right and top silhouette edges
  const rimW = opt.rim ?? (w >= 90 ? 2 : 1);
  if (rimW) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = id[i]; if (k < 0 || pKind[k] !== 0) continue;
    const openR = x === w - 1 || id[i + 1] < 0, openR2 = rimW > 1 && x < w - 2 && id[i + 1] >= 0 && id[i + 2] < 0 && pKind[id[i + 1]] === 0;
    if (openR || openR2 || y === 0 || id[i - w] < 0) o[i] = ((pRim[k] & 0xffffff) | (253 << 24)) >>> 0;
  }
  // selective outline: the darkest step of the neighbouring material on top/left edges, ink at the bottom/right
  if (opt.outline !== false) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (id[i] >= 0) continue;
      if (x < w - 1 && id[i + 1] >= 0) o[i] = pDark[id[i + 1]];
      else if (y < h - 1 && id[i + w] >= 0) o[i] = pDark[id[i + w]];
      else if ((x > 0 && id[i - 1] >= 0) || (y > 0 && id[i - w] >= 0)) o[i] = INK;
    }
  }
  bakeStats.n++; bakeStats.ms += performance.now() - t0;
  return out;
}

/** Pose helper: interpolate between two numbers. */
export const lerp = (a, b, t) => a + (b - a) * t;
