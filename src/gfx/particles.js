// World-space particles and short-lived dynamic lights, drawn by the raycaster after the sprites and tested
// against its wall and sprite depth (graphics.md §5). Blood and ichor that land write stains into the realm's
// stain layer, which the floor shows for the rest of the realm.
//
//   const P = createParticles();  P.setRealm(RG, realmId);
//   P.spawn(kind, wx, wy, { z, n, col, to: {x, y}, from: {x, y}, life })   kinds: KINDS below
//   P.light(wx, wy, r, [r,g,b], ms)   a dynamic light that fades out over ms
//   P.update(dt, cam)                 call every frame (also keeps the ambient motes around the camera)
//   view.render({ ..., particles: P, dyn: P.lights() })

import { hex } from './paint.js';
import { STAIN } from './realm.js';

const C = s => s.split(' ').map(c => hex(c));
const PAL = {
  blood: C('#8e1a22 #c43a32 #5a0a14 #8e1a22'), gore: C('#5a0a14 #8e1a22 #c43a32 #3a0408'),
  ichorGreen: C('#1e6a3a #46a050 #9ae070 #0e3a24'), ichorBlue: C('#2a6a8a #4ac0e0 #a0f0ff #1a3a5a'), ichorAmber: C('#a8541a #ff9a3a #ffd080 #5a2a0a'), ichorViolet: C('#4e3272 #6e4a96 #a080d0 #2a1a48'),
  bone: C('#9a8a68 #cfc29c #f2ead0 #5a4c38'), sparks: C('#fff0c0 #ffd080 #ffa040 #ff7020'), smoke: C('#6a6470 #4a4652 #8a8490 #3a3640'),
  flame: C('#e0b0ff #b070ff #8a40e0 #4a1a7a'), leech: C('#ff3050 #ff7080 #ffc0c8 #c01030'), banish: C('#a0ff90 #e0ffd0 #60e060 #c0ffb0'),
  heal: C('#7aff6a #c0ffb0 #40c040 #e0ffe0'), gold: C('#ffc23a #fff0a0 #e0b040 #c8862a'), muzzle: C('#fff6c8 #ffd060 #ffa030 #ff6010'),
  firefly: C('#c8ff60 #e8ffa0 #a0e040 #c8ff60'), dust: C('#8a7a6a #a89888 #6a5e52 #c8b8a0'), drip: C('#6a8aa0 #8ab0c8 #4a6a80 #a0c8e0'),
};
// kind: [palette, emissive, gravity, life s, size, count, speed, vz, bounce, stains]
const KINDS = {
  blood:   ['blood', 0, 9, 0.9, 1.6, 14, 1.4, 2.2, 0, 'blood'],
  ichor:   ['ichorGreen', 0, 9, 0.9, 1.6, 14, 1.4, 2.2, 0, 'ichorGreen'],
  chunk:   ['gore', 0, 9, 1.2, 2.6, 18, 1.8, 3.0, 1, 'gore'],
  bone:    ['bone', 0, 9, 1.0, 1.8, 5, 1.6, 2.6, 1, 0],
  sparks:  ['sparks', 1, 7, 0.28, 1.2, 8, 2.6, 1.6, 1, 0],
  smoke:   ['smoke', 0, -0.4, 0.75, 2.6, 3, 0.25, 0.3, 0, 0],
  flame:   ['flame', 1, -1.2, 0.6, 2.0, 30, 0.6, 0.8, 0, 0],
  leech:   ['leech', 1, 0, 0.5, 1.6, 14, 0, 0, 0, 0],
  banish:  ['banish', 1, 0, 0.7, 1.8, 48, 3.0, 0.1, 0, 0],
  heal:    ['heal', 1, -1.0, 0.8, 1.4, 14, 0.3, 0.6, 0, 0],
  gold:    ['gold', 1, 6, 0.9, 1.4, 12, 1.2, 2.4, 1, 0],
  muzzle:  ['muzzle', 1, 0, 0.12, 2.2, 6, 1.0, 0.4, 0, 0],
  motes:   ['dust', 0, 0, 4.0, 1.0, 1, 0.08, 0.02, 0, 0],
};
export const PARTICLE_KINDS = Object.keys(KINDS);

