// Pre-rendered 3D to pixel art, the way mid-90s games made their view models: a small z-buffered rasteriser draws swept
// spheres (fingers, arms, stocks), cylinders and boxes in perspective, then every pixel is lit and snapped to the same
// hand-picked ramps as the painted sprites (bake.js), with ink lines where one part passes in front of another.
//
// Space: centimetres. x right, y up, z forward (away from the hunter).

import { image, hex, R, G, B } from './paint.js';
import { MATS } from './bake.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const INK = hex('#07040b');

/** cam: { eye, at, focal (px), cx, cy } */
export function createModel(w, h, cam) {
  const N = w * h, depth = new Float32Array(N).fill(1e9), nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N);
  const part = new Int16Array(N).fill(-1), parts = [];
  const F = norm(sub(cam.at, cam.eye)), X = norm(cross([0, 1, 0], F)), Y = cross(F, X);
  let xf = p => p;
  const view = p => { const q = sub(xf(p), cam.eye); return [dot(q, X), dot(q, Y), dot(q, F)]; };
  const scr = v => [cam.cx + v[0] / v[2] * cam.focal, cam.cy - v[1] / v[2] * cam.focal];
  const reg = (mat, o = {}) => { parts.push({ mat, tone: o.tone || 0, line: o.line ?? 1, group: o.group ?? parts.length }); return parts.length - 1; };
  const put = (i, z, a, b, c, k) => { if (z < depth[i]) { depth[i] = z; nx[i] = a; ny[i] = b; nz[i] = c; part[i] = k; } };

  function ball(c, r, k, sq) {                      // c in view space; sq flattens the normal's depth a little
    if (c[2] < 3) return;
    const [sx, sy] = scr(c), pr = r / c[2] * cam.focal; if (pr < 0.3) return;
    const x0 = Math.max(0, Math.ceil(sx - pr)), x1 = Math.min(w - 1, Math.floor(sx + pr)), y0 = Math.max(0, Math.ceil(sy - pr)), y1 = Math.min(h - 1, Math.floor(sy + pr));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x - sx) / pr, dy = (y - sy) / pr, q = 1 - dx * dx - dy * dy; if (q < 0) continue;
      const dz = Math.sqrt(q); put(y * w + x, c[2] - dz * r, dx, -dy, dz * (sq || 1), k);
    }
  }
  function tri(a, b, c, na, nb, nc, k) {
    if (a[2] < 3 || b[2] < 3 || c[2] < 3) return;
    const A = scr(a), Bq = scr(b), C = scr(c), ar = (Bq[0] - A[0]) * (C[1] - A[1]) - (Bq[1] - A[1]) * (C[0] - A[0]); if (Math.abs(ar) < 1e-6) return;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], Bq[0], C[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], Bq[0], C[0])));
    const y0 = Math.max(0, Math.floor(Math.min(A[1], Bq[1], C[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], Bq[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / ar, v = ((Bq[0] - A[0]) * (y - A[1]) - (Bq[1] - A[1]) * (x - A[0])) / ar;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
      const t = 1 - u - v, z = 1 / (t / a[2] + u / b[2] + v / c[2]);
      put(y * w + x, z, t * na[0] + u * nb[0] + v * nc[0], t * na[1] + u * nb[1] + v * nc[1], t * na[2] + u * nb[2] + v * nc[2], k);
    }
  }
  const M = {
    parts,
    /** Everything drawn inside fn is moved by f(point). */
    moved(f, fn) { const o = xf; xf = p => o(f(p)); fn(); xf = o; },
    project: p => scr(view(p)),
    /** A tube of spheres through pts [[x, y, z, r], ...] (straight between points; smooth: a rounded curve through them). */
    sweep(pts, mat, o = {}) {
      const k = reg(mat, o); let P = pts;
      if (o.smooth) { P = []; for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 6; j++) { const t = j / 6, q = n => { const a = pts[Math.max(0, i - 1)][n], b = pts[i][n], c = pts[i + 1][n], d = pts[Math.min(pts.length - 1, i + 2)][n]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }; P.push([q(0), q(1), q(2), q(3)]); } P.push(pts[pts.length - 1]); }
      for (let i = 0; i < P.length - 1; i++) {
        const a = view(P[i]), b = view(P[i + 1]), len = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = Math.max(1, Math.ceil(len / Math.max(0.12, Math.min(P[i][3], P[i + 1][3]) * 0.22)));
        for (let j = 0; j <= n; j++) { const t = j / n; ball([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], P[i][3] + (P[i + 1][3] - P[i][3]) * t, k, o.flat); }
      }
      return k;
    },
    /** A cylinder from a to b. o.flutes: darker grooves round the front; o.cap: material of the far and near discs; o.bore */
    cyl(a, b, ra, rb, mat, o = {}) {
      const k = reg(mat, o), n = 20, d = norm(sub(b, a)), u = norm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u);
      const ring = (p, r, s) => { const c = Math.cos(s), q = Math.sin(s); return [p[0] + (u[0] * c + v[0] * q) * r, p[1] + (u[1] * c + v[1] * q) * r, p[2] + (u[2] * c + v[2] * q) * r]; };
      const o0 = view(a), o1 = view(b), dirv = norm(sub(o1, o0));
      const vn = (p, c) => { const e = sub(p, c), al = dot(e, dirv); const m = norm([e[0] - dirv[0] * al, e[1] - dirv[1] * al, e[2] - dirv[2] * al]); return [m[0], m[1], -m[2]]; };
      const g = o.flutes ? reg(mat, { ...o, tone: (o.tone || 0) - 0.3, group: parts[k].group }) : k;
      for (let i = 0; i < n * (o.flutes ? 2 : 1); i++) {
        const st = Math.PI * 2 / (n * (o.flutes ? 2 : 1)), s0 = i * st, s1 = s0 + st, dark = o.flutes && Math.cos((s0 + st / 2) * o.flutes) > 0.35;
        const A0 = view(ring(a, ra, s0)), A1 = view(ring(a, ra, s1)), B0 = view(ring(b, rb, s0)), B1 = view(ring(b, rb, s1));
        const n0 = vn(A0, o0), n1 = vn(A1, o0), kk = dark ? g : k;
        tri(A0, B0, B1, n0, n0, n1, kk); tri(A0, B1, A1, n0, n1, n1, kk);
      }
      for (const [p, r, s] of [[a, ra, -1], [b, rb, 1]]) {
        const c = view(p), nn = [dirv[0] * s, dirv[1] * s, -dirv[2] * s], kc = reg(o.cap || mat, { tone: (o.tone || 0) + 0.05, group: parts[k].group });
        for (let i = 0; i < n; i++) tri(c, view(ring(p, r, i / n * Math.PI * 2)), view(ring(p, r, (i + 1) / n * Math.PI * 2)), nn, nn, nn, kc);
      }
      return k;
    },
    /** A box: centre, half sizes along its own axes, optional pitch (about x) in radians. */
    box(c, hs, mat, o = {}) {
      const k = reg(mat, o), cp = Math.cos(o.pitch || 0), sp = Math.sin(o.pitch || 0);
      const at = (x, y, z) => view([c[0] + x * hs[0], c[1] + y * hs[1] * cp - z * hs[2] * sp, c[2] + y * hs[1] * sp + z * hs[2] * cp]);
      const faces = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]];
      const mid = at(0, 0, 0);
      for (const f of faces) M.quad(f.map(p => at(...p)), k, mid);
      return k;
    },
    quad(v, k, mid) {   // view-space corners; the normal faces away from mid
      let n = norm(cross(sub(v[1], v[0]), sub(v[2], v[0]))); const e = sub(v[0], mid);
      if (dot(n, e) < 0) n = [-n[0], -n[1], -n[2]];
      n = [n[0], n[1], -n[2]]; tri(v[0], v[1], v[2], n, n, n, k); tri(v[0], v[2], v[3], n, n, n, k);
    },
    /** A ribbon (a blade): centre line points, edge offset direction, half width. */
    blade(pts, side, mat, o = {}) {
      const k = reg(mat, o), k2 = reg(mat, { ...o, tone: (o.tone || 0) + 0.3, group: parts[k].group });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], q = (p, s) => view([p[0] + side[0] * p[3] * s, p[1] + side[1] * p[3] * s, p[2] + side[2] * p[3] * s]);
        const n = [0.25, 0.35, 0.9], n2 = [-0.5, 0.6, 0.6];
        for (const [s0, s1, kk, nn] of [[-1, 0.25, k, n], [0.25, 1, k2, n2]]) { const A0 = q(a, s0), A1 = q(a, s1), B0 = q(b, s0), B1 = q(b, s1); tri(A0, B0, B1, nn, nn, nn, kk); tri(A0, B1, A1, nn, nn, nn, kk); }
      }
    },
    /** Light, quantise, ink. Returns a sprite image. */
    render() {
      const out = image(w, h), o = out.data, L = norm([-0.45, 0.75, 0.5]), Hh = norm([L[0], L[1], L[2] + 1]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, k = part[i]; if (k < 0) continue;
        const P = parts[k], T = MATS[P.mat], n = T.ramp.length; const m = norm([nx[i], ny[i], nz[i]]);
        const d = dot(m, L), gr = P.group;
        let v = 0.2 + 0.72 * Math.max(0, d) + 0.1 * Math.max(0, m[1]) + P.tone;
        // contact shade: something of another part just above and nearer
        for (let q = 1; q <= 3; q++) { const j = i - q * w; if (j >= 0 && part[j] >= 0 && parts[part[j]].group !== gr && depth[j] < depth[i] - 0.25) { v -= 0.16; break; } }
        const t = Math.max(0, Math.min(0.999, v)) * (n - 1), fl = t | 0, fr = t - fl;
        let c = T.ramp[Math.min(n - 1, fr > 0.4 && fr < 0.6 ? fl + ((x + y) & 1) : Math.round(t))];
        if (T.spec && dot(m, Hh) > 0.965) c = T.ramp[n - 1];
        // ink between parts and at folds in depth: on the farther side of the edge
        let edge = false, soft = false;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (j < 0 || part[j] < 0) continue; const dd = depth[i] - depth[j];
          if (parts[part[j]].group !== gr && dd > 0.12) { if (parts[part[j]].line && P.line) edge = true; } else if (dd > 1.1) soft = true;
        }
        if (edge) c = T.ramp[Math.min(1, n - 1)]; else if (soft) c = T.ramp[Math.min(1, n - 1)];
        const up = y === 0 || part[i - w] < 0, rt = x < w - 1 && part[i + 1] < 0;
        o[i] = ((c & 0xffffff) | (0xff000000)) >>> 0;
        if ((up || rt) && !edge) o[i] = ((T.ramp[Math.max(1, n - 2)] & 0xffffff) | 0xff000000) >>> 0;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (part[i] >= 0) continue;
        if ((x > 0 && part[i - 1] >= 0) || (x < w - 1 && part[i + 1] >= 0) || (y > 0 && part[i - w] >= 0) || (y < h - 1 && part[i + w] >= 0)) o[i] = INK;
      }
      return out;
    },
  };
  void R; void G; void B;
  return M;
}
