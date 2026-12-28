// Enemy rigs: each enemy is drawn from a pose ({ legL, legR, armL, armR, jaw, shut, flash, breath, raise }) as
// ID-coloured parts and baked through bake.js, so every frame has the same light, ramps, outline and rim.
// Frames per enemy: idle x2, walk x4, attack x2 (bosses x3), hurt, death x4 (the last is the corpse), bosses add
// summon. Lean, recoil and falling are canvas transforms about the feet, so they apply to every rig alike.

import { bake } from './bake.js';
import { ell, poly, stroke, curve } from './paint.js';

/** Eye colours by role (art-direction.md §5). */
export const ROLE_EYE = { plain: '#ffe8c0', ranged: '#ffe14a', fast: '#ff3a2a', heal: '#7aff6a', tank: '#ff8a1a', phase: '#6ae0ff', summon: '#ff3aff' };
const lighter = hx => { const n = parseInt(hx.slice(1), 16), f = v => Math.min(255, v + ((255 - v) >> 1)); return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join(''); };

/** A pair of glowing eyes (s = pixel size), shut to a dark slit when hurt or dead. */
function eyes(c, m, P, col, x, y, gap, s = 3, z = 230) {
  for (const ex of [x - gap, x + gap]) {
    if (P.shut) { c.fillStyle = m('ink', z); c.fillRect(Math.round(ex - s / 2) - 1, Math.round(y), s + 2, 1); continue; }
    c.fillStyle = m.e(col); c.fillRect(Math.round(ex - s / 2), Math.round(y - s / 2), s, s);
    c.fillStyle = m.e(lighter(col)); c.fillRect(Math.round(ex - s / 2), Math.round(y - s / 2), Math.max(1, s - 2), Math.max(1, s - 2));
  }
}
const claws = (c, m, x, y, dir, n = 3, len = 7, z = 200) => { for (let i = 0; i < n; i++) stroke(c, [x + (i - 1) * 3, y, x + (i - 1) * 3 + dir * 2, y + len], m('bone', z), 2); };
const flashAt = (c, m, x, y, r) => {
  poly(c, [x - r, y, x - r * 0.3, y - r * 0.3, x, y - r, x + r * 0.3, y - r * 0.3, x + r, y, x + r * 0.3, y + r * 0.3, x, y + r, x - r * 0.3, y + r * 0.3], m.e('#ff9a2a'));
  ell(c, x, y, r * 0.45, r * 0.45, m.e('#fff6c8'));
};

