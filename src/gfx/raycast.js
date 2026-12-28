// The first-person view: a grid raycaster in the Wolfenstein / Doom RPG tradition, drawn into a small pixel buffer.
// Textured walls (per-face variants, door jambs, animated wall lights) with sliding inset doors, textured floor per
// room and ceiling (or the sky), coloured light (static map + flickering map + dynamic lights) plus the hunter's
// lantern, a vertical fog gradient, blob shadows, billboard sprites with baked rim light, and particles, all clipped
// against a per-column wall depth and a per-pixel sprite depth.
//
// Texel alpha codes (see paint.js): 255 lit, 254 emissive, 253 rim (lit or the realm rim colour, whichever is
// brighter), 252 flickering emissive, 251 ghost (drawn on a checker, for translucent shades).
//
// The inner loops avoid closures and Math calls: light is constant per wall column and per sprite, so each of
// them precomputes its 4 or 16 dither-cell shades; floor rows precompute the lantern and fog terms.

import { T, isDoorTile } from '../world/maze.js';
import { BAYER } from './paint.js';
import { TS } from './textures.js';

export const FOV_PLANE = 0.6, LQ = 8, LMAX = 1.2;   // light is capped so lit texels keep their hue instead of clipping            // light quantisation steps (the visible 90s banding)
const INVQ = 1 / LQ;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

