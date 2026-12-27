// The hunter's weapons in first person (graphics.md §6, art-direction.md §6): baked through bake.js (iron, wood,
// leather glove, coat sleeve), several frames each, lit by the light at the camera through a cached tint, with
// muzzle-flash variants and the sabre's smear arc.
//
//   const FPW = buildFirstPerson();
//   drawWeapon(ctx, FPW, key, { fire: 0..1 (1 = just fired), swing: 0..1, bob, sway, light: [r,g,b] }, VW, VH, now)

import { bake } from './bake.js';
import { toCanvas, ell, poly, stroke } from './paint.js';

const glove = (c, m, pts, z = 200) => poly(c, pts, m('leather', z));
const sleeve = (c, m, pts, z = 120) => poly(c, pts, m('cloth', z, 0.05));

// Seen from behind the hand, barrels running up into the view toward its centre (the 90s arcade framing).
function fist(c, m, x, y, w, z = 200) {   // the back of a gloved hand closed round a grip; x/y = top-left
  const h = w * 0.62;
  poly(c, [x + w * 0.55, y + h * 0.7, x + w + 8, y + h + 6, x + w + 2, y + h + 22, x + w * 0.2, y + h + 22, x + w * 0.3, y + h * 0.8], m('cloth', z - 30, 0.05));   // cuff into the sleeve
  ell(c, x + w * 0.5, y + h * 0.55, w * 0.5, h * 0.55, m('leather', z, -0.05));                         // back of the hand
  for (let i = 0; i < 4; i++) ell(c, x + w * (0.16 + i * 0.22), y + h * 0.2, w * 0.12, h * 0.17, m('leather', z + 3, 0.06));   // knuckles
  for (let i = 0; i < 3; i++) stroke(c, [x + w * 0.1, y + h * (0.48 + i * 0.16), x + w * 0.62, y + h * (0.44 + i * 0.16)], m('leather', z + 1, -0.32), 1);   // curled fingers
  stroke(c, [x + w * 0.66, y + h * 0.3, x + w * 0.8, y + h * 0.85], m('leather', z + 2, -0.3), 1);
}
function revolver(f) {   // f: 0 idle, 1 fire, 2 recover, 3 cock
  const hm = f === 3 ? -5 : 0;
  return bake(96, 100, (c, m) => {
    poly(c, [52, 80, 96, 64, 96, 100, 44, 100], m('cloth', 110, 0.05));                                   // coat sleeve
    poly(c, [44, 4, 52, 4, 56, 40, 40, 40], m('iron', 140));                                              // barrel, toward the centre
    stroke(c, [46, 6, 44, 38], m('iron', 145, 0.3), 1);
    poly(c, [45, 0, 51, 0, 51, 4, 45, 4], m('iron', 150, 0.15));                                          // front sight
    ell(c, 48, 3, 2, 1.2, m('void', 152));
    poly(c, [38, 36, 58, 36, 60, 46, 36, 46], m('iron', 150, 0.05));                                      // top strap
    ell(c, 48, 52, 21, 11, m('iron', 155));                                                               // cylinder bulging both sides
    for (let i = -3; i <= 3; i++) stroke(c, [48 + i * 5.5, 44 + Math.abs(i), 48 + i * 5.5, 60 - Math.abs(i)], m('iron', 156, -0.3), 1);
    poly(c, [44, 40 + hm, 52, 40 + hm, 54, 30 + hm, 50, 26 + hm, 46, 28 + hm], m('iron', 170, -0.05));       // hammer spur
    poly(c, [34, 56, 62, 56, 60, 68, 36, 68], m('iron', 160, -0.1));                                      // frame
    ell(c, 48, 66, 6, 4, m('gold', 165));                                                                 // brass trigger guard
    poly(c, [38, 66, 58, 66, 60, 78, 36, 78], m('wood', 170));                                            // the grip between the fingers
    fist(c, m, 24, 70, 48, 200);
    poly(c, [56, 58, 66, 54, 70, 62, 60, 68], m('leather', 215, 0.1));                                    // thumb on the frame
  }, { round: 4, rim: 1 });
}
// Long guns come in from the lower right on a diagonal, muzzles at the top left near the view centre.
function longArm(c, m, brk, twin, bolt) {
  poly(c, [128, 64, 128, 112, 78, 112, 96, 82], m('cloth', 108, 0.05));                                      // right sleeve
  poly(c, [22, 112, 34, 84, 58, 80, 56, 112], m('cloth', 106, 0.05));                                        // left sleeve from below
  const bx = 8, by = 8 + brk;                                                                                // muzzle end
  poly(c, [bx, by + 4, bx + 6, by - 1, 82, 58, 74, 68], m('iron', 140));
  if (twin) { poly(c, [bx + 6, by - 1, bx + 13, by - 3, 88, 52, 82, 58], m('iron', 142, 0.1)); stroke(c, [bx + 7, by - 1, 84, 56], m('iron', 146, -0.4), 1); }
  stroke(c, [bx + 3, by + 1, 76, 60], m('iron', 145, 0.35), 1);
  ell(c, bx + 3, by + 2, 3, 2.5, m('void', 150)); if (twin) ell(c, bx + 10, by - 1, 3, 2.5, m('void', 150));
  poly(c, [26, 26 + brk * 0.6, 62, 46 + brk * 0.3, 56, 60, 22, 40 + brk * 0.6], m('wood', 160));             // fore-end
  for (let i = 0; i < 3; i++) stroke(c, [30 + i * 9, 32 + i * 5, 26 + i * 9, 42 + i * 5], m('wood', 162, -0.25), 1);
  fist(c, m, 22, 40, 34, 190);                                                                               // left hand under the fore-end
  poly(c, [72, 52, 96, 62, 96, 78, 74, 72], m('iron', 165, 0.05));                                           // action / receiver
  ell(c, 84, 66, 3, 3, m('gold', 170));
  if (bolt !== undefined) { stroke(c, [90 + bolt, 60 - bolt * 0.3, 104 + bolt, 54 - bolt * 0.3], m('iron', 172, 0.1), 3); ell(c, 105 + bolt, 54 - bolt * 0.3, 3.5, 3.5, m('gold', 174)); }
  poly(c, [88, 72, 108, 66, 128, 88, 128, 112, 104, 112], m('wood', 150));                                   // stock
  for (let i = 0; i < 3; i++) stroke(c, [100 + i * 8, 74, 116 + i * 5, 108], m('wood', 152, -0.22), 1);
  fist(c, m, 86, 70, 34, 205);                                                                               // right hand at the wrist
}
function coachGun(f) { const brk = f === 2 ? 12 : f === 3 ? 4 : 0; return bake(128, 112, (c, m) => longArm(c, m, brk, true), { round: 4, rim: 1 }); }
function rifle(f) { const bolt = f === 2 ? 10 : f === 3 ? 4 : 0; return bake(128, 112, (c, m) => longArm(c, m, 0, false, bolt), { round: 4, rim: 1 }); }
function sabre(f) {   // 0 idle (blade up and in), 1 wind-up (raised right), 2 slash (blade hidden behind the smear), 3 follow-through (low left)
  const P = [[70, 92, 30, 4], [96, 70, 110, 0], [60, 100, 0, 80], [44, 104, 0, 112]][f];
  const [hx, hy, tx, ty] = P;
  return bake(128, 120, (c, m) => {
    poly(c, [hx + 6, hy + 8, 128, hy - 10, 128, 120, hx - 4, 120], m('cloth', 110, 0.05));
    if (f !== 2) {
      const dx = tx - hx, dy = ty - hy, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, mx = hx + dx * 0.55 + nx * 6, my = hy + dy * 0.55 + ny * 6;
      c.beginPath(); c.moveTo(hx + nx * 3, hy + ny * 3); c.quadraticCurveTo(mx + nx * 3, my + ny * 3, tx, ty); c.quadraticCurveTo(mx - nx * 2, my - ny * 2, hx - nx * 3, hy - ny * 3); c.closePath(); c.fillStyle = m('iron', 150, 0.12); c.fill(); c.lineWidth = 2; c.strokeStyle = m('iron', 150, 0.12); c.stroke();
      c.beginPath(); c.moveTo(hx + nx * 2, hy + ny * 2); c.quadraticCurveTo(mx + nx * 2.4, my + ny * 2.4, tx, ty); c.strokeStyle = m('iron', 155, 0.4); c.lineWidth = 1; c.stroke();
      poly(c, [hx - nx * 10, hy - ny * 10, hx + nx * 10, hy + ny * 10, hx + nx * 9 + dx * 0.06, hy + ny * 9 + dy * 0.06, hx - nx * 9 + dx * 0.06, hy - ny * 9 + dy * 0.06], m('gold', 175));   // cross guard
    }
    ell(c, hx + 6, hy + 4, 15, 9, m('gold', 180), 0.5);                                                    // brass knuckle bow
    ell(c, hx + 6, hy + 4, 10, 5, m('void', 182), 0.5);
    poly(c, [hx - 8, hy - 2, hx + 10, hy - 6, hx + 16, hy + 10, hx + 4, hy + 18, hx - 10, hy + 12], m('leather', 200));
    for (let i = 0; i < 3; i++) stroke(c, [hx - 6, hy + 2 + i * 4, hx + 10, hy + i * 4], m('leather', 205, -0.3), 1);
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

const ANCHOR = { revolver: [48, 2], shotgun: [13, 7], rifle: [10, 9] };   // muzzle position in each frame image

/** Bake the first-person weapons (about 20 small images). */
export function buildFirstPerson() {
  const cv = f => toCanvas(f);
  return {
    revolver: { frames: [0, 1, 2, 3].map(f => cv(revolver(f))), x: 120 - 48 + 22, anchor: ANCHOR.revolver },
    shotgun: { frames: [0, 1, 2, 3].map(f => cv(coachGun(f))), x: 120 - 13 + 6, anchor: ANCHOR.shotgun },
    rifle: { frames: [0, 1, 2, 3].map(f => cv(rifle(f))), x: 120 - 10 + 6, anchor: ANCHOR.rifle },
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
