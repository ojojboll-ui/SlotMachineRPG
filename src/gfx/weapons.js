// The hunter's weapons in first person: hands, arms and arms-and-steel modelled in 3D (model.js) and pre-rendered to pixel
// art, several poses each, lit by the light at the camera through a cached tint, with muzzle-flash variants and the
// sabre's smear arc.
//
//   const FPW = buildFirstPerson();
//   drawWeapon(ctx, FPW, key, { fire: 0..1 (1 = just fired), swing: 0..1, bob, sway, light: [r,g,b] }, VW, VH, now)

import { bake } from './bake.js';
import { createModel } from './model.js';
import { toCanvas, ell, poly } from './paint.js';

const W = 190, H = 160;      // the picture covers the lower right of the 240-px view
/** Rotate about the x axis (pitch up > 0) round a pivot. */
const pitch = (a, py, pz) => { const c = Math.cos(a), s = Math.sin(a); return ([x, y, z]) => [x, py + (y - py) * c + (z - pz) * s, pz + (z - pz) * c - (y - py) * s]; };
const roll = (a, px, py) => { const c = Math.cos(a), s = Math.sin(a); return ([x, y, z]) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c, z]; };
const move = (dx, dy, dz) => ([x, y, z]) => [x + dx, y + dy, z + dz];

/** An arm from the wrist back toward the hunter: skin, shirt cuff, coat with a turned hem and a brass button. */
function arm(m, wrist, elbow, r) {
  const at = (t, k) => [wrist[0] + (elbow[0] - wrist[0]) * t, wrist[1] + (elbow[1] - wrist[1]) * t, wrist[2] + (elbow[2] - wrist[2]) * t, k];
  m.sweep([at(-0.06, r * 0.98), at(0.12, r)], 'hand', { group: 900 });
  m.sweep([at(0.1, r * 1.16), at(0.17, r * 1.2)], 'porcelain', { tone: 0.05 });
  m.sweep([at(0.2, r * 1.42), at(0.24, r * 1.46)], 'coat', { tone: 0 });
  m.sweep([at(0.26, r * 1.36), at(1, r * 1.9)], 'coat', { tone: -0.2 });
}
/**
 * A right hand round an upright grip whose axis runs through (0, 0, -1.2). Bones first: metacarpals from the wrist to
 * the knuckles, three phalanges a finger, the thumb from its own root. trigger: the index finger lies on the trigger.
 */
function rightHand(m, trigger) {
  const palm = { group: 900 };
  const K = [[2.75, 2.3, 0.1], [3.05, 0.5, 0], [2.95, -1.35, -0.5], [2.5, -3.05, -1.3]], Rk = [1.12, 1.16, 1.1, 0.98];
  const base = [[1.5, 0.3, -7.6], [2, -0.5, -7.8], [2, -1.5, -8], [1.6, -2.5, -8]];
  K.forEach((k, i) => m.sweep([[...base[i], 1.5], [...k, Rk[i]]], 'hand', palm));                       // back of the hand
  m.sweep([[0.4, -2.2, -7.2, 1.7], [0.9, -3, -3.4, 1.5]], 'hand', palm);                                  // heel of the palm
  m.sweep([[0.5, -0.4, -7, 1.75], [-0.7, 1.4, -4.8, 1.55], [-1.3, 2.7, -3.4, 1.2]], 'hand', palm);        // ball of the thumb
  m.sweep([[-1.1, 2.8, -3.4, 1], [0.8, 3.1, -2.6, 0.95], [2.5, 2.6, -0.6, 1]], 'hand', palm);             // the web
  const F = [
    trigger ? [[2.4, 2.9, 3.2, 0.92], [1.6, 2.4, 4.6, 0.84], [0.2, 1.7, 4, 0.76]] : [[1.7, 2.4, 2.3, 0.92], [-1, 2.3, 2, 0.86], [-2.2, 2.2, 0.3, 0.78]],
    [[1.7, 0.5, 2.3, 0.98], [-1, 0.35, 2, 0.9], [-2.3, 0.3, 0.2, 0.8]],
    [[1.6, -1.35, 1.8, 0.94], [-1, -1.55, 1.5, 0.86], [-2.3, -1.5, -0.3, 0.77]],
    [[1.4, -3, 1, 0.84], [-0.9, -3.25, 0.7, 0.76], [-2.05, -3.15, -0.9, 0.68]],
  ];
  F.forEach((f, i) => { m.sweep([[...K[i], Rk[i]], ...f], 'hand', { group: 901 + i, tone: -0.02 * i }); const t = f[2]; m.sweep([[t[0] - 0.5, t[1] + 0.12, t[2] - 0.15, 0.42], [t[0] - 0.42, t[1] + 0.12, t[2] - 0.55, 0.4]], 'nail', { line: 0, group: 901 + i }); });
  m.sweep([[-1.3, 2.7, -3.4, 1.2], [-1.95, 3.8, -0.9, 0.98], [-1.75, 4.05, 1.7, 0.84]], 'hand', { group: 906, tone: 0.04 });     // thumb
  m.sweep([[-1.8, 4.65, 1.5, 0.45], [-1.76, 4.6, 2, 0.4]], 'nail', { line: 0, group: 906 });
}
const cam = (eye, at, focal, cx, cy) => ({ eye, at, focal, cx, cy });