// ------------------------------------------------------------------------------------------------------- enemies
const RIGS = {
  ghoul: { w: 96, h: 96, role: 'plain', draw(c, m, P, E) {
    const sw = P.legL * 6;
    // legs: bent, knobbly
    stroke(c, [40, 64, 33 + sw, 78, 30 + sw * 1.4, 92], m('skin', 90, -0.1), 7); stroke(c, [56, 64, 63 - sw, 78, 66 - sw * 1.4, 92], m('skin', 90, -0.1), 7);
    ell(c, 29 + sw * 1.4, 93, 6, 2.5, m('skin', 95)); ell(c, 67 - sw * 1.4, 93, 6, 2.5, m('skin', 95));
    poly(c, [36, 58, 60, 58, 58, 70, 48, 74, 38, 70], m('leather', 110));                                           // loincloth
    ell(c, 48, 48, 21, 17, m('skin', 120));                                                                        // hunched torso
    ell(c, 48, 36, 25, 11, m('skin', 125, 0.05));                                                                  // shoulders
    for (let i = 0; i < 5; i++) stroke(c, [36 + (i % 2), 44 + i * 4, 44, 46 + i * 4], m('skin', 120, -0.22), 1), stroke(c, [60 - (i % 2), 44 + i * 4, 52, 46 + i * 4], m('skin', 120, -0.22), 1);
    stroke(c, [48, 40, 48, 60], m('skin', 120, -0.18), 1);                                                         // sternum
    // long arms to the floor (raised on wind-up)
    const ay = a => 86 - a * 46, ax = a => a * 6;
    stroke(c, [26, 36, 17 - ax(P.armL), 58 - P.armL * 22, 14 - ax(P.armL), ay(P.armL)], m('skin', 150), 6);
    stroke(c, [70, 36, 79 + ax(P.armR), 58 - P.armR * 22, 82 + ax(P.armR), ay(P.armR)], m('skin', 150), 6);
    claws(c, m, 14 - ax(P.armL), ay(P.armL) + 2, -1, 3, 7, 160); claws(c, m, 82 + ax(P.armR), ay(P.armR) + 2, 1, 3, 7, 160);
    // the head, low and forward, below the shoulder line
    ell(c, 48, 38, 11, 11, m('skin', 180, 0.08));
    ell(c, 48, 30, 9, 4, m('skin', 182, 0.16));                                                                     // brow
    const jw = 3 + P.jaw * 6;
    poly(c, [40, 42, 56, 42, 54, 42 + jw, 42, 42 + jw], m('void', 190, -0.4));
    for (let i = 0; i < 5; i++) { poly(c, [41 + i * 3, 42, 42.5 + i * 3, 45, 44 + i * 3, 42], m('bone', 200)); poly(c, [41 + i * 3, 42 + jw, 42.5 + i * 3, 39 + jw, 44 + i * 3, 42 + jw], m('bone', 200)); }
    eyes(c, m, P, E, 48, 34, 4.5, 3);
  } },

  hound: { w: 112, h: 72, role: 'fast', draw(c, m, P, E) {
    const s = P.legL * 7;
    const leg = (x, ph, z) => { stroke(c, [x, 44, x + ph, 58, x + ph * 1.3, 69], m('fur', z, -0.05), 5); ell(c, x + ph * 1.3 + 1, 69.5, 3.5, 1.8, m('fur', z)); };
    leg(70, -s, 80); leg(28, s, 80);                                                                              // far legs
    ell(c, 56, 40, 34, 13, m('fur', 120));                                                                         // long low body
    ell(c, 74, 36, 17, 14, m('fur', 125, 0.06));                                                                   // shoulders (head end)
    for (let i = 0; i < 10; i++) poly(c, [26 + i * 6, 32 - (i > 6 ? (i - 6) * 1.5 : 0), 29 + i * 6, 20 + (i % 2) * 4 - (i > 5 ? 3 : 0), 32 + i * 6, 31], m('fur', 115, -0.2));   // spine saw
    for (let i = 0; i < 4; i++) stroke(c, [44 + i * 6, 36, 46 + i * 6, 48], m('fur', 120, -0.2), 1);              // ribs
    stroke(c, [24, 36, 12, 30 + P.breath * 2, 6, 24], m('fur', 100), 3);                                           // tail
    leg(78, s, 160); leg(36, -s, 160);                                                                             // near legs
    // the head, low, jaws open toward the viewer
    const jw = 4 + P.jaw * 7;
    ell(c, 90, 40, 12, 10, m('fur', 190, 0.1));
    poly(c, [86, 44, 108, 42, 106, 47, 88, 49], m('fur', 195, 0.05));                                              // muzzle
    poly(c, [88, 48, 106, 47, 104, 47 + jw, 90, 49 + jw * 0.6], m('crimson', 192, -0.2));                          // mouth
    for (let i = 0; i < 5; i++) poly(c, [90 + i * 3.4, 47.5, 91.5 + i * 3.4, 51, 93 + i * 3.4, 47.3], m('bone', 205));
    poly(c, [84, 32, 88, 22, 92, 32], m('fur', 185)); poly(c, [92, 31, 97, 22, 99, 33], m('fur', 186));            // ears
    eyes(c, m, P, E, 94, 38, 4, 3);
  } },

  cultist: { w: 96, h: 96, role: 'ranged', draw(c, m, P, E) {
    const sw = P.legL * 3;
    poly(c, [48, 8, 60, 24, 66, 50, 72 + sw, 93, 24 + sw, 93, 30, 50, 36, 24], m('robe', 120));                  // robe and hood
    poly(c, [44, 40, 52, 40, 54 + sw, 93, 42 + sw, 93], m('crimson', 130));                                       // front panel
    poly(c, [24 + sw, 90, 72 + sw, 90, 72 + sw, 93, 24 + sw, 93], m('crimson', 128));                              // hem
    for (let i = 0; i < 3; i++) stroke(c, [38 - i * 3, 52 + i * 4, 34 - i * 4 + sw, 90], m('robe', 120, -0.2), 1);
    stroke(c, [58 + 2, 54, 64 + sw, 90], m('robe', 120, -0.2), 1);
    ell(c, 48, 27, 8, 9, m('void', 150, -0.5));                                                                   // the dark in the hood
    poly(c, [38, 22, 48, 9, 58, 22, 56, 26, 48, 16, 40, 26], m('robe', 160, 0.1));                                 // hood rim
    // the off arm across the chest, the gun arm out
    stroke(c, [36, 40, 42, 52, 52, 52], m('robe', 170, -0.05), 6); ell(c, 53, 52, 3, 3, m('pale', 175));
    const up = P.armR * 8 + P.flash * 4;
    stroke(c, [58, 36, 70, 44 - up * 0.5, 80, 46 - up], m('robe', 170), 7);
    ell(c, 81, 46 - up, 3.5, 3.5, m('pale', 180));
    poly(c, [80, 42 - up, 93, 40 - up, 93, 44 - up, 82, 46 - up], m('iron', 190));                                 // pistol
    poly(c, [79, 45 - up, 84, 45 - up, 82, 52 - up, 78, 51 - up], m('wood', 185));
    if (P.flash) flashAt(c, m, 92, 41 - up, 11);
    eyes(c, m, P, E, 48, 27, 3.5, 3);
  } },

  shade: { w: 96, h: 96, role: 'phase', draw(c, m, P, E) {
    const wob = P.breath ? 1.5 : -1.5, sw = P.legL * 3;
    const shape = k => [48, 6 - k, 60 + k + wob, 22, 66 + k, 44, 74 + k + sw, 70, 66 + k, 80, 70 + k, 94, 58, 86, 52, 95, 44, 86, 36, 94, 30 - k, 80, 22 - k - sw, 70, 30 - k, 44, 36 - k - wob, 22];
    poly(c, shape(1.5), m.e('#8a62e0'));                                                                          // a glowing ragged edge
    poly(c, shape(0), m.g('void', 120));                                                                          // a hole in the air
    ell(c, 48, 26, 10, 12, m('void', 150, -0.3));
    // claws out
    const a = P.armL * 14;
    stroke(c, [34, 40, 18, 52 - a, 8, 44 - a * 1.4], m.e('#8a62e0'), 4); stroke(c, [62, 40, 78, 52 - a, 88, 44 - a * 1.4], m.e('#8a62e0'), 4);
    stroke(c, [34, 40, 18, 52 - a, 8, 44 - a * 1.4], m('void', 140), 2); stroke(c, [62, 40, 78, 52 - a, 88, 44 - a * 1.4], m('void', 140), 2);
    for (let i = 0; i < 3; i++) { stroke(c, [8, 44 - a * 1.4, 2 + i * 2, 36 - a * 1.4 + i * 3], m.e('#d2b8ff'), 1); stroke(c, [88, 44 - a * 1.4, 94 - i * 2, 36 - a * 1.4 + i * 3], m.e('#d2b8ff'), 1); }
    if (!P.shut) { poly(c, [42, 26 + P.jaw * 2, 54, 26 + P.jaw * 2, 48, 38 + P.jaw * 8], m.e('#2a0a3a')); }
    eyes(c, m, P, E, 48, 22, 4, 3);
  } },

  servant: { w: 96, h: 96, role: 'plain', draw(c, m, P, E) {
    const sw = P.legL * 4;
    poly(c, [40, 62, 46, 62, 44 + sw, 92, 38 + sw, 92], m('cloth', 90)); poly(c, [50, 62, 56, 62, 58 - sw, 92, 52 - sw, 92], m('cloth', 90));
    ell(c, 41 + sw, 93, 5, 2, m('leather', 95)); ell(c, 55 - sw, 93, 5, 2, m('leather', 95));
    poly(c, [24, 28, 72, 28, 66, 66, 60, 74, 48, 66, 36, 74, 30, 66], m('cloth', 120));                           // square-shouldered tailcoat
    poly(c, [42, 28, 54, 28, 52, 54, 48, 58, 44, 54], m('porcelain', 130, -0.15));                               // shirt front
    poly(c, [45, 30, 51, 30, 48, 34], m('crimson', 135));                                                         // bow
    for (const x of [48]) for (let i = 0; i < 3; i++) ell(c, x, 40 + i * 5, 1, 1, m('gold', 140));
    stroke(c, [24, 30, 20, 50, 22, 66], m('cloth', 115, -0.1), 7);                                                // left arm hangs
    ell(c, 22, 68, 4, 4, m('porcelain', 120));
    // the tray arm, raised to strike on the attack
    const r = P.armR;
    stroke(c, [72, 30, 78, 46 - r * 18, 70, 52 - r * 26], m('cloth', 170), 7);
    ell(c, 69, 53 - r * 26, 4, 4, m('porcelain', 175));
    ell(c, 74, 50 - r * 30, 18, 4, m('iron', 185)); ell(c, 74, 49 - r * 30, 15, 2.5, m('iron', 186, 0.15));       // silver tray
    poly(c, [62, 46 - r * 30, 66, 36 - r * 30, 70, 46 - r * 30], m('glass', 190));                                 // a glass on it
    // head: a perfect white mask on black
    ell(c, 48, 18, 10, 12, m('cloth', 150, -0.2));
    ell(c, 48, 18, 8.5, 10.5, m('porcelain', 170, 0.1));
    ell(c, 44, 16, 2.6, 2, m('void', 180, -0.4)); ell(c, 52, 16, 2.6, 2, m('void', 180, -0.4));
    stroke(c, [45, 24 + P.jaw * 2, 48, 25 + P.jaw * 3, 51, 24 + P.jaw * 2], m('void', 180, -0.4), 1);
    eyes(c, m, P, E, 48, 16, 4, 2, 240);
  } },

  drowned: { w: 96, h: 96, role: 'plain', draw(c, m, P, E) {
    const sw = P.legL * 4;
    stroke(c, [42, 74, 40 + sw, 92], m('drowned', 90), 9); stroke(c, [56, 74, 58 - sw, 92], m('drowned', 90), 9);
    ell(c, 48, 62, 22, 22, m('drowned', 120));                                                                    // pear body, bloated low
    ell(c, 48, 38, 15, 14, m('drowned', 122, 0.05));
    ell(c, 52, 66, 10, 8, m('drowned', 124, 0.12));                                                               // belly sheen
    for (const [x, l] of [[30, 30], [36, 40], [62, 36], [67, 26]]) curve(c, [x, 36, x - 3, 36 + l / 2, x + 1, 36 + l], m('moss', 140), 2);   // weed strands
    // long hanging arms
    const a = P.armL;
    stroke(c, [34, 40, 22, 62 - a * 20, 20, 84 - a * 40], m('drowned', 160, -0.05), 7); stroke(c, [62, 40, 74, 62 - a * 20, 76, 84 - a * 40], m('drowned', 160, -0.05), 7);
    claws(c, m, 20, 86 - a * 40, -1, 3, 6, 170); claws(c, m, 76, 86 - a * 40, 1, 3, 6, 170);
    // head hunched into the shoulders
    ell(c, 48, 26, 10, 10, m('drowned', 180, 0.08));
    for (const [x, dx] of [[39, -3], [41, -2], [43, -1], [53, 1], [55, 2], [57, 3]]) curve(c, [x, 17, x + dx, 28, x + dx * 2, 42], m('hair', 190), 2);   // lank hair, parted
    ell(c, 48, 33 + P.jaw * 2, 4, 2 + P.jaw * 3, m('void', 195, -0.3));
    // wet drips
    for (const [x, y] of [[36, 50], [60, 56], [44, 74], [24, 70 - a * 30], [72, 72 - a * 30]]) { c.fillStyle = m.e('#5ad8c0'); c.fillRect(x, y + (P.breath ? 2 : 0), 1, 2); }
    eyes(c, m, P, E, 48, 27, 4, 3, 200);
  } },

  mass: { w: 112, h: 80, role: 'tank', draw(c, m, P, E) {
    const sq = P.breath * 2 + P.legL * 2;
    for (let i = 0; i < 7; i++) stroke(c, [14 + i * 14, 66, 8 + i * 15 + P.legL * 4 * (i % 2 ? 1 : -1), 78], m('flesh', 80, -0.1), 6);   // pseudopods
    ell(c, 56, 52 - sq * 0.5, 50, 26 + sq * 0.5, m('flesh', 120));                                               // a very wide dome
    ell(c, 40, 42 - sq, 22, 14, m('flesh', 125, 0.08)); ell(c, 76, 44 - sq, 20, 13, m('flesh', 126, 0.06));        // lobes
    ell(c, 58, 30 - sq, 18, 12, m('flesh', 130, 0.1));
    // the maw
    const jw = 5 + P.jaw * 8;
    ell(c, 56, 62, 22, jw, m('void', 160, -0.4));
    for (let i = 0; i < 9; i++) { poly(c, [37 + i * 4.4, 62 - jw + 2, 39 + i * 4.4, 62, 41 + i * 4.4, 62 - jw + 2], m('bone', 170)); }
    // many eyes, blinking out of step
    const E7 = [[34, 40], [48, 30], [64, 26], [80, 38], [92, 50], [22, 52], [58, 44]];
    E7.forEach(([x, y], i) => {
      if (P.shut || ((i + P.blink) % 3 === 0 && P.blink >= 0)) { stroke(c, [x - 3, y - sq, x + 3, y - sq], m('flesh', 150, -0.3), 1); return; }
      ell(c, x, y - sq, 4, 3.5, m('pale', 150)); c.fillStyle = m.e(E); c.fillRect(x - 1, y - 1 - sq, 3, 3);
    });
  } },

  priest: { w: 96, h: 96, role: 'heal', draw(c, m, P, E) {
    const sw = P.legL * 3, r = P.raise;
    poly(c, [48, 16, 62, 30, 68, 60, 74 + sw, 93, 22 + sw, 93, 28, 60, 34, 30], m('crimson', 120));             // robe
    poly(c, [42, 30, 54, 30, 52 + sw, 93, 44 + sw, 93], m('gold', 130));                                         // stole
    for (let i = 0; i < 4; i++) ell(c, 48 + sw * (i / 4), 44 + i * 12, 2.5, 3, m('crimson', 135, -0.25));
    poly(c, [22 + sw, 90, 74 + sw, 90, 74 + sw, 93, 22 + sw, 93], m('gold', 128, -0.1));
    // the mitre spike
    poly(c, [40, 18, 48, -2 + 2, 56, 18, 54, 22, 42, 22], m('gold', 160, 0.05)); stroke(c, [48, 3, 48, 20], m('crimson', 162), 2);
    ell(c, 48, 25, 7, 7, m('pale', 150, -0.1));                                                                   // face
    eyes(c, m, P, E, 48, 24, 3, 2, 170);
    stroke(c, [44, 30, 48, 34, 52, 30], m('pale', 155, -0.25), 1);
    // the staff, taller than him; raised to heal or strike
    const sy = -r * 12, sx = 78;
    stroke(c, [sx, 8 + sy, sx, 94 + sy * 0.3], m('wood', 140), 3);
    poly(c, [sx - 6, 10 + sy, sx, 2 + sy, sx + 6, 10 + sy, sx, 16 + sy], m('gold', 150));
    ell(c, sx, 9 + sy, 3, 3, m.f(E)); c.fillStyle = m.e('#e8ffe0'); c.fillRect(sx - 1, 8 + sy, 1, 1);
    if (r > 0.5) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.fillStyle = m.e(E); c.fillRect(Math.round(sx + Math.cos(a) * 11) - 1, Math.round(9 + sy + Math.sin(a) * 11) - 1, 2, 2); }
    stroke(c, [60, 34, 70, 46 + sy * 0.5, sx - 2, 44 + sy], m('crimson', 170), 6); ell(c, sx - 1, 44 + sy, 3, 3, m('pale', 175));
    stroke(c, [36, 34, 30, 52, 36, 62], m('crimson', 165, -0.05), 6); ell(c, 37, 63, 3, 3, m('pale', 168));
  } },

  // ---------------------------------------------------------------------------------------------------- bosses
  stag: { w: 144, h: 144, role: 'summon', boss: true, draw(c, m, P, E) {
    const sw = P.legL * 5, r = P.raise;
    poly(c, [72, 40, 98, 56, 108, 100, 114 + sw, 141, 30 + sw, 141, 36, 100, 46, 56], m('fur', 110));             // a heavy pelt cloak
    for (let i = 0; i < 9; i++) poly(c, [32 + i * 9 + sw, 141, 36 + i * 9 + sw, 128 + (i % 3) * 3, 40 + i * 9 + sw, 141], m('fur', 112, -0.2));
    for (let i = 0; i < 5; i++) stroke(c, [52 + i * 10, 64, 48 + i * 11 + sw, 136], m('fur', 110, -0.15), 1);
    poly(c, [56, 52, 88, 52, 84, 70, 60, 70], m('bone', 130, -0.1));                                             // a collar of small skulls
    for (let i = 0; i < 4; i++) ell(c, 60 + i * 8, 60, 3.5, 4, m('bone', 135, 0.05));
    // antlers
    const ant = s => { const b = 72 + s * 8; stroke(c, [b, 30, b + s * 22, 14, b + s * 44, 6], m('antler', 100), 5); stroke(c, [b + s * 14, 20, b + s * 12, 2], m('antler', 100), 4);
      stroke(c, [b + s * 30, 10, b + s * 36, -2], m('antler', 100), 3); stroke(c, [b + s * 40, 8, b + s * 56, 18], m('antler', 100), 3); stroke(c, [b + s * 26, 12, b + s * 46, 28], m('antler', 100), 3); };
    ant(-1); ant(1);
    ell(c, 72, 38, 13, 17, m('bone', 160, 0.05));                                                                 // the long skull face
    poly(c, [62, 46, 82, 46, 78, 58, 66, 58], m('bone', 162, -0.08));
    poly(c, [68, 50, 76, 50, 72, 56], m('void', 170, -0.4));
    ell(c, 66, 36, 4, 4, m('void', 165, -0.4)); ell(c, 78, 36, 4, 4, m('void', 165, -0.4));
    eyes(c, m, P, E, 72, 36, 6, 4, 175);
    // the crook, and the free hand raised to call the flock
    stroke(c, [118, 34 - r * 10, 118, 141], m('wood', 150), 4); curve(c, [118, 34 - r * 10, 132, 22 - r * 10, 124, 12 - r * 10], m('wood', 150), 4);
    stroke(c, [96, 60, 112, 76, 116, 82], m('fur', 170), 9); ell(c, 117, 82, 5, 5, m('pale', 175));
    const lh = r ? 40 : P.armL * 30;
    stroke(c, [48, 60, 32, 80 - lh, 26, 96 - lh * 1.6], m('fur', 170), 9); ell(c, 26, 98 - lh * 1.6, 5, 5, m('pale', 175));
    claws(c, m, 26, 100 - lh * 1.6, -1, 3, 8, 180);
    if (r) for (let i = 0; i < 5; i++) { c.fillStyle = m.e(E); c.fillRect(14 + i * 6, 20 + (i % 2) * 6, 3, 3); }
  } },

  widow: { w: 144, h: 144, role: 'summon', boss: true, draw(c, m, P, E) {
    const sw = P.legL * 4, r = P.raise;
    poly(c, [72, 36, 92, 54, 104, 100, 118 + sw, 141, 26 + sw, 141, 40, 100, 52, 54], m('paper', 110));          // a dress of old wallpaper
    for (let i = 0; i < 11; i++) poly(c, [26 + i * 8.6 + sw, 141, 30 + i * 8.6 + sw, 126 + (i % 2) * 6, 34 + i * 8.6 + sw, 141], m('paper', 112, -0.22));
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) poly(c, [54 + i * 11, 70 + j * 22, 58 + i * 11, 64 + j * 22, 62 + i * 11, 70 + j * 22, 58 + i * 11, 76 + j * 22], m('paper', 110, -0.14));   // damask
    poly(c, [60, 50, 84, 50, 80, 60, 64, 60], m('velvet', 130));
    // impossibly long arms with long fingers
    const a = r ? 1 : P.armL;
    stroke(c, [54, 56, 28, 74 - a * 30, 10, 110 - a * 70], m('paper', 160, -0.05), 6); stroke(c, [90, 56, 116, 74 - a * 30, 134, 110 - a * 70], m('paper', 160, -0.05), 6);
    for (let i = 0; i < 4; i++) { stroke(c, [10, 110 - a * 70, 2 + i * 3, 126 - a * 70], m('pale', 170), 2); stroke(c, [134, 110 - a * 70, 142 - i * 3, 126 - a * 70], m('pale', 170), 2); }
    // the veil hangs behind and around the face
    poly(c, [54, 26, 72, 4, 90, 26, 96, 70, 84, 52, 60, 52, 48, 70], m('hair', 140));
    poly(c, [62, 14, 72, 2, 82, 14, 80, 20, 64, 20], m('hair', 205, 0.1));
    ell(c, 72, 34, 10, 14, m('pale', 150, 0.05));
    const jw = 2 + P.jaw * 8;
    ell(c, 72, 42 + jw / 2, 4, jw / 2 + 1, m('void', 160, -0.4));
    ell(c, 67, 31, 3, 2.5, m('void', 155, -0.4)); ell(c, 77, 31, 3, 2.5, m('void', 155, -0.4));
    eyes(c, m, P, E, 72, 31, 5, 3, 170);
    poly(c, [60, 20, 84, 20, 86, 30, 72, 26, 58, 30], m.g('hair', 210));                                       // the lace over the brow
  } },

  // That Which Waits Below: one drowned eye under a crown of bone, a maw that opens upright, arms coiling out of the seal
  waiter: { w: 144, h: 144, role: 'summon', boss: true, draw(c, m, P, E) {
    const sq = P.breath * 3, r = P.raise, jw = 8 + P.jaw * 9, up = r ? 14 : P.armL * 10;
    const arm = (x0, y0, x1, y1, x2, y2, w, z, tone, suck) => {        // a tapering tentacle with pale suckers along it
      for (let k = 0; k <= 22; k++) {
        const t = k / 22, q = 1 - t, x = q * q * x0 + 2 * q * t * x1 + t * t * x2, y = q * q * y0 + 2 * q * t * y1 + t * t * y2;
        ell(c, x, y, w * (1 - t * 0.78), w * (1 - t * 0.78), m('robe', z, tone));
        if (suck && k % 3 === 1 && k < 19) ell(c, x + suck * w * 0.4 * q, y, w * 0.24 * (1 - t * 0.6), w * 0.24 * (1 - t * 0.6), m('drowned', z + 6, 0.2));
      }
    };
    const s1 = P.legL * 5;
    arm(38, 120, 2, 90 - up, 16 + s1, 28 - up, 10, 80, -0.12, 1); arm(106, 120, 142, 90 - up, 128 - s1, 28 - up, 10, 80, -0.12, -1);      // the two that reach
    arm(50, 110, 22, 60 - up, 40 - s1, 14 - up * 0.4, 7, 74, -0.2, 1); arm(94, 110, 122, 60 - up, 104 + s1, 14 - up * 0.4, 7, 74, -0.2, -1);
    for (let i = 0; i < 7; i++) { const x = 72 + (i - 3) * 9; poly(c, [x - 5, 34 - sq, x + (i - 3) * 3.4, 4 + Math.abs(i - 3) * 5 - sq, x + 5, 34 - sq], m('bone', 104)); }       // the crown
    ell(c, 72, 92 - sq * 0.5, 45, 50 + sq, m('robe', 120)); ell(c, 72, 58 - sq, 34, 32, m('robe', 126, 0.06));
    for (const k of [-1, 1]) { curve(c, [72 + k * 22, 78, 72 + k * 40, 98, 72 + k * 34, 134], m('robe', 124, -0.24), 2); ell(c, 72 + k * 34, 84, 7, 12, m('robe', 128, 0.08)); }
    ell(c, 72, 53 - sq, 27, 21, m('robe', 140, -0.22));                                                         // the socket and the one great eye
    if (P.shut) { ell(c, 72, 53 - sq, 25, 18, m('robe', 150, 0.05)); curve(c, [48, 54 - sq, 72, 64 - sq, 96, 54 - sq], m('ink', 160), 3); }
    else {
      ell(c, 72, 53 - sq, 24, 17, m('pale', 150, 0.08)); for (const [x, y] of [[52, 48], [55, 60], [92, 47], [90, 59]]) stroke(c, [x, y - sq, x + (72 - x) * 0.4, y + (53 - y) * 0.4 - sq], m('crimson', 152), 1);
      ell(c, 72, 53 - sq, 12, 13, m.e(E)); ell(c, 72, 53 - sq, 8.5, 9.5, m.e('#ff9aff')); ell(c, 72, 53 - sq, 3, 11, m.e('#1a0018')); c.fillStyle = m.e('#ffffff'); c.fillRect(65, 45 - sq, 4, 3);
    }
    ell(c, 72, 105, jw + 4, 29, m('crimson', 145)); ell(c, 72, 105, jw, 26, m('void', 150, -0.5));                // the upright maw
    for (let i = 0; i < 7; i++) for (const k of [-1, 1]) { const y = 84 + i * 7, e = jw * Math.sqrt(Math.max(0, 1 - ((y - 105) / 26) ** 2)); poly(c, [72 + k * (e + 1), y - 3, 72 + k * (e - 6), y, 72 + k * (e + 1), y + 3], m('bone', 170, 0.1)); }
    [[44, 74, 3], [100, 74, 3], [38, 96, 2.5], [106, 96, 2.5], [50, 36, 2.5], [94, 36, 2.5]].forEach(([x, y, z], i) => { if (!P.shut && (i + P.blink) % 4 !== 0) { ell(c, x, y - sq, z + 1.5, z + 1, m('pale', 152)); ell(c, x, y - sq, z * 0.6, z * 0.8, m.e(E)); } });
    arm(40, 134, 14, 126, 4 + s1, 141, 9, 180, 0.04, 0); arm(104, 134, 130, 126, 140 - s1, 141, 9, 180, 0.04, 0); arm(58, 136, 48, 128, 34 - s1, 141, 7, 184, 0.08, 0); arm(86, 136, 96, 128, 110 + s1, 141, 7, 184, 0.08, 0);
  } },
};