export function createView(VW, VH) {
  const buf = new Uint32Array(VW * VH), zbuf = new Float32Array(VW), dbuf = new Float32Array(VW * VH);
  const projH = (VW / 2) / FOV_PLANE;
  const skyU = new Int32Array(VW), uTab = new Int16Array(VW), vTab = new Int16Array(VH);
  const fogRR = new Float32Array(VH), fogRG = new Float32Array(VH), fogRB = new Float32Array(VH);
  const QR = new Float32Array(16), QG = new Float32Array(16), QB = new Float32Array(16), FL = new Float32Array(16);
  let lmWork = null;
  const V = { VW, VH, buf, zbuf, dbuf, projH, ms: 0, horizon: VH >> 1 };

  /**
   * s: { L, tex, sky, lm, lmS, cam: {x, y, ang, bob}, ambient, lantern, fog, fogDist, sprites, doorAnim, time,
   *      // optional:
   *      fog2 (fog colour at the top and bottom of the view), floorLight, lanternR, rim [r,g,b], rimK,
   *      lmF (flickering light map, same size as lm), dyn [{x, y, r, c:[r,g,b]}], floorMap (Uint8Array per tile,
   *      index into tex.floors), stains ({ data: Uint8Array, s, pal: Uint32Array }), particles (from particles.js),
   *      shadows (default true), flash (legacy lantern boost) }
   */
  V.render = s => {
    const t0 = performance.now();
    const { L, tex, cam } = s, W = L.w, Hh = L.h, time = s.time ?? performance.now();
    const dirX = Math.cos(cam.ang), dirY = Math.sin(cam.ang), plX = -dirY * FOV_PLANE, plY = dirX * FOV_PLANE;
    const horizon = (VH >> 1) + (cam.bob || 0); V.horizon = horizon;
    const amb = s.ambient, lan = s.lantern, fog = s.fog, fogD = s.fogDist, lmS = s.lmS || 4, lmW = W * lmS, lmH = Hh * lmS;
    const floorL = s.floorLight ?? 0.12, lanR = s.lanternR ?? 7.0, lanBoost = 1 + (s.flash || 0);
    const rim = s.rim || [138, 176, 255], rimK0 = s.rimK ?? 0.55;
    const flick = 0.85 + 0.1 * Math.sin(time * 0.0071) + 0.05 * Math.sin(time * 0.0133 + 1);
    V.flicker = flick;
    const lanK = d => (d < 1.2 ? 1 : smooth(lanR, 1.2, d)) * lanBoost;
    const fogAt = d => { const f = Math.max(0, Math.min(1, (d - 0.8) / fogD)); return f * (2 - f) * 0.97; };

    // ---- light map for this frame: static + flicker * f + dynamic lights
    let lm = s.lm;
    if (lm && (s.lmF || (s.dyn && s.dyn.length))) {
      if (!lmWork || lmWork.length !== lm.length) lmWork = new Float32Array(lm.length);
      const lf = s.lmF;
      if (lf) for (let i = 0; i < lm.length; i++) lmWork[i] = lm[i] + lf[i] * flick;
      else lmWork.set(lm);
      if (s.dyn) for (const d of s.dyn) {
        const R = d.r, x0 = Math.max(0, ((d.x - R) * lmS) | 0), x1 = Math.min(lmW, Math.ceil((d.x + R) * lmS));
        const y0 = Math.max(0, ((d.y - R) * lmS) | 0), y1 = Math.min(lmH, Math.ceil((d.y + R) * lmS)), c = d.c, k0 = d.k ?? 1;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const dx = (x + 0.5) / lmS - d.x, dy = (y + 0.5) / lmS - d.y, q = 1 - Math.sqrt(dx * dx + dy * dy) / R;
          if (q <= 0) continue;
          const k = q * q * k0, j = (y * lmW + x) * 3;
          lmWork[j] += c[0] * k; lmWork[j + 1] += c[1] * k; lmWork[j + 2] += c[2] * k;
        }
      }
      lm = lmWork;
    }
    const lmAt = (wx, wy, out) => {
      if (!lm) { out[0] = out[1] = out[2] = 0; return; }
      const ix = Math.max(0, Math.min(lmW - 1, (wx * lmS) | 0)), iy = Math.max(0, Math.min(lmH - 1, (wy * lmS) | 0)), j = (iy * lmW + ix) * 3;
      out[0] = lm[j]; out[1] = lm[j + 1]; out[2] = lm[j + 2];
    };
    const tmp = [0, 0, 0];
    V.lightAt = (wx, wy, lanK0 = 0.35) => { const o = [0, 0, 0]; lmAt(wx, wy, o); return [amb[0] + lan[0] * lanK0 + o[0], amb[1] + lan[1] * lanK0 + o[1], amb[2] + lan[2] * lanK0 + o[2]]; };

    // ---- fog colour per row: lighter at the horizon, darker at the top and bottom
    const f2 = s.fog2 || [fog[0] * 0.55, fog[1] * 0.55, fog[2] * 0.55];
    for (let y = 0; y < VH; y++) {
      const k = Math.min(1, Math.abs(y - horizon) / (VH * 0.5)), kk = k * k;
      fogRR[y] = fog[0] + (f2[0] - fog[0]) * kk; fogRG[y] = fog[1] + (f2[1] - fog[1]) * kk; fogRB[y] = fog[2] + (f2[2] - fog[2]) * kk;
    }
    dbuf.fill(1e9);

    // ---------------- floor, ceiling, sky
    const floors = (tex.floors || [tex.floor]).map(t => t.data), fmap = s.floorMap, ceilT = tex.ceil ? tex.ceil.data : null, sky = s.sky;
    const st = s.stains, stD = st ? st.data : null, stS = st ? st.s : 0, stW = W * stS, stP = st ? st.pal : null;
    const rx0 = dirX - plX, ry0 = dirY - plY, rx1 = dirX + plX, ry1 = dirY + plY;
    if (!ceilT && sky) {
      const sw = sky.w, k2 = sw * 2 / (Math.PI * 2);
      for (let x = 0; x < VW; x++) { let u = Math.floor((cam.ang + Math.atan((2 * x / VW - 1) * FOV_PLANE)) * k2) % sw; if (u < 0) u += sw; skyU[x] = u; }
    }
    const flv = [0, 0, 0, 0];
    for (let y = 0; y < VH; y++) {
      const below = y > horizon, p = below ? y - horizon : horizon - y, row = y * VW;
      const fr = fogRR[y], fg = fogRG[y], fb = fogRB[y];
      if (p < 0.5) { const c = (0xff000000 | (fb << 16) | (fg << 8) | fr) >>> 0; for (let x = 0; x < VW; x++) buf[row + x] = c; continue; }
      const rowD = projH * 0.5 / p;
      if (!below && !ceilT) {          // sky
        const sv = Math.max(0, Math.min(sky.h - 1, sky.h - 1 - Math.floor((horizon - y) * sky.h / (horizon + 1)))), so = sv * sky.w, sd = sky.data;
        for (let x = 0; x < VW; x++) buf[row + x] = (sd[so + skyU[x]] | 0xff000000) >>> 0;
        continue;
      }
      const ff = fogAt(rowD), lk = lanK(rowD);
      const br = amb[0] + lan[0] * lk, bg = amb[1] + lan[1] * lk, bb = amb[2] + lan[2] * lk;
      const by = (y & 3) << 2;
      for (let i = 0; i < 4; i++) { let q = Math.floor(ff * 8 + BAYER[by | i]); flv[i] = (q < 0 ? 0 : q > 8 ? 8 : q) * 0.125; }
      let fx = cam.x + rowD * rx0, fy = cam.y + rowD * ry0;
      const sx = rowD * (rx1 - rx0) / VW, sy = rowD * (ry1 - ry0) / VW;
      const fogC = (0xff000000 | (fb << 16) | (fg << 8) | fr) >>> 0;
      for (let x = 0; x < VW; x++, fx += sx, fy += sy) {
        if (fx < 0 || fy < 0 || fx >= W || fy >= Hh) { buf[row + x] = fogC; continue; }
        const ix = fx | 0, iy = fy | 0;
        const tx = ((fx - ix) * TS) | 0, ty = ((fy - iy) * TS) | 0;
        let c = below ? floors[fmap ? fmap[iy * W + ix] : 0][ty * TS + tx] : ceilT[ty * TS + tx];
        if (below && stD) { const sv = stD[((fy * stS) | 0) * stW + ((fx * stS) | 0)]; if (sv) { const sc = stP[sv]; c = ((((c >>> 16) & 255) * ((sc >>> 16) & 255) >> 8) << 16 | (((c >>> 8) & 255) * ((sc >>> 8) & 255) >> 8) << 8 | ((c & 255) * (sc & 255) >> 8) | (c & 0xff000000)) >>> 0; } }   // stains tint the floor
        let lr = br, lg = bg, lb = bb;
        if (lm) { const j = (((fy * lmS) | 0) * lmW + ((fx * lmS) | 0)) * 3; lr += lm[j]; lg += lm[j + 1]; lb += lm[j + 2]; }
        if (lr < floorL) lr = floorL; if (lg < floorL) lg = floorL; if (lb < floorL) lb = floorL;
        if (lr > LMAX) lr = LMAX; if (lg > LMAX) lg = LMAX; if (lb > LMAX) lb = LMAX;
        const d = BAYER[by | (x & 3)], f = flv[x & 3];
        let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
        if ((c >>> 24) !== 254) { r *= ((lr * LQ + d) | 0) * INVQ; g *= ((lg * LQ + d) | 0) * INVQ; b *= ((lb * LQ + d) | 0) * INVQ; }
        r += (fr - r) * f; g += (fg - g) * f; b += (fb - b) * f;
        buf[row + x] = (0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r)) >>> 0;
      }
    }

    // ---------------- walls
    const tiles = L.tiles, frameI = (time / 120 | 0) & 3;
    const qa = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], fa = [0, 0, 0, 0];
    for (let x = 0; x < VW; x++) {
      const camX = 2 * x / VW - 1, rdx = dirX + plX * camX, rdy = dirY + plY * camX;
      let mx = Math.floor(cam.x), my = Math.floor(cam.y);
      const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy), stx = rdx < 0 ? -1 : 1, sty = rdy < 0 ? -1 : 1;
      let sdx = (rdx < 0 ? cam.x - mx : mx + 1 - cam.x) * ddx, sdy = (rdy < 0 ? cam.y - my : my + 1 - cam.y) * ddy;
      let side = 0, dist = 30, texImg = null, u = 0, hit = false;
      for (let it = 0; it < 64 && !hit; it++) {
        if (sdx < sdy) { sdx += ddx; mx += stx; side = 0; } else { sdy += ddy; my += sty; side = 1; }
        if (mx < 0 || my < 0 || mx >= W || my >= Hh) { dist = side ? sdy - ddy : sdx - ddx; texImg = tex.walls[0]; hit = true; break; }
        const t = tiles[my * W + mx];
        if (t === T.WALL || t === T.EXIT) {
          dist = side === 0 ? sdx - ddx : sdy - ddy;
          const wx = side === 0 ? cam.y + dist * rdy : cam.x + dist * rdx;
          u = wx - Math.floor(wx); if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) u = 1 - u;
          if (t === T.EXIT) texImg = tex.exit;
          else {
            // the floor tile this face looks onto, and its neighbours along the face
            const nx = side === 0 ? mx - stx : mx, ny = side === 1 ? my - sty : my;
            const front = tiles[ny * W + nx];
            const ta = side === 0 ? tiles[(my - 1) * W + mx] : tiles[my * W + mx - 1], tb = side === 0 ? tiles[(my + 1) * W + mx] : tiles[my * W + mx + 1];
            if (tex.jamb && (isDoorTile(front) || isDoorTile(ta) || isDoorTile(tb))) texImg = tex.jamb;
            else texImg = tex.walls[wallVariant(mx, my, side * 2 + (side === 0 ? (stx > 0 ? 0 : 1) : (sty > 0 ? 0 : 1)), tex.walls.length, tex.props || 0)];
          }
          hit = true;
        } else if (isDoorTile(t)) {
          const open = Math.min(1, s.doorAnim(my * W + mx));
          const ns = tiles[my * W + mx - 1] === T.WALL && tiles[my * W + mx + 1] === T.WALL;   // passage runs north-south
          let tt, hu;
          if (ns) { tt = (my + 0.5 - cam.y) / rdy; hu = cam.x + tt * rdx - mx; }
          else { tt = (mx + 0.5 - cam.x) / rdx; hu = cam.y + tt * rdy - my; }
          if (tt > 0 && hu >= 0 && hu < 1 && hu >= open) {
            dist = tt; u = hu - open; side = ns ? 1 : 0;
            texImg = t === T.DOOR ? tex.door : t === T.LOCK_BRASS ? tex.lockBrass : tex.lockBone;
            hit = true;
          }
        }
      }
      if (!texImg) texImg = tex.walls[0];
      if (texImg.frames) texImg = texImg.frames[frameI];
      dist = Math.max(0.05, dist);
      zbuf[x] = dist;
      const lineH = projH / dist, top = horizon - lineH / 2;
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(VH, Math.ceil(top + lineH));
      const tx = Math.min(TS - 1, (u * TS) | 0), data = texImg.data;
      lmAt(cam.x + rdx * (dist - 0.02), cam.y + rdy * (dist - 0.02), tmp);
      const lk = lanK(dist), sk = side === 1 ? 0.8 : 1;
      let lr = (amb[0] + lan[0] * lk + tmp[0]) * sk, lg = (amb[1] + lan[1] * lk + tmp[1]) * sk, lb = (amb[2] + lan[2] * lk + tmp[2]) * sk;
      if (lr < floorL) lr = floorL; if (lg < floorL) lg = floorL; if (lb < floorL) lb = floorL;
      if (lr > LMAX) lr = LMAX; if (lg > LMAX) lg = LMAX; if (lb > LMAX) lb = LMAX;
      const ff = fogAt(dist), bx = x & 3;
      for (let i = 0; i < 4; i++) {
        const d = BAYER[(i << 2) | bx];
        qa[i * 3] = ((lr * LQ + d) | 0) * INVQ; qa[i * 3 + 1] = ((lg * LQ + d) | 0) * INVQ; qa[i * 3 + 2] = ((lb * LQ + d) | 0) * INVQ;
        let q = Math.floor(ff * 8 + d); fa[i] = (q < 0 ? 0 : q > 8 ? 8 : q) * 0.125;
      }
      const ek = 1 - ff * 0.35;
      let tv = (y0 - top) / lineH * TS; const dv = TS / lineH;
      for (let y = y0; y < y1; y++, tv += dv) {
        const c = data[(tv < TS - 1 ? tv | 0 : TS - 1) * TS + tx], a = c >>> 24, i = y & 3;
        let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255, f = fa[i];
        if (a === 254 || a === 252) { const k = a === 252 ? flick : 1; r *= k; g *= k; b *= k; f = 1 - ek; }
        else { r *= qa[i * 3]; g *= qa[i * 3 + 1]; b *= qa[i * 3 + 2]; }
        r += (fogRR[y] - r) * f; g += (fogRG[y] - g) * f; b += (fogRB[y] - b) * f;
        buf[y * VW + x] = (0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r)) >>> 0;
      }
    }

    // ---------------- sprites: project, blob shadows, then draw far to near
    const inv = 1 / (plX * dirY - dirX * plY);
    const list = [];
    for (const sp of s.sprites) {
      if (!sp.img) continue;
      const rx = sp.x - cam.x, ry = sp.y - cam.y, ty = inv * (-plY * rx + plX * ry);
      if (ty > 0.12) list.push({ sp, tx: inv * (dirY * rx - dirX * ry), ty });
    }
    list.sort((a, b) => b.ty - a.ty);
    if (s.shadows !== false) for (const o of list) if (o.sp.shadow !== 0 && !(o.sp.lift > 0.2)) shadow(o.sp, o.ty, o.tx);

    for (const { sp, tx, ty } of list) drawSprite(sp, tx, ty);

    if (s.particles) s.particles.render(V, { cam, dirX, dirY, plX, plY, inv, horizon, fogAt, fogRR, fogRG, fogRB, time });
    V.ms = performance.now() - t0;
    return V;

    function shadow(sp, ty, tx) {
      const R = (sp.shadow || 0.3) * (sp.h > 1 ? 1.4 : 1);
      const near = ty - R, far = ty + R;
      if (near < 0.2) return;
      const yA = Math.max(0, Math.floor(horizon + projH * 0.5 / far)), yB = Math.min(VH - 1, Math.ceil(horizon + projH * 0.5 / near));
      const cx = (VW / 2) * (1 + tx / ty), hw = projH * R / ty * 1.1;
      const xA = Math.max(0, Math.floor(cx - hw)), xB = Math.min(VW - 1, Math.ceil(cx + hw));
      for (let y = yA; y <= yB; y++) {
        const p = y - horizon; if (p < 0.5) continue;
        const rowD = projH * 0.5 / p;
        for (let x = xA; x <= xB; x++) {
          if (rowD >= zbuf[x]) continue;
          const camX = 2 * x / VW - 1, wx = cam.x + rowD * (dirX + plX * camX) - sp.x, wy = cam.y + rowD * (dirY + plY * camX) - sp.y;
          const q = (wx * wx + wy * wy) / (R * R);
          if (q >= 1 || (q > 0.55 && ((x + y) & 1))) continue;
          const i = y * VW + x, c = buf[i];
          buf[i] = (0xff000000 | ((((c >>> 16) & 255) * 0.5) << 16) | ((((c >>> 8) & 255) * 0.5) << 8) | ((c & 255) * 0.5)) >>> 0;
        }
      }
    }

    function drawSprite(sp, tx, ty) {
      const img = sp.img, iw = img.w, ih = img.h, idata = img.data;
      const hPx = projH * sp.h / ty, wPx = hPx * iw / ih;
      const cx = (VW / 2) * (1 + tx / ty) + (sp.dx || 0) * projH / ty;
      const bottom = horizon + projH * 0.5 / ty - (sp.lift || 0) * projH / ty, top = bottom - hPx, left = cx - wPx / 2;
      const xs = Math.max(0, Math.floor(left)), xe = Math.min(VW, Math.ceil(cx + wPx / 2));
      const ys = Math.max(0, Math.floor(top)), ye = Math.min(VH, Math.ceil(bottom));
      if (xs >= xe || ys >= ye) return;
      for (let x = xs; x < xe; x++) { let u = ((x + 0.5 - left) / wPx * iw) | 0; if (u >= iw) u = iw - 1; if (u < 0) u = 0; uTab[x] = sp.flip ? iw - 1 - u : u; }
      for (let y = ys; y < ye; y++) { let v = ((y + 0.5 - top) / hPx * ih) | 0; if (v >= ih) v = ih - 1; if (v < 0) v = 0; vTab[y] = v; }
      // light: ambient + lantern + light map at the feet, a per-sprite boost, never below minLight
      lmAt(sp.x, sp.y, tmp);
      const lk = lanK(ty), br = sp.bright || 0, ml = sp.minLight ?? 0.3;
      let lr = amb[0] + lan[0] * lk + tmp[0] + br, lg = amb[1] + lan[1] * lk + tmp[1] + br, lb = amb[2] + lan[2] * lk + tmp[2] + br;
      if (lr < ml) lr = ml; if (lg < ml) lg = ml; if (lb < ml) lb = ml;
      const sm = sp.maxLight ?? 1.15; if (lr > sm) lr = sm; if (lg > sm) lg = sm; if (lb > sm) lb = sm;
      const ff = fogAt(ty) * (sp.fogK ?? 1);
      for (let i = 0; i < 16; i++) {
        const d = BAYER[i];
        QR[i] = ((lr * LQ + d) | 0) * INVQ; QG[i] = ((lg * LQ + d) | 0) * INVQ; QB[i] = ((lb * LQ + d) | 0) * INVQ;
        let q = Math.floor(ff * 8 + d); FL[i] = (q < 0 ? 0 : q > 8 ? 8 : q) * 0.125;
      }
      const rk = sp.rimK ?? rimK0, rr = rim[0] * rk, rg = rim[1] * rk, rb = rim[2] * rk, ek = 1 - ff * 0.35;
      const alpha = sp.alpha ?? 1, white = sp.flash || 0, tc = sp.tintC, tk = tc ? (sp.tintK ?? 0.5) : 0, tfn = sp.tint;
      for (let x = xs; x < xe; x++) {
        if (ty >= zbuf[x]) continue;
        const u = uTab[x], bx = x & 3;
        for (let y = ys; y < ye; y++) {
          let c = idata[vTab[y] * iw + u];
          const a = c >>> 24;
          if (a < 251) continue;
          const bi = ((y & 3) << 2) | bx;
          if (alpha < 1 && alpha < BAYER[bi] + 0.5) continue;
          if (a === 251 && ((x + y) & 1)) continue;
          const di = y * VW + x;
          if (tfn) c = tfn(c);
          let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255, f;
          if (a === 254 || a === 252) { if (a === 252) { r *= flick; g *= flick; b *= flick; } f = 1 - ek; }
          else {
            r *= QR[bi]; g *= QG[bi]; b *= QB[bi]; f = FL[bi];
            if (a === 253) { if (r < rr) r = rr; if (g < rg) g = rg; if (b < rb) b = rb; }
          }
          if (tk) { r += (tc[0] - r) * tk; g += (tc[1] - g) * tk; b += (tc[2] - b) * tk; }
          if (white) { r += (255 - r) * white; g += (250 - g) * white; b += (240 - b) * white; }
          r += (fogRR[y] - r) * f; g += (fogRG[y] - g) * f; b += (fogRB[y] - b) * f;
          buf[di] = (0xff000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r)) >>> 0;
          dbuf[di] = ty;
        }
      }
    }
  };
  return V;
}