function revolver(f) {   // 0 idle, 1 fire, 2 recover, 3 cock
  const m = createModel(W, H, cam([-7.5, 15, -33], [0.5, 2.5, 4], 235, 76, 74));
  const kick = [0.1, 0.36, 0.22, 0.13][f], cock = f === 3 ? 1.1 : 0;
  m.moved(pitch(kick, -2, -9), () => {
    m.cyl([0, 6.2, 5.4], [0, 6.2, 19.5], 1, 0.92, 'iron'); m.cyl([0, 6.2, 19.5], [0, 6.2, 19.6], 0.55, 0.55, 'void');
    m.cyl([0, 4.75, 5.4], [0, 4.75, 15], 0.52, 0.52, 'iron', { tone: -0.08 });
    m.box([0, 7.25, 12], [0.36, 0.25, 7.2], 'iron', { tone: 0.12 }); m.box([0, 8, 18.6], [0.2, 0.6, 0.7], 'gold');
    m.cyl([0, 5.1, 0.9], [0, 5.1, 5.4], 2.25, 2.2, 'iron', { flutes: 6 });
    m.box([0, 7.45, 2.6], [0.75, 0.32, 3.7], 'iron', { tone: 0.06 }); m.box([-0.42, 7.95, -0.6], [0.22, 0.25, 0.4], 'iron'); m.box([0.42, 7.95, -0.6], [0.22, 0.25, 0.4], 'iron');
    m.box([0, 5, -0.7], [0.95, 2.5, 1.4], 'iron', { tone: -0.04 }); m.box([0, 2.7, 3], [0.65, 0.5, 3.4], 'iron', { tone: -0.06 });
    m.sweep([[0, 6.2, -1.9, 0.45], [0, 8 - cock * 0.7, -2.8 - cock, 0.42], [0, 8.4 - cock, -3.7 - cock, 0.5]], 'iron', { tone: 0.12 });       // hammer
    m.sweep([[0, 2.4, 5, 0.26], [0, 0.6, 4.9, 0.26], [0, 0.2, 3.2, 0.26], [0, 0.9, 1.4, 0.26]], 'gold', { smooth: 1 });
    m.sweep([[0, 3, -0.8, 1.45], [0, 0, -1.2, 1.6], [0, -4, -2.4, 1.95], [0, -5.2, -2.9, 1.8]], 'wood', { smooth: 1 });
    rightHand(m, true);
    arm(m, [1.6, -1.2, -8.8], [8.5, -13, -30], 2.35);
  });
  return { img: m.render(), at: m.project(pitch(kick, -2, -9)([0, 6.2, 20])) };
}
/** Both long guns: muzzles far off near the middle of the view, the stock running back past the right shoulder. */
function longGun(f, twin) {
  const m = createModel(W, H, cam([-11, 15.5, -27], [-1.5, 1, 16], 178, 82, 78));
  const kick = [0, 0.12, 0.05, 0.02][f], bolt = !twin && f >= 2 ? (f === 2 ? 4.5 : 1.5) : 0, back = [0, -2.5, -1, 0][f];
  m.moved(move(0, 0, back), () => m.moved(pitch(kick, 0, -14), () => {
    if (twin) {
      for (const x of [-1.02, 1.02]) { m.cyl([x, 6, 1], [x, 6, 46], 1.12, 1.02, 'iron'); m.cyl([x, 6, 46], [x, 6, 46.1], 0.7, 0.7, 'void'); }
      m.box([0, 7, 24], [0.3, 0.25, 22], 'iron', { tone: 0.15 }); m.sweep([[0, 7.6, 45, 0.4], [0, 7.6, 45.2, 0.4]], 'gold');
      for (const x of [-1.5, 1.5]) m.sweep([[x, 6.4, -2, 0.45], [x, 8, -2.9, 0.42], [x, 8.3, -3.9, 0.5]], 'iron', { tone: 0.12 });                        // hammers
      m.box([0, 5, -0.8], [2, 1.7, 3], 'iron', { tone: -0.02 }); m.sweep([[0.2, 7, -3.4, 0.4], [0.6, 7.1, -4.4, 0.45]], 'gold');
    } else {
      m.cyl([0, 6.2, 2], [0, 6.2, 50], 1, 0.78, 'iron'); m.cyl([0, 6.2, 50], [0, 6.2, 50.1], 0.45, 0.45, 'void');
      m.box([0, 7.5, 48], [0.2, 0.6, 0.8], 'gold'); m.box([0, 7.5, 12], [0.8, 0.4, 0.5], 'iron', { tone: 0.1 });
      m.cyl([0, 6.2, -6], [0, 6.2, 2], 1.25, 1.25, 'iron', { tone: 0.05 }); m.box([0, 4.6, -1.6], [1.1, 1, 4.4], 'iron', { tone: -0.08 });
      m.sweep([[1, 6.4, -4.6 - bolt, 0.45], [3.3, 5.6, -4.8 - bolt, 0.45], [4.2, 4.9, -4.8 - bolt, 0.85]], 'iron', { tone: 0.15 });                          // bolt handle
      m.sweep([[0, 6.4, -6 - bolt, 0.95], [0, 6.4, -6.6 - bolt, 0.9]], 'iron', { tone: 0.12 });
    }
    m.sweep([[0, 4.5, 4, 1.7], [0, 4.4, 16, 1.75], [0, 4.7, 29, 1.45], [0, 5.1, 32, 1]], 'wood', { smooth: 1 });                                            // fore-end
    m.sweep([[0, 5.3, 31, 1.55], [0, 5.3, 31.6, 1.55]], 'gold');
    m.sweep([[0, 1.6, 3, 0.28], [0, -0.2, 2.6, 0.28], [0, -0.5, 0.6, 0.28], [0, 0.8, -1.4, 0.28]], 'gold', { smooth: 1 });
    m.sweep([[0, 4.2, -3, 1.65], [0, 2.4, -7.5, 1.5], [0, 0.4, -12, 1.8], [0, -1.6, -19, 2.7], [0, -3, -26, 3.2]], 'wood', { smooth: 1 });                   // wrist and stock
    m.moved(p => { const q = pitch(0.42, 0, 0)(p); return [q[0], q[1] + 1.9, q[2] - 5.6]; }, () => rightHand(m, true));
    arm(m, [1.8, -3.4, -13.2], [13, -20, -28], 2.35);
    leftHand(m);
    arm(m, [-4.6, -3.6, 11.5], [-13, -24, -8], 2.35);
  }));
  return { img: m.render(), at: m.project(pitch(kick, 0, -14)([0, 6.1, 46])) };
}
/** The left hand cradles the fore-end from below: palm up, fingers curling over the far side, thumb along the near one. */
function leftHand(m) {
  const palm = { group: 910 }, zs = [23.6, 21.6, 19.6, 17.8], r = [1.05, 1.1, 1.05, 0.92];
  zs.forEach((z, i) => m.sweep([[-3.9, -2.6, 13.4 + i * -0.3, 1.55], [-1.2, 1.5, z - 0.6, 1.35]], 'hand', palm));
  m.sweep([[-4, -1.6, 13.6, 1.7], [-3.2, 1.4, 17, 1.5], [-3, 2.8, 19.4, 1.15]], 'hand', palm);
  zs.forEach((z, i) => {
    m.sweep([[-1.2, 1.5, z - 0.6, r[i]], [1.7, 1.9, z, r[i] * 0.92], [2.7, 4.2, z + 0.2, r[i] * 0.86], [1.9, 6.1, z + 0.3, r[i] * 0.76]], 'hand', { group: 911 + i });
    m.sweep([[1.85, 6.6, z + 0.3, 0.42], [1.5, 6.75, z + 0.3, 0.38]], 'nail', { line: 0, group: 911 + i });
  });
  m.sweep([[-3, 2.8, 19.4, 1.15], [-2.7, 4.6, 22, 0.98], [-2.2, 5.5, 24.8, 0.82]], 'hand', { group: 916, tone: 0.04 });
  m.sweep([[-2.25, 6.05, 24.6, 0.45], [-2.15, 6.1, 25.1, 0.4]], 'nail', { line: 0, group: 916 });
}
function sabre(f) {   // 0 idle, 1 raised, 2 mid-slash (the blade is the smear), 3 followed through
  const m = createModel(W, H, cam([-7.5, 13, -33], [0, 6, 4], 200, 88, 88));
  const pose = [p => p, p => move(4, 5, -2)(roll(-0.75, 0, -6)(p)), p => move(-7, -1, 2)(roll(0.7, 0, -6)(p)), p => move(-7, 3, 4)(roll(0.95, 0, -6)(p))][f];
  m.moved(pose, () => {
    m.sweep([[0, 5, -0.6, 1.25], [0, 0, -1.2, 1.35], [0, -4.6, -2, 1.3]], 'wood', { smooth: 1 }); m.sweep([[0, -5.4, -2.2, 1.5], [0, -6, -2.3, 1.2]], 'gold');
    m.sweep([[0, 5.6, 4.4, 0.42], [0, 5.4, -0.4, 0.62], [0, 5.6, -4, 0.55]], 'gold', { tone: 0.05 });                                                       // cross guard
    m.sweep([[0, 5.5, 4.2, 0.45], [-0.6, 2, 5.4, 0.42], [-0.6, -2.5, 4.2, 0.42], [0, -5.4, -1.2, 0.5]], 'gold', { smooth: 1 });                             // knuckle bow
    if (f !== 2) { const B = []; for (let i = 0; i <= 14; i++) { const t = i / 14; B.push([-1.2 * t - 7 * t * t, 5.8 + 37 * t, 0.4 + 16 * t - 6 * t * t, i === 14 ? 0.05 : 1.15 - t * 0.35]); } m.blade(B, norm3([0.8, 0.15, -0.55]), 'iron', { tone: 0.02 }); }
    rightHand(m, false);
    arm(m, [1.6, -1.2, -8.8], [9, -14, -30], 2.35);
  });
  return { img: m.render(), at: [0, 0] };
}
const norm3 = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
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

