// A human hand for the 3D view models (model.js): a skeleton with real proportions whose joints can only do what joints
// do. Every finger has three hinges that bend one way, toward the palm, within human limits; a pose is a set of angles,
// so a hand with a finger bent backwards, a missing finger or a sixth one cannot be drawn.
//
// The hand's own axes: f from the wrist toward the knuckles, n out of the palm (the way fingers close), s toward the
// thumb. For a right hand s = n x f, for a left hand s = f x n. Lengths in centimetres.

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const spin = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
const rad = d => d * Math.PI / 180, lim = (v, a, b) => Math.max(a, Math.min(b, v));

/** index, middle, ring, little: knuckle position (along f, along s, along n), phalanx lengths, thickness at the joints */
export const FINGERS = [
  { name: 'index',  at: [9.2, 2.9, 0.05],  len: [4.5, 2.6, 2.1], r: [1.08, 0.95, 0.86, 0.72] },
  { name: 'middle', at: [9.5, 0.95, -0.2], len: [4.9, 3.0, 2.2], r: [1.12, 0.98, 0.88, 0.74] },
  { name: 'ring',   at: [9.0, -1.0, -0.1], len: [4.6, 2.8, 2.2], r: [1.05, 0.92, 0.83, 0.70] },
  { name: 'little', at: [8.1, -2.8, 0.2],  len: [3.6, 2.1, 1.9], r: [0.94, 0.81, 0.73, 0.62] },
];
/** Joint limits in degrees: knuckle, middle joint, end joint. */
export const LIMITS = [[-10, 90], [0, 110], [0, 80]], THUMB_LIMITS = [[0, 60], [0, 80]];

/**
 * Joint positions for a pose. pose: { wrist: [x,y,z], f, n, left?, fingers: 4 x [knuckle, middle, end] degrees,
 * spread?: 4 x degrees (sideways at the knuckle, -12..12), thumb: { dir: [f, s, n], hinge: [f, s, n], bend: [middle, end] } }
 */
export function skeleton(pose) {
  const f = norm(pose.f), n = norm(add(pose.n, f, -dot(pose.n, f))), s = pose.left ? cross(f, n) : cross(n, f);
  const to = ([a, b, c]) => add(add([f[0] * a, f[1] * a, f[2] * a], s, b), n, c), at = p => add(pose.wrist, to(p));
  const fingers = FINGERS.map((F, i) => {
    const pts = [at(F.at)], sp = rad(lim((pose.spread && pose.spread[i]) || 0, -12, 12)); let a = 0;
    const fwd = spin(f, n, (pose.left ? 1 : -1) * -sp);
    F.len.forEach((l, j) => { a += rad(lim(pose.fingers[i][j], ...LIMITS[j])); pts.push(add(pts[j], add(fwd.map(v => v * Math.cos(a)), n, Math.sin(a)), l)); });
    const end = add(n.map(v => v * Math.cos(a)), fwd, -Math.sin(a));      // the pad's side of the last phalanx; the nail is opposite
    return { ...F, pts, nail: end.map(v => -v), dir: norm(add(pts[3], pts[2], -1)) };
  });
  const T = pose.thumb, d0 = norm(to(T.dir)), h = norm(to(T.hinge)), t0 = at([1.6, 2, 0.9]), t1 = add(t0, d0, 4.4);
  const d1 = spin(d0, h, rad(lim(T.bend[0], ...THUMB_LIMITS[0]))), t2 = add(t1, d1, 3.3), d2 = spin(d1, h, rad(lim(T.bend[1], ...THUMB_LIMITS[1]))), t3 = add(t2, d2, 2.5);
  return { f, n, s, at, fingers, thumb: { pts: [t0, t1, t2, t3], dir: d2, nail: norm(cross(h, d2)).map(v => -v) } };
}

/** Draw the posed hand. g: a base number for part groups, so that ink falls between the fingers but not inside the palm. */
export function drawHand(m, pose, g = 900) {
  const K = skeleton(pose), P = { group: g }, w = [[0.2, 1.5], [0, 0.55], [0, -0.55], [0.2, -1.5]];
  K.fingers.forEach((F, i) => m.sweep([[...K.at([w[i][0], w[i][1], 0]), 1.45], [...K.at([F.at[0] * 0.55, F.at[1] * 0.85, F.at[2] - 0.1]), 1.3], [...F.pts[0], F.r[0] + 0.1]], 'hand', P));   // metacarpals
  m.sweep([[...K.at([1.2, -1.9, 0.6]), 1.5], [...K.at([5.2, -2.4, 0.7]), 1.35]], 'hand', P);                                            // the outer edge of the palm
  const t = K.thumb.pts;
  m.sweep([[...t[0], 1.6], [...add(t[0], add(t[1], t[0], -1), 0.55), 1.55], [...t[1], 1.18]], 'hand', P);                               // the ball of the thumb
  m.sweep([[...t[1], 1], [...K.at([7.2, 2.7, 0.3]), 0.95]], 'hand', P);                                                                // the web to the index finger
  K.fingers.forEach((F, i) => {
    const o = { group: g + 1 + i, tone: -0.015 * i };
    for (let j = 0; j < 3; j++) {                                      // a little thicker at each joint, thinner between
      const a = F.pts[j], b = F.pts[j + 1], mid = add(a, add(b, a, -1), 0.5);
      m.sweep([[...a, F.r[j]], [...mid, (F.r[j] + F.r[j + 1]) / 2 * 0.95], [...b, F.r[j + 1]]], 'hand', o);
    }
    nail(m, F.pts[3], F.dir, F.nail, F.r[3], o.group);
  });
  const o = { group: g + 6, tone: 0.03 };
  m.sweep([[...t[1], 1.18], [...add(t[1], add(t[2], t[1], -1), 0.5), 1.02], [...t[2], 1.06]], 'hand', o); m.sweep([[...t[2], 1.06], [...t[3], 0.86]], 'hand', o);
  nail(m, t[3], K.thumb.dir, K.thumb.nail, 0.86, g + 6, 1.25);
  return K;
}
function nail(m, tip, dir, up, r, group, k = 1) {
  const c = add(add(tip, up, r * 0.62), dir, r * 0.15);
  m.sweep([[...add(c, dir, -0.35 * k), 0.42 * k], [...add(c, dir, 0.25 * k), 0.38 * k]], 'nail', { line: 0, group });
}