export function createParticles(MAX = 384) {
  const x = new Float32Array(MAX), y = new Float32Array(MAX), z = new Float32Array(MAX), vx = new Float32Array(MAX), vy = new Float32Array(MAX), vz = new Float32Array(MAX);
  const life = new Float32Array(MAX), max = new Float32Array(MAX), size = new Float32Array(MAX), col = new Uint32Array(MAX), kind = new Uint8Array(MAX), flags = new Uint8Array(MAX);
  const tx = new Float32Array(MAX), ty = new Float32Array(MAX);   // homing target (leech)
  const KL = Object.values(KINDS), KN = Object.keys(KINDS);
  let n = 0, stains = null, realm = 'crypt', ichor = 'ichorGreen', lit = 0.9, ambT = 0;
  const lights = [];
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const P = {
    setRealm(RG, id) {
      stains = RG.stains; realm = id; n = 0; lights.length = 0;
      ichor = { forest: 'ichorGreen', mansion: 'ichorBlue', crypt: 'ichorAmber' }[id] || 'ichorGreen';
      lit = Math.min(1.1, Math.max(...RG.ambient) + 0.45);
    },
    count: () => n,
    clear() { n = 0; lights.length = 0; },
    /** kinds: blood, ichor (realm colour unless opts.pal), chunk, bone, sparks, smoke, flame, leech, banish, heal, gold, muzzle, motes */
    spawn(k, wx, wy, o = {}) {
      const ki = KN.indexOf(k); if (ki < 0) return;
      const K = KL[ki], pal = PAL[o.pal || (k === 'ichor' ? ichor : K[0])], cnt = o.n ?? K[5];
      for (let q = 0; q < cnt; q++) {
        let i = n; if (n < MAX) n++; else i = (rnd() * MAX) | 0;
        const a = rnd() * Math.PI * 2, sp = K[6] * (0.4 + rnd() * 0.8);
        x[i] = wx + (o.r ? (rnd() - 0.5) * o.r : 0); y[i] = wy + (o.r ? (rnd() - 0.5) * o.r : 0); z[i] = (o.z ?? 0.5) + (o.zr ? (rnd() - 0.5) * o.zr : 0);
        vx[i] = Math.cos(a) * sp + (o.vx || 0); vy[i] = Math.sin(a) * sp + (o.vy || 0); vz[i] = K[7] * (0.5 + rnd());
        if (k === 'banish') { vx[i] = Math.cos(q / cnt * Math.PI * 2) * K[6]; vy[i] = Math.sin(q / cnt * Math.PI * 2) * K[6]; vz[i] = 0; z[i] = 0.05; }
        if (k === 'leech' && o.to) { tx[i] = o.to.x; ty[i] = o.to.y; vx[i] *= 0.3; vy[i] *= 0.3; vz[i] = 0.6 + rnd(); }
        if (k === 'motes') { vz[i] = (rnd() - 0.5) * 0.1; if (realm === 'crypt') { z[i] = 0.98; vz[i] = 0; } }
        life[i] = max[i] = (o.life ?? K[3]) * (0.7 + rnd() * 0.6);
        size[i] = K[4] * (o.size || 1) * (0.8 + rnd() * 0.4);
        col[i] = o.col !== undefined ? o.col : pal[(rnd() * pal.length) | 0];
        kind[i] = ki; flags[i] = K[1] ? 1 : 0;
      }
    },
    light(wx, wy, r, c, ms = 120) { if (lights.length >= 6) lights.shift(); lights.push({ x: wx, y: wy, r, c, ms, t: 0, k: 1 }); },
    lights: () => lights,
    update(dt, cam) {
      for (let i = lights.length - 1; i >= 0; i--) { const L = lights[i]; L.t += dt * 1000; L.k = Math.max(0, 1 - L.t / L.ms); if (L.k <= 0) lights.splice(i, 1); }
      // ambient motes near the camera: fireflies in the wood, dust in the manor, drips in the crypt
      if (cam) {
        ambT -= dt;
        let motes = 0; for (let i = 0; i < n; i++) if (KN[kind[i]] === 'motes') motes++;
        if (ambT <= 0 && motes < 14) {
          ambT = 0.25;
          const a = cam.ang + (rnd() - 0.5) * 1.4, d = 1 + rnd() * 4;
          const pal = realm === 'forest' ? 'firefly' : realm === 'mansion' ? 'dust' : 'drip';
          P.spawn('motes', cam.x + Math.cos(a) * d, cam.y + Math.sin(a) * d, { z: 0.2 + rnd() * 0.6, pal, n: 1 });
          if (realm === 'forest') flags[n - 1] = 1;
        }
      }
      for (let i = 0; i < n; i++) {
        life[i] -= dt;
        if (life[i] <= 0) { n--; copy(n, i); i--; continue; }
        const K = KL[kind[i]];
        if (KN[kind[i]] === 'leech') { const dx = tx[i] - x[i], dy = ty[i] - y[i]; vx[i] += dx * 12 * dt; vy[i] += dy * 12 * dt; vx[i] *= 0.9; vy[i] *= 0.9; vz[i] -= z[i] * 3 * dt; }
        if (KN[kind[i]] === 'motes' && realm === 'forest') { vx[i] += (rnd() - 0.5) * dt; vy[i] += (rnd() - 0.5) * dt; vz[i] += (rnd() - 0.5) * dt * 0.5; }
        if (KN[kind[i]] === 'motes' && realm === 'crypt' && rnd() < dt * 0.6) vz[i] -= 1.5;
        x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt; vz[i] -= K[2] * dt;
        if (z[i] <= 0.01) {
          if (K[9] && stains) { stain(x[i], y[i], K[9] === 'blood' || K[9] === 'gore' ? (rnd() < 0.5 ? STAIN.blood : STAIN.bloodDark) : STAIN[K[9] === 'ichorGreen' ? ichorStain() : K[9]]); life[i] = 0; continue; }
          if (K[8]) { z[i] = 0.01; vz[i] = -vz[i] * 0.35; vx[i] *= 0.6; vy[i] *= 0.6; if (Math.abs(vz[i]) < 0.2) { vz[i] = 0; vx[i] *= 0.8; vy[i] *= 0.8; } }
          else { z[i] = 0.01; vz[i] = 0; }
        }
        if (z[i] > 0.99) { z[i] = 0.99; vz[i] = 0; }
      }
    },
    render(V, R) {
      const { VW, VH, buf, zbuf, dbuf, projH } = V, { cam, dirX, dirY, plX, plY, inv, horizon, fogAt, fogRR, fogRG, fogRB } = R;
      for (let i = 0; i < n; i++) {
        const rx = x[i] - cam.x, ry = y[i] - cam.y, d = inv * (-plY * rx + plX * ry);
        if (d < 0.15) continue;
        const sx = (VW / 2) * (1 + inv * (dirY * rx - dirX * ry) / d), sy = horizon + projH * (0.5 - z[i]) / d;
        const fade = life[i] / max[i], em = flags[i];
        let s = Math.round(size[i] * 1.6 / d * (KN[kind[i]] === 'smoke' ? 1 + (1 - fade) * 2 : KN[kind[i]] === 'flame' ? 0.4 + fade * 0.8 : 1));
        if (s < 1) s = 1; if (s > 6) s = 6;
        const x0 = Math.round(sx - s / 2), y0 = Math.round(sy - s / 2);
        if (x0 >= VW || y0 >= VH || x0 + s <= 0 || y0 + s <= 0) continue;
        const c = col[i], ff = fogAt(d) * (em ? 0.35 : 1), k = em ? 1 : lit;
        const r0 = (c & 255) * k, g0 = ((c >>> 8) & 255) * k, b0 = ((c >>> 16) & 255) * k;
        const ghost = KN[kind[i]] === 'smoke' ? 1 - fade * 0.8 : fade < 0.3 ? 1 - fade / 0.3 : 0;   // dither out at the end
        for (let yy = y0 < 0 ? 0 : y0; yy < y0 + s && yy < VH; yy++) {
          const fr = fogRR[yy], fg = fogRG[yy], fb = fogRB[yy];
          const r = r0 + (fr - r0) * ff, g = g0 + (fg - g0) * ff, b = b0 + (fb - b0) * ff;
          const pc = (0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r)) >>> 0;
          for (let xx = x0 < 0 ? 0 : x0; xx < x0 + s && xx < VW; xx++) {
            if (d >= zbuf[xx] || d > dbuf[yy * VW + xx] + 0.02) continue;
            if (ghost && ((xx + yy + (i & 1)) & 1) && ghost > 0.4) continue;
            buf[yy * VW + xx] = pc;
          }
        }
      }
    },
  };
  function ichorStain() { return ichor; }
  function stain(wx, wy, idx) {
    if (!idx || wx < 0 || wy < 0 || wx >= stains.w || wy >= stains.h) return;
    const S = stains.s, W = stains.w * S, sx = (wx * S) | 0, sy = (wy * S) | 0;
    stains.data[sy * W + sx] = idx;
    if (rnd() < 0.5 && sx + 1 < W) stains.data[sy * W + sx + 1] = idx;
    if (rnd() < 0.3 && sy + 1 < stains.h * S) stains.data[(sy + 1) * W + sx] = idx;
  }
  function copy(from, to) { x[to] = x[from]; y[to] = y[from]; z[to] = z[from]; vx[to] = vx[from]; vy[to] = vy[from]; vz[to] = vz[from]; life[to] = life[from]; max[to] = max[from]; size[to] = size[from]; col[to] = col[from]; kind[to] = kind[from]; flags[to] = flags[from]; tx[to] = tx[from]; ty[to] = ty[from]; }
  return P;
}