const MAKE = { revolver, shotgun: f => longGun(f, true), rifle: f => longGun(f, false), sabre };

/** The first-person weapons. Poses are rendered on first use, and the rest in the background a little after start-up. */
export function buildFirstPerson() {
  const cv = f => toCanvas(f), FPW = { flash: [0, 1, 2].map(v => cv(muzzle(v))), smear: cv(smear()), cache: new Map() };
  const jobs = [];
  for (const k of Object.keys(MAKE)) {
    const done = [];
    FPW[k] = { x: 240 - W + (k === 'sabre' ? 12 : 28), frame: f => { if (!done[f]) { const r = MAKE[k](f); done[f] = { img: cv(r.img), at: r.at }; } return done[f]; } };
    for (let f = 0; f < 4; f++) jobs.push(() => FPW[k].frame(f));
  }
  const step = () => { if (jobs.length) { jobs.shift()(); setTimeout(step, 40); } };
  if (typeof setTimeout === 'function') setTimeout(step, 600);
  return FPW;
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
  const Wp = FPW[key]; if (!Wp) return;
  const fire = st.fire || 0, light = st.light || [1, 1, 1];
  let f = 0, kx = 0, ky = 0;
  if (key === 'sabre') {
    const s = st.swing || 0;
    if (s > 0) { f = s > 0.8 ? 1 : s > 0.45 ? 2 : s > 0.15 ? 3 : 0; }
    if (f === 2) { ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(FPW.smear, VW / 2 - 100 + (s - 0.6) * 160, VH - 130); ctx.restore(); }
  } else if (fire > 0) {
    f = fire > 0.82 ? 1 : fire > 0.5 ? 2 : fire > 0.2 ? 3 : 0;
    const k = fire > 0.82 ? 1 : fire;                     // the pose itself recoils; a little push on top
    ky = k * 5; kx = k * 3;
  }
  const { img, at } = Wp.frame(f), x = Math.round(Wp.x + kx + (st.sway || 0)), y = Math.round(VH - img.height + 4 + ky + (st.bob || 0));
  ctx.drawImage(tinted(FPW, img, key + f, light), x, y);
  if (key !== 'sabre' && fire > 0.6) {
    const fl = FPW.flash[(now / 50 | 0) % 3], s = fire > 0.82 ? 48 : 32, ax = x + at[0], ay = y + at[1];
    ctx.drawImage(fl, Math.round(ax - s / 2), Math.round(ay - s / 2), s, s);
  }
}
