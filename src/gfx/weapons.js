// The hunter's weapons in first person (graphics.md §6, art-direction.md §6): baked through bake.js (iron, wood,
// leather glove, coat sleeve), several frames each, lit by the light at the camera through a cached tint, with
// muzzle-flash variants and the sabre's smear arc.
//
//   const FPW = buildFirstPerson();
//   drawWeapon(ctx, FPW, key, { fire: 0..1 (1 = just fired), swing: 0..1, bob, sway, light: [r,g,b] }, VW, VH, now)

import { bake } from './bake.js';
import { toCanvas, ell, poly, stroke } from './paint.js';

// Seen from behind the hand, barrels running up into the view toward its centre (the 90s arcade framing). Hands are bare
// skin under a white shirt cuff and a dark coat with a brass button, so they never blur into wood or leather.

/** A forearm from the wrist (x, y) down to (tx, ty): coat, button, shirt cuff. w: half width at the wrist. */
function forearm(c, m, x, y, tx, ty, w) {
  const l = Math.hypot(tx - x, ty - y), dx = (tx - x) / l, dy = (ty - y) / l, nx = -dy, ny = dx;
  const at = (d, s) => [x + dx * d + nx * s, y + dy * d + ny * s], band = (d0, d1, s0, s1, col) => poly(c, [...at(d0, -s0), ...at(d0, s0), ...at(d1, s1), ...at(d1, -s1)], col);
  band(-3, 9, w * 0.85, w * 0.95, m('hand', 176, -0.08));                 // wrist
  band(12, l + 20, w * 1.45, w * 2.1, m('cloth', 150, 0.18));             // coat
  band(12, 17, w * 1.5, w * 1.55, m('cloth', 156, 0.34));                 // its turned hem
  band(6, 13, w * 1.15, w * 1.2, m('porcelain', 162, 0.1));               // shirt cuff
  const [bx, by] = at(23, w * 0.9); ell(c, bx, by, 2, 2, m('gold', 170));
}
/** A right hand closed round an upright grip at (x, y), seen from behind: fingers wrap in from the left, thumb over the top. */
function gripHand(c, m, x, y, trigger) {
  poly(c, [x - 3, y - 12, x + 9, y - 14, x + 17, y - 5, x + 18, y + 9, x + 12, y + 20, x, y + 20, x - 5, y + 8], m('hand', 190));    // back of the hand
  stroke(c, [x + 8, y - 6, x + 11, y + 10], m('hand', 191, -0.16), 1); stroke(c, [x + 3, y - 5, x + 5, y + 12], m('hand', 191, -0.12), 1);
  for (let i = 0; i < 3; i++) { ell(c, x - 7, y + i * 7 - 1, 6.5, 3.7, m('hand', 204 - i * 3, 0.04 - i * 0.03)); ell(c, x - 11.5, y + i * 7 - 1.5, 1.8, 1.8, m('hand', 210, 0.24)); }   // fingertips and nails
  if (trigger) stroke(c, [x + 5, y - 11, x - 4, y - 12, x - 9, y - 10], m('hand', 208, 0.02), 6);                                     // index finger at the trigger
  stroke(c, [x + 11, y - 6, x + 8, y - 16, x + 3, y - 21], m('hand', 214, 0.06), 7.5); ell(c, x + 2, y - 22, 2.4, 2, m('hand', 218, 0.26));   // thumb and its nail
}
function revolver(f) {   // f: 0 idle, 1 fire, 2 recover, 3 cock
  const hm = f === 3 ? 6 : 0, turn = f === 2 ? 7 : 0;
  return bake(112, 118, (c, m) => {
    forearm(c, m, 58, 94, 84, 124, 10);
    poly(c, [41, 6, 51, 6, 54, 44, 38, 44], m('iron', 140));                                              // barrel
    stroke(c, [44, 8, 42, 42], m('iron', 145, 0.35), 1.5); stroke(c, [50, 10, 52, 42], m('iron', 145, -0.3), 1);
    poly(c, [40, 12, 38, 40, 42, 40, 43, 12], m('iron', 142, -0.12));
    ell(c, 46, 6, 5, 2.6, m('iron', 148, 0.2)); ell(c, 46, 6, 2.6, 1.5, m('void', 152)); poly(c, [44.5, 0, 47.5, 0, 48, 6, 44, 6], m('gold', 154));      // muzzle, brass bead
    ell(c, 46, 52, 17, 13, m('iron', 156));                                                               // cylinder
    for (let i = -2; i <= 2; i++) { const px = 46 + Math.sin(i * 0.55 + turn * 0.03) * 15; stroke(c, [px, 42 + Math.abs(i) * 2, px, 62 - Math.abs(i) * 2], m('iron', 158, -0.38), 2.4); }
    stroke(c, [34, 47, 58, 47], m('iron', 160, 0.3), 1);
    poly(c, [36, 62, 56, 62, 58, 74, 52, 80, 40, 80, 34, 74], m('iron', 164, 0.05)); ell(c, 46, 69, 3, 3, m('gold', 168));                               // frame and its screw
    poly(c, [40, 38, 52, 38, 53, 43, 39, 43], m('iron', 162, 0.12)); c.fillStyle = m('void', 166); c.fillRect(44.5, 37, 3, 4);                             // rear sight notch
    poly(c, [43, 62 + hm, 43, 53 + hm, 40, 49 + hm, 52, 49 + hm, 49, 53 + hm, 49, 62 + hm], m('iron', 172, 0.22));                                          // hammer spur
    poly(c, [39, 78, 54, 78, 60, 106, 42, 108], m('wood', 172, 0.1)); stroke(c, [44, 82, 48, 102], m('wood', 174, 0.3), 1);                                  // grip
    gripHand(c, m, 53, 88, true);
  }, { round: 4, rim: 1 });
}
// Long guns come in from the lower right on a diagonal, muzzles at the top left near the view centre.
function longArm(c, m, brk, twin, bolt) {
  forearm(c, m, 104, 88, 132, 116, 9);
  forearm(c, m, 46, 70, 40, 122, 9);                                                                         // left arm from below
  const bx = 8, by = 8 + brk, hw = twin ? 0 : 1;
  poly(c, [bx - 1, by + 5, bx + 6, by - 1, 84, 56, 74, 68], m('iron', 140));
  if (twin) { poly(c, [bx + 6, by - 1, bx + 13, by - 5, 92, 50, 84, 57], m('iron', 142, 0.12)); stroke(c, [bx + 7, by, 84, 56], m('void', 146), 1.6); }
  stroke(c, [bx + 3 + hw, by + 1, 77, 60], m('iron', 147, 0.4), 1.5); if (twin) stroke(c, [bx + 10, by - 2, 87, 53], m('iron', 147, 0.4), 1);
  ell(c, bx + 2.5, by + 2, 4, 3.4, m('iron', 150, 0.25)); ell(c, bx + 2.5, by + 2, 2.4, 2, m('void', 152));
  if (twin) { ell(c, bx + 10, by - 2.5, 4, 3.4, m('iron', 150, 0.25)); ell(c, bx + 10, by - 2.5, 2.4, 2, m('void', 152)); }
  else poly(c, [bx + 6, by - 5, bx + 9, by - 4, bx + 10, by + 3, bx + 6, by + 1], m('gold', 152));
  const k = brk * 0.4;
  poly(c, [28, 30 + k, 36, 25 + k, 72, 50 + k * 0.5, 66, 64 + k * 0.5, 32, 42 + k], m('wood', 158, 0.08));     // fore-end
  stroke(c, [34, 32 + k, 66, 55 + k * 0.5], m('wood', 160, 0.32), 1); for (const x of [30, 62]) stroke(c, [x + 5, x * 0.7 + 4 + k, x - 1, x * 0.7 + 18 + k], m('gold', 162), 2);      // brass bands
  // left hand cradling it: palm below, four fingers over the near side
  ell(c, 46, 60 + k, 13, 11, m('hand', 170, -0.1));
  for (let i = 0; i < 4; i++) { const x = 35 + i * 7, y = 40 + i * 4.8 + k; stroke(c, [x + 3, y + 14, x, y + 5, x + 3, y], m('hand', 196 + i, 0.05), 5.6); ell(c, x + 3.6, y - 0.5, 1.7, 1.5, m('hand', 204, 0.26)); }
  poly(c, [74, 50, 84, 48, 104, 62, 102, 78, 88, 78, 74, 68], m('iron', 166, 0.08)); stroke(c, [78, 54, 98, 66], m('iron', 168, 0.35), 1.4);              // receiver
  stroke(c, [82, 68, 86, 70, 92, 70], m('gold', 169), 1.2); ell(c, 86, 62, 2, 2, m('gold', 170));
  if (twin) { stroke(c, [88, 54 - k, 93, 48 - k], m('iron', 172, 0.2), 3.4); stroke(c, [94, 58 - k, 99, 52 - k], m('iron', 173, 0.2), 3.4); }              // two hammers
  if (bolt !== undefined) { stroke(c, [92 + bolt, 58 + bolt * 0.6, 106 + bolt, 48 + bolt * 0.6], m('iron', 172, 0.2), 3.4); ell(c, 107 + bolt, 47 + bolt * 0.6, 4, 4, m('iron', 176, 0.3)); }
  poly(c, [96, 64, 106, 66, 128, 90, 128, 114, 112, 108, 94, 78], m('wood', 160, 0.05)); stroke(c, [102, 68, 126, 94], m('wood', 162, 0.3), 1);            // stock
  gripHand(c, m, 100, 84, true);
}
function coachGun(f) { const brk = f === 2 ? 12 : f === 3 ? 4 : 0; return bake(136, 118, (c, m) => longArm(c, m, brk, true), { round: 4, rim: 1 }); }
function rifle(f) { const bolt = f === 2 ? 10 : f === 3 ? 4 : 0; return bake(136, 118, (c, m) => longArm(c, m, 0, false, bolt), { round: 4, rim: 1 }); }
function sabre(f) {   // 0 idle (blade up and in), 1 wind-up (raised right), 2 slash (blade hidden behind the smear), 3 follow-through (low left)
  const P = [[70, 92, 30, 4], [96, 70, 110, 0], [60, 100, 0, 80], [44, 104, 0, 112]][f];
  const [hx, hy, tx, ty] = P;
  return bake(128, 120, (c, m) => {
    forearm(c, m, hx + 8, hy + 12, Math.min(134, hx + 36), 134, 9);
    if (f !== 2) {
      const dx = tx - hx, dy = ty - hy, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, mx = hx + dx * 0.55 + nx * 6, my = hy + dy * 0.55 + ny * 6;
      c.beginPath(); c.moveTo(hx + nx * 3, hy + ny * 3); c.quadraticCurveTo(mx + nx * 3, my + ny * 3, tx, ty); c.quadraticCurveTo(mx - nx * 2, my - ny * 2, hx - nx * 3, hy - ny * 3); c.closePath(); c.fillStyle = m('iron', 150, 0.12); c.fill(); c.lineWidth = 2; c.strokeStyle = m('iron', 150, 0.12); c.stroke();
      c.beginPath(); c.moveTo(hx + nx * 2, hy + ny * 2); c.quadraticCurveTo(mx + nx * 2.4, my + ny * 2.4, tx, ty); c.strokeStyle = m('iron', 155, 0.4); c.lineWidth = 1; c.stroke();
      poly(c, [hx - nx * 10, hy - ny * 10, hx + nx * 10, hy + ny * 10, hx + nx * 9 + dx * 0.06, hy + ny * 9 + dy * 0.06, hx - nx * 9 + dx * 0.06, hy - ny * 9 + dy * 0.06], m('gold', 175));   // cross guard
    }
    stroke(c, [hx + 1, hy + 16, hx - 2, hy - 2], m('wood', 176), 6);                                          // grip
    ell(c, hx + 5, hy + 6, 11, 11, m('hand', 190));                                                         // the hand from behind
    for (let i = 0; i < 4; i++) { ell(c, hx - 4 + i * 0.8, hy - 1 + i * 5, 6.5, 3.2, m('hand', 206 - i * 2, 0.05 - i * 0.03)); }
    stroke(c, [hx + 12, hy + 2, hx + 7, hy - 6, hx + 1, hy - 7], m('hand', 212, 0.08), 6);
    c.beginPath(); c.moveTo(hx - 7, hy - 8); c.quadraticCurveTo(hx - 18, hy + 8, hx - 1, hy + 21); c.strokeStyle = m('gold', 220, 0.1); c.lineWidth = 3; c.stroke();   // knuckle bow
    ell(c, hx, hy + 21, 3.4, 3, m('gold', 222, 0.2));
  }, { round: 4, rim: 1 });
}
function muzzle(v) {   // three variants so repeated shots differ
  return bake(48, 48, (c, m) => {
    const rot = v * 0.5, n = 7 + v;
    for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2, r = i % 2 ? 22 : 15; poly(c, [24, 24, 24 + Math.cos(a - 0.22) * 8, 24 + Math.sin(a - 0.22) * 8, 24 + Math.cos(a) * r, 24 + Math.sin(a) * r, 24 + Math.cos(a + 0.22) * 8, 24 + Math.sin(a + 0.22) * 8], m.e(i % 2 ? '#ff5a10' : '#ffb030')); }
    ell(c, 24, 24, 11, 11, m.e('#ffb030')); ell(c, 24, 24, 7, 7, m.e('#fff8d0'));
  }, { outline: false, rim: 0 });
}
function smear() {   // the sabre's slash: three bands sweeping right to left
  return bake(200, 120, (c, m) => {
    for (const [r, w, col] of [[100, 10, '#c8862a'], [96, 6, '#ffe0a0'], [93, 3, '#ffffff']]) {
      c.beginPath(); c.arc(110, 150, r, Math.PI * 1.08, Math.PI * 1.92); c.strokeStyle = m.e(col); c.lineWidth = w; c.stroke();
    }
  }, { outline: false, rim: 0 });
}

