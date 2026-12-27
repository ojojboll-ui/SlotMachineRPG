// Reel symbols, 32 x 32 (art inside 32 x 28), baked through bake.js with one key light, ramps and a 1-px
// selective outline. High symbols carry emissive parts so they glow against the matte low ones.
// symbolWins(img) makes 4 extra win frames with a diagonal glint sweeping across the art.

import { bake } from './bake.js';
import { image, ell, poly, stroke, curve } from './paint.js';

const S = 32, B = (draw, o) => bake(S, S, draw, { round: 3, rim: 0, ...o });
const sabre = () => B((c, m) => {
  c.beginPath(); c.moveTo(8, 25); c.quadraticCurveTo(13, 9, 28, 3); c.quadraticCurveTo(16, 12, 11, 27); c.closePath(); c.fillStyle = m('iron', 150, 0.15); c.fill();
  stroke(c, [10, 24, 15, 12, 26, 4], m('iron', 152, 0.4), 1);
  stroke(c, [4, 22, 13, 30], m('gold', 170), 3); stroke(c, [8, 26, 3, 30], m('leather', 165), 3); ell(c, 2.5, 30, 1.8, 1.8, m('gold', 172));
});
const revolver = () => B((c, m) => {
  poly(c, [3, 9, 28, 9, 28, 14, 3, 14], m('iron', 140)); c.fillStyle = m('iron', 145, 0.3); c.fillRect(4, 10, 23, 1);
  ell(c, 12, 15, 5.5, 4.5, m('iron', 150)); for (let i = 0; i < 3; i++) { c.fillStyle = m('iron', 152, -0.35); c.fillRect(9 + i * 3, 13, 1, 5); }
  poly(c, [5, 14, 11, 14, 9, 29, 2, 28], m('wood', 160)); poly(c, [12, 18, 16, 18, 14, 22], m('gold', 165)); c.fillStyle = m('iron', 166); c.fillRect(26, 7, 2, 2);
  ell(c, 30, 11.5, 1.6, 2.2, m.e('#ffd060'));
});
const lantern = () => B((c, m) => {
  curve(c, [10, 8, 16, -1, 22, 8], m('iron', 120), 2);
  c.fillStyle = m.e('#ffb547'); c.fillRect(10, 10, 12, 16); ell(c, 16, 18, 2.5, 4.5, m.e('#fff4c0'));
  c.fillStyle = m('iron', 140); c.fillRect(8, 7, 16, 3); c.fillRect(8, 26, 16, 3); c.fillRect(8, 10, 2, 16); c.fillRect(22, 10, 2, 16); c.fillRect(15, 10, 2, 16);
});
const laudanum = () => B((c, m) => {
  c.fillStyle = m('wood', 150); c.fillRect(13, 2, 6, 4);
  poly(c, [13, 6, 19, 6, 19, 11, 25, 15, 25, 30, 7, 30, 7, 15, 13, 11], m('crimson', 130, -0.1));
  c.fillStyle = m('wax', 140); c.fillRect(9, 17, 14, 9); c.fillStyle = m('crimson', 142, -0.2); c.fillRect(11, 19, 10, 1); c.fillRect(11, 22, 7, 1);
});
const tome = () => B((c, m) => {
  poly(c, [5, 5, 26, 3, 28, 27, 7, 29], m('velvet', 120)); poly(c, [7, 28, 27, 26, 27, 28, 8, 30], m('wax', 115));
  stroke(c, [6, 6, 7, 28], m('gold', 130), 2); ell(c, 17, 15, 7, 5, m('gold', 140)); ell(c, 17, 15, 5.5, 3.5, m('void', 145));
  ell(c, 17, 15, 2.6, 2.6, m.e('#ff3a30')); c.fillStyle = m.e('#200000'); c.fillRect(17, 13, 1, 4);
});
const elderSign = () => B((c, m) => {
  ell(c, 16, 16, 14, 14, m('moss', 120)); ell(c, 16, 16, 15, 15, m('gold', 110)); ell(c, 16, 16, 13.5, 13.5, m('moss', 120));
  const pts = []; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 4 / 5; pts.push(16 + Math.cos(a) * 11, 16 + Math.sin(a) * 11); }
  for (let i = 0; i < 5; i++) stroke(c, [pts[i * 2], pts[i * 2 + 1], pts[((i + 1) % 5) * 2], pts[((i + 1) % 5) * 2 + 1]], m.e('#a0ff90'), 1.8);
  ell(c, 16, 16.5, 3, 2.2, m.e('#e0ffd0')); ell(c, 16, 16.5, 1, 1.6, m('void', 200));
});
const eye = () => B((c, m) => {
  ell(c, 16, 16, 15, 10, m('robe', 110)); ell(c, 16, 16, 12, 7.5, m('pale', 120));
  for (let i = 0; i < 4; i++) stroke(c, [5 + i, 14 + (i % 3), 9 + i, 16], m('crimson', 125), 1);
  ell(c, 16, 16, 6.5, 6.5, m.e('#ff4020')); ell(c, 16, 16, 4.5, 4.5, m.e('#ffd040')); ell(c, 16, 16, 1.5, 5, m.e('#200000')); c.fillStyle = m.e('#ffffff'); c.fillRect(13, 12, 2, 2);
});
const silver = () => B((c, m) => {
  ell(c, 16, 16, 14, 14, m('iron', 110, 0.15)); ell(c, 16, 16, 11, 11, m('iron', 112, -0.1));
  poly(c, [13, 25, 13, 13, 16, 6, 19, 13, 19, 25], m('marble', 140, 0.1)); c.fillStyle = m('gold', 145); c.fillRect(13, 20, 6, 5);
}, { relief: 4 });
const bloodMoon = () => B((c, m) => {
  ell(c, 16, 16, 15, 15, m('crimson', 100, -0.3));
  ell(c, 16, 16, 12, 12, m.e('#e8242e')); ell(c, 13, 12, 5, 5, m.e('#ff6040'));
  for (const [x, y, r] of [[11, 13, 2.5], [20, 19, 3], [19, 10, 1.5], [12, 21, 1.8]]) ell(c, x, y, r, r, m.e('#8a1014'));
});
const skull = () => B((c, m) => {
  ell(c, 16, 14, 10, 10, m('bone', 120)); c.fillStyle = m('bone', 118, -0.1); c.fillRect(10, 20, 12, 8);
  ell(c, 12, 15, 3, 3.4, m('void', 140)); ell(c, 20, 15, 3, 3.4, m('void', 140)); poly(c, [16, 18, 14, 22, 18, 22], m('void', 140));
  for (let i = 0; i < 4; i++) { c.fillStyle = m('bone', 125, -0.35); c.fillRect(12 + i * 3, 24, 1, 4); }
});

export function buildSymbols() {
  return { sword: sabre(), fire: revolver(), shield: lantern(), flask: laudanum(), tome: tome(), crown: elderSign(), eye: eye(), obol: silver(), moon: bloodMoon(), skull: skull() };
}

/** Four win frames: a 3-px glint (#fff6d8, emissive) sweeping diagonally across the opaque art. */
export function symbolWins(img) {
  return [0, 1, 2, 3].map(f => {
    const o = image(img.w, img.h), pos = -8 + f * 16;
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const c = img.data[y * img.w + x], d = x + y - img.h / 2 - pos;
      o.data[y * img.w + x] = c >>> 24 && d >= 0 && d < 3 ? 0xfed8f6ff >>> 0 : c;
    }
    return o;
  });
}