// -------------------------------------------------------------------------------------------------- frame list
const P0 = { legL: 0, legR: 0, armL: 0, armR: 0, jaw: 0, shut: 0, flash: 0, breath: 0, raise: 0, blink: -1 };
const FRAMES = [
  ['idle', { blink: 0 }, {}], ['idle', { breath: 1, blink: 1 }, { sq: 0.025 }],
  ...[0, 1, 2, 3].map(k => ['walk', { legL: Math.sin(k * Math.PI / 2), legR: -Math.sin(k * Math.PI / 2), blink: k }, { y: k % 2 ? -1.5 : 0 }]),
  ['attack', { armL: 1, armR: 1, jaw: 0.3, raise: 1 }, { lean: -0.08 }],
  ['attack', { armL: -0.4, armR: -0.2, jaw: 1, flash: 1 }, { lean: 0.09, y: 1 }],
  ['hurt', { shut: 1, jaw: 0.6, armL: 0.3, armR: 0.3 }, { lean: -0.16, x: 3 }],
  ['death', { shut: 1, jaw: 1, armL: 0.6, armR: 0.6 }, { lean: -0.12, sq: 0.08 }],
  ['death', { shut: 1, jaw: 1, armL: 0.8, armR: 0.2 }, { rot: -0.5 }],
  ['death', { shut: 1, jaw: 0.5, armL: 0.2, armR: 0.1 }, { rot: -1.1 }],
  ['death', { shut: 1, jaw: 0.3 }, { rot: -Math.PI / 2, corpse: 1 }],
];
const BOSS_FRAMES = [['attack', { armL: -0.6, armR: -0.6, jaw: 0.8, flash: 1 }, { lean: 0.12, y: 2 }], ['summon', { raise: 1, armL: 1, armR: 1, jaw: 0.5 }, { lean: -0.05 }]];