const ANCHOR = { revolver: [46, 3], shotgun: [13, 7], rifle: [10, 9] };   // muzzle position in each frame image

/** Bake the first-person weapons (about 20 small images). */
export function buildFirstPerson() {
  const cv = f => toCanvas(f);
  return {
    revolver: { frames: [0, 1, 2, 3].map(f => cv(revolver(f))), x: 120 - 46 + 14, anchor: ANCHOR.revolver },
    shotgun: { frames: [0, 1, 2, 3].map(f => cv(coachGun(f))), x: 120 - 13 + 18, anchor: ANCHOR.shotgun },
    rifle: { frames: [0, 1, 2, 3].map(f => cv(rifle(f))), x: 120 - 10 + 18, anchor: ANCHOR.rifle },
    sabre: { frames: [0, 1, 2, 3].map(f => cv(sabre(f))), x: 112, anchor: [0, 0] },
    flash: [0, 1, 2].map(v => cv(muzzle(v))), smear: cv(smear()), cache: new Map(),
  };
}

function tinted(FPW, img, key, light) {
  const lum = (light[0] + light[1] + light[2]) / 3;   // half way to grey, so a warm torch does not turn iron into wood
  const q = light.map(v => Math.round(Math.max(0.45, Math.min(1.6, (v + lum) * 0.5 * 0.8)) * 16)), k = key + '|' + q.join(',');
  let c = FPW.cache.get(k);
  if (!c) {
    if (FPW.cache.size > 160) FPW.cache.clear();
    c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${q.map(v => Math.min(255, v * 15)).join(',')})`; x.fillRect(0, 0, c.width, c.height);
    const hot = Math.max(...q) - 20;                       // brighter than white light (a muzzle flash): add a warm glow
    if (hot > 0) { x.globalCompositeOperation = 'lighter'; x.fillStyle = `rgba(255,170,80,${Math.min(0.35, hot / 16)})`; x.fillRect(0, 0, c.width, c.height); }
    x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0);
    FPW.cache.set(k, c);
  }
  return c;
}

/**
 * Draw the held weapon. st: { fire 0..1 (1 the instant of a shot, decaying), swing 0..1 (sabre, decaying),
 * bob px, sway px, light [r,g,b] at the camera }.
 */
export function drawWeapon(ctx, FPW, key, st, VW, VH, now) {
  const W = FPW[key]; if (!W) return;
  const fire = st.fire || 0, light = st.light || [1, 1, 1];
  let f = 0, kx = 0, ky = 0;
  if (key === 'sabre') {
    const s = st.swing || 0;
    if (s > 0) { f = s > 0.8 ? 1 : s > 0.45 ? 2 : s > 0.15 ? 3 : 0; }
    if (f === 2) { ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(FPW.smear, VW / 2 - 100 + (s - 0.6) * 160, VH - 130); ctx.restore(); }
  } else if (fire > 0) {
    f = fire > 0.82 ? 1 : fire > 0.5 ? 2 : fire > 0.2 ? 3 : 0;
    const k = fire > 0.82 ? 1 : fire;                     // kick 12 px down and 4 right, easing back
    ky = k * 12; kx = k * 4;
  }
  const img = W.frames[f], x = Math.round(W.x + kx + (st.sway || 0)), y = Math.round(VH - img.height + 6 + ky + (st.bob || 0));
  ctx.drawImage(tinted(FPW, img, key + f, light), x, y);
  if (key !== 'sabre' && fire > 0.6) {
    const fl = FPW.flash[(now / 50 | 0) % 3], s = fire > 0.82 ? 48 : 32, ax = x + W.anchor[0], ay = y + W.anchor[1];
    ctx.drawImage(fl, Math.round(ax - s / 2), Math.round(ay - s / 2), s, s);
  }
}