/**
 * Which wall image a face shows. face = side * 2 + direction. Base images first, then `props` prop images at the
 * end of the list (portraits, torches, niches); props never sit on two faces of neighbouring tiles.
 */
export const wallVariant = (x, y, face, n, props = 0) => {
  let h = (x * 374761393 + y * 668265263 + face * 2246822519) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; h ^= h >>> 16;
  const r = h % 100, base = n - props;
  if (props && r < 26 && ((x * 3 + y * 5 + (face >> 1)) % 3) === 0) return base + ((h >>> 8) % props);
  if (base <= 1) return 0;
  return r < 62 ? 0 : 1 + ((h >>> 12) % (base - 1));
};

/**
 * Static coloured light map at lmS samples per tile: light sources (candles, braziers, the way out) with a falloff,
 * occluded by walls (a tile-level line test). Sources with `flicker: true` go to a second map (lmF), which the
 * renderer scales by the flicker value each frame.
 */
export function buildLightMap(L, sources, opaque, lmS = 4) {
  const W = L.w * lmS, H = L.h * lmS, lm = new Float32Array(W * H * 3);
  let lmF = null;
  for (const s of sources) {
    const R = s.r || 3.5, dst = s.flicker ? (lmF || (lmF = new Float32Array(W * H * 3))) : lm;
    for (let y = Math.max(0, Math.floor((s.y - R) * lmS)); y < Math.min(H, Math.ceil((s.y + R) * lmS)); y++) {
      for (let x = Math.max(0, Math.floor((s.x - R) * lmS)); x < Math.min(W, Math.ceil((s.x + R) * lmS)); x++) {
        const wx = (x + 0.5) / lmS, wy = (y + 0.5) / lmS, d = Math.hypot(wx - s.x, wy - s.y);
        if (d >= R) continue;
        if (!clear(s.x, s.y, wx, wy, opaque, s.tile)) continue;
        const k = (1 - d / R) ** 2 * (s.k || 1), j = (y * W + x) * 3;
        dst[j] += s.c[0] * k; dst[j + 1] += s.c[1] * k; dst[j + 2] += s.c[2] * k;
      }
    }
  }
  return { lm, lmF, lmS };
}
function clear(ax, ay, bx, by, opaque, srcTile) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
  for (let i = 1; i < n; i++) {
    const x = Math.floor(ax + (bx - ax) * i / n), y = Math.floor(ay + (by - ay) * i / n);
    if (srcTile && x === srcTile[0] && y === srcTile[1]) continue;
    if (opaque(x, y)) return false;
  }
  return true;
}