function bakeFrame(rig, eye, pose, tf) {
  const { w, h } = rig, px = w / 2, py = h - 2;
  return bake(w, h, (c, m) => rig.draw(c, m, pose, eye), {
    dim: tf.corpse ? 0.14 : 0,
    pre: ctx => {
      if (tf.rot !== undefined) {
        const a = tf.rot, k = tf.corpse ? 0.85 : 1, len = h * 0.82 * k;
        ctx.translate(px + Math.sin(-a) * len * 0.5, py - (tf.corpse ? h * 0.1 : 0));
        if (tf.corpse) ctx.scale(1, 0.62);
        ctx.rotate(a); ctx.scale(k, k); ctx.translate(-px, -py);
        return;
      }
      ctx.translate(px + (tf.x || 0), py + (tf.y || 0)); ctx.rotate(tf.lean || 0); ctx.scale(1 + (tf.sq || 0) * 0.5, 1 - (tf.sq || 0)); ctx.translate(-px, -py);
    },
  });
}

/**
 * Bake the first idle frame of an enemy now; the other frames are returned as jobs (each bakes one frame into
 * place). Until a job has run, its slot holds the idle frame.
 */
export function bakeEnemyFirst(look) {
  const rig = RIGS[look], eye = ROLE_EYE[rig.role];
  const list = rig.boss ? [...FRAMES.slice(0, 8), BOSS_FRAMES[0], ...FRAMES.slice(8), BOSS_FRAMES[1]] : FRAMES;
  const frames = {}, jobs = [];
  const first = bakeFrame(rig, eye, { ...P0, ...list[0][1] }, list[0][2]);
  for (const [name, pose, tf] of list) {
    const arr = frames[name] || (frames[name] = []), i = arr.length;
    arr.push(first);
    jobs.push(() => { arr[i] = bakeFrame(rig, eye, { ...P0, ...pose }, tf); });
  }
  jobs.shift();   // the first idle frame is already baked
  return { img: first, frames, jobs, role: rig.role };
}
export const ENEMY_LOOKS = Object.keys(RIGS);