/**
 * Light sources for the animated wall lights the renderer will show (torches, sconces, fireplaces): every wall face
 * next to a floor tile whose variant has `light` on its image. Uses the same variant choice as the renderer.
 */
export function wallLights(L, tex) {
  const out = [], W = L.w, n = tex.walls.length, props = tex.props || 0;
  const faces = [[1, 0, 0, 0], [-1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 1]];   // step from the floor tile, side, dir
  for (let y = 1; y < L.h - 1; y++) for (let x = 1; x < W - 1; x++) {
    const t = L.tiles[y * W + x]; if (t === T.WALL || t === T.EXIT || isDoorTile(t)) continue;
    for (const [dx, dy, side, dir] of faces) {
      const mx = x + dx, my = y + dy; if (L.tiles[my * W + mx] !== T.WALL) continue;
      const ta = side === 0 ? L.tiles[(my - 1) * W + mx] : L.tiles[my * W + mx - 1], tb = side === 0 ? L.tiles[(my + 1) * W + mx] : L.tiles[my * W + mx + 1];
      if (tex.jamb && (isDoorTile(ta) || isDoorTile(tb))) continue;
      const img = tex.walls[wallVariant(mx, my, side * 2 + dir, n, props)];
      if (img.light) out.push({ x: x + 0.5 + dx * 0.4, y: y + 0.5 + dy * 0.4, c: img.light, r: img.lightR || 4, flicker: true });
    }
  }
  return out;
}
