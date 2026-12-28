// Billboard sprites: enemies (rigged, animated, see rig.js), bosses, chests, pickups, decoration and solid props,
// all baked through bake.js so they share one light, one set of ramps and one outline style.
// Each entry: { img, h } where h is the height in the world (1 = a wall). Enemies add
// frames: { idle, walk, attack, hurt, death (last = corpse), summon (bosses) }, each an array of images.
// Only the first idle frame of each enemy is baked at start-up; the rest bake in the background within about a
// second (until then a frame falls back to idle). Use enemyFrame() to pick the frame for an animation state.

import { bake } from './bake.js';
import { bakeEnemyFirst, ROLE_EYE } from './rig.js';
import { ell, poly, stroke, curve } from './paint.js';

// ---------------------------------------------------------------------------------------------------------- objects
function chest(open) {
  return bake(56, 48, (c, m) => {
    c.fillStyle = m('wood', 120); c.fillRect(6, 22, 44, 24);
    for (let i = 0; i < 3; i++) { c.fillStyle = m('wood', 120, -0.2); c.fillRect(6, 29 + i * 6, 44, 1); }
    if (!open) { poly(c, [6, 22, 9, 10, 47, 10, 50, 22], m('wood', 130, 0.1)); c.fillStyle = m('iron', 140); c.fillRect(6, 21, 44, 3); }
    else {
      poly(c, [6, 22, 4, 2, 52, 2, 50, 22], m('wood', 100, -0.15)); c.fillStyle = m('void', 110); c.fillRect(8, 18, 40, 6);
      c.fillStyle = m.e('#ffc23a'); c.fillRect(12, 19, 32, 2); c.fillStyle = m.e('#fff0a0'); c.fillRect(18, 19, 6, 1); c.fillRect(32, 19, 4, 1);
    }
    for (const x of [11, 42]) { c.fillStyle = m('iron', 150); c.fillRect(x, open ? 2 : 10, 4, (open ? 20 : 12) + 24); }
    c.fillStyle = m('gold', 170); c.fillRect(25, 24, 7, 8); c.fillStyle = m('void', 175); c.fillRect(28, 27, 1, 3);
  }, { round: 4 });
}
function key(col) {
  return bake(24, 24, (c, m) => {
    ell(c, 7, 12, 5.5, 5.5, m(col, 150)); ell(c, 7, 12, 2.2, 2.2, m('void', 160));
    c.fillStyle = m(col, 150); c.fillRect(11, 11, 12, 3); c.fillRect(18, 14, 2, 5); c.fillRect(21, 14, 2, 3);
    c.fillStyle = m.e(col === 'gold' ? '#fff0a0' : '#ffffff'); c.fillRect(4, 9, 1, 1);
  }, { round: 2 });
}
function ammo() {
  return bake(32, 32, (c, m) => {
    for (let i = 0; i < 4; i++) { c.fillStyle = m('gold', 120); c.fillRect(7 + i * 5, 8, 4, 10); ell(c, 9 + i * 5, 8, 2, 2.5, m('iron', 125, 0.1)); }
    c.fillStyle = m('leather', 150); c.fillRect(5, 16, 22, 12); c.fillStyle = m('leather', 155, 0.15); c.fillRect(5, 14, 22, 3);
    c.fillStyle = m('gold', 160); c.fillRect(14, 19, 4, 3);
  }, { round: 3 });
}
function shells() {
  return bake(32, 32, (c, m) => { for (let i = 0; i < 4; i++) { c.fillStyle = m('crimson', 130 + i); c.fillRect(5 + i * 6, 10, 5, 13); c.fillStyle = m('gold', 140 + i); c.fillRect(5 + i * 6, 22, 5, 5); } }, { round: 2 });
}
function medkit() {
  return bake(32, 32, (c, m) => {
    c.fillStyle = m('pale', 120); c.fillRect(4, 11, 24, 17); c.fillStyle = m('iron', 130); c.fillRect(12, 7, 8, 4);
    c.fillStyle = m.e('#e8242e'); c.fillRect(14, 14, 4, 11); c.fillRect(10, 18, 12, 3);
  }, { round: 3 });
}
function cartridges() {
  return bake(32, 32, (c, m) => { for (let i = 0; i < 3; i++) { c.fillStyle = m('iron', 130 + i * 4); c.fillRect(8 + i * 6, 10, 4, 16); ell(c, 10 + i * 6, 10, 2, 3, m('gold', 140 + i * 4)); } }, { round: 2 });
}
function longGun(twin) {
  return bake(48, 24, (c, m) => {
    poly(c, [3, 14, 20, 11, 22, 18, 5, 21], m('wood', 120));
    c.fillStyle = m('iron', 140); c.fillRect(20, 9, 26, 3); if (twin) { c.fillStyle = m('iron', 142, -0.1); c.fillRect(20, 12, 26, 3); }
    c.fillStyle = m('iron', 150, -0.1); c.fillRect(19, 11, 7, 7); c.fillStyle = m('gold', 155); c.fillRect(22, 17, 2, 3);
  }, { round: 2 });
}
function page(col) {
  return bake(32, 32, (c, m) => {
    poly(c, [5, 6, 26, 3, 28, 28, 7, 29], m('wax', 120));
    for (let i = 0; i < 4; i++) { c.fillStyle = m('wax', 125, -0.35); c.fillRect(9, 8 + i * 3, 14 - (i % 2) * 4, 1); }
    ell(c, 17, 21, 5, 5, m.e(col)); ell(c, 17, 21, 2, 2, m.e('#ffffff'));
  }, { round: 3 });
}

// ------------------------------------------------------------------------------------------------------------ decor
function grave() {
  return bake(48, 48, (c, m) => {
    poly(c, [12, 47, 12, 16, 24, 7, 36, 16, 36, 47], m('stone', 120));
    c.fillStyle = m('stone', 125, -0.3); c.fillRect(18, 22, 12, 2); c.fillRect(23, 17, 2, 13);
    for (let i = 0; i < 7; i++) poly(c, [8 + i * 5, 48, 10 + i * 5, 39 + (i % 3) * 2, 12 + i * 5, 48], m('moss', 150));
  });
}
function stump() {
  return bake(48, 48, (c, m) => {
    poly(c, [12, 47, 15, 26, 13, 14, 20, 21, 24, 9, 28, 21, 35, 15, 33, 28, 36, 47], m('wood', 120, -0.1));
    curve(c, [16, 28, 6, 22, 4, 12], m('wood', 110), 3); curve(c, [32, 30, 42, 24, 44, 16], m('wood', 110), 3);
    ell(c, 30, 34, 5, 2.5, m.e('#5ae0c8'));
  });
}
function bones() {
  return bake(32, 32, (c, m) => {
    stroke(c, [16, 28, 29, 24], m('bone', 100), 3); stroke(c, [3, 29, 18, 30], m('bone', 102), 3);
    ell(c, 12, 22, 6, 5, m('bone', 140)); ell(c, 10, 22, 1.5, 1.5, m('void', 150)); ell(c, 14, 22, 1.5, 1.5, m('void', 150));
  }, { round: 3 });
}
function candles() {
  return bake(32, 64, (c, m) => {
    c.fillStyle = m('gold', 120); c.fillRect(15, 20, 3, 44); c.fillRect(8, 60, 17, 3); c.fillRect(5, 20, 23, 3);
    for (const x of [5, 15, 25]) { c.fillStyle = m('wax', 140); c.fillRect(x, 11, 4, 9); }
    for (const x of [7, 17, 27]) { ell(c, x, 7, 2, 3.5, m.f('#ffb040')); c.fillStyle = m.f('#fff0c0'); c.fillRect(x - 1, 7, 1, 2); }
  }, { round: 3 });
}
function armchair() {
  return bake(48, 48, (c, m) => {
    c.fillStyle = m('velvet', 100); c.fillRect(10, 6, 28, 28);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ell(c, 17 + i * 7, 14 + j * 8, 1, 1, m('gold', 105));
    c.fillStyle = m('velvet', 130); c.fillRect(7, 26, 34, 12);
    c.fillStyle = m('velvet', 150, 0.05); c.fillRect(4, 20, 8, 18); c.fillRect(36, 20, 8, 18);
    c.fillStyle = m('wood', 140); c.fillRect(7, 38, 3, 9); c.fillRect(38, 38, 3, 9);
  });
}
function clock() {
  return bake(32, 64, (c, m) => {
    c.fillStyle = m('wood', 120); c.fillRect(8, 6, 16, 58); poly(c, [6, 8, 16, 0, 26, 8], m('wood', 125, 0.1));
    ell(c, 16, 16, 6, 6, m('wax', 140)); stroke(c, [16, 16, 16, 12], m('ink', 150), 1); stroke(c, [16, 16, 19, 17], m('ink', 150), 1);
    c.fillStyle = m('void', 130); c.fillRect(12, 28, 8, 26); ell(c, 16, 46, 3, 3, m('gold', 140));
  });
}
function lamp() {
  return bake(32, 64, (c, m) => {
    c.fillStyle = m('iron', 120); c.fillRect(15, 22, 3, 42); c.fillRect(10, 61, 13, 3);
    c.fillStyle = m.f('#ffc060'); c.fillRect(12, 10, 9, 12); c.fillStyle = m.f('#fff0c0'); c.fillRect(15, 13, 3, 5);
    c.fillStyle = m('iron', 140); c.fillRect(10, 8, 13, 3); c.fillRect(10, 22, 13, 2); c.fillRect(10, 8, 2, 16); c.fillRect(21, 8, 2, 16);
    poly(c, [9, 8, 16, 2, 24, 8], m('iron', 145));
  });
}
function brazier() {
  return bake(32, 64, (c, m) => {
    c.fillStyle = m('iron', 120); c.fillRect(15, 34, 3, 30); c.fillRect(9, 61, 15, 3);
    poly(c, [6, 26, 26, 26, 22, 36, 10, 36], m('iron', 140));
    poly(c, [8, 27, 12, 12, 15, 20, 17, 5, 20, 18, 22, 13, 24, 27], m.f('#ff7020')); poly(c, [11, 27, 14, 18, 17, 22, 19, 14, 21, 27], m.f('#ffd060'));
  });
}

// ------------------------------------------------------------------------------------------- solid props (levels)
function log() {
  return bake(72, 28, (c, m) => {
    ell(c, 36, 17, 32, 9, m('wood', 120, -0.05));
    for (let i = 0; i < 5; i++) stroke(c, [10 + i * 12, 11, 16 + i * 12, 22], m('wood', 120, -0.25), 1);
    ell(c, 66, 17, 5, 8, m('wood', 150, 0.2)); ell(c, 66, 17, 2.5, 4, m('wood', 152, -0.1));
    for (const [x, w] of [[20, 10], [44, 8]]) ell(c, x, 10, w, 2.5, m('moss', 160));
    ell(c, 30, 20, 3, 2, m.e('#5ae0c8')); ell(c, 50, 22, 2, 1.5, m.e('#5ae0c8'));
  });
}
function table() {
  return bake(64, 40, (c, m) => {
    c.fillStyle = m('wood', 100); c.fillRect(8, 14, 4, 26); c.fillRect(52, 14, 4, 26);
    poly(c, [2, 10, 62, 10, 60, 16, 4, 16], m('wood', 130, 0.1)); c.fillStyle = m('wood', 135, -0.15); c.fillRect(4, 16, 56, 3);
    c.fillStyle = m('wood', 140); c.fillRect(14, 16, 4, 24); c.fillRect(46, 16, 4, 24);
    c.fillStyle = m('wax', 150); c.fillRect(42, 3, 3, 7); ell(c, 43.5, 1.5, 1.5, 2, m.f('#ffc060'));
    poly(c, [14, 10, 18, 4, 28, 4, 30, 10], m('glass', 150)); c.fillStyle = m('paper', 152); c.fillRect(34, 8, 6, 2);
  }, { round: 3 });
}
function sarcophagus() {
  return bake(72, 40, (c, m) => {
    poly(c, [4, 16, 68, 16, 66, 40, 6, 40], m('stone', 110));
    for (let i = 0; i < 4; i++) { c.fillStyle = m('stone', 112, -0.25); c.fillRect(10 + i * 15, 22, 10, 12); }
    poly(c, [2, 12, 70, 12, 68, 18, 4, 18], m('stone', 130, 0.1));
    ell(c, 36, 10, 26, 5, m('marble', 150));                                                                     // the carved figure on the lid
    ell(c, 12, 9, 5, 4, m('marble', 155, 0.1)); stroke(c, [26, 7, 32, 9, 26, 11], m('marble', 160, -0.1), 1);
    stroke(c, [40, 5, 54, 5], m('moss', 165), 1);
  }, { round: 4 });
}
function statue() {
  return bake(48, 96, (c, m) => {
    c.fillStyle = m('stone', 100); c.fillRect(8, 78, 32, 18); c.fillStyle = m('stone', 105, 0.1); c.fillRect(6, 76, 36, 4);
    poly(c, [24, 14, 34, 24, 36, 50, 38, 76, 10, 76, 12, 50, 14, 24], m('marble', 130));                       // robed figure
    for (let i = 0; i < 3; i++) stroke(c, [18 + i * 6, 40, 16 + i * 7, 74], m('marble', 130, -0.2), 1);
    ell(c, 24, 12, 7, 8, m('marble', 150, 0.05)); poly(c, [16, 8, 24, 0, 32, 8, 30, 12, 18, 12], m('marble', 152, -0.1));
    stroke(c, [14, 26, 6, 40, 4, 22], m('marble', 160), 4);                                                     // a hand raised in warning
    ell(c, 21, 12, 1.5, 1.5, m('void', 170)); ell(c, 27, 12, 1.5, 1.5, m('void', 170));
    for (const [x, y] of [[30, 30], [20, 56], [34, 66]]) { c.fillStyle = m('moss', 175); c.fillRect(x, y, 3, 4); }
  });
}
function bookcase() {
  return bake(64, 80, (c, m) => {
    c.fillStyle = m('wood', 100); c.fillRect(2, 2, 60, 78); c.fillStyle = m('void', 105); c.fillRect(6, 6, 52, 70);
    const cols = ['velvet', 'robe', 'leather', 'moss', 'crimson', 'cloth', 'gold'];
    for (let s = 0; s < 4; s++) {
      let x = 7;
      for (let i = 0; x < 56; i++) { const bw = 3 + ((s * 7 + i * 3) % 4), bh = 12 + ((s + i * 5) % 5); if (x + bw > 57) break; c.fillStyle = m(cols[(s * 3 + i) % 7], 120 + (i % 3) * 4); c.fillRect(x, 6 + s * 18 + 16 - bh, bw, bh); x += bw + ((i % 5) === 3 ? 2 : 0); }
      c.fillStyle = m('wood', 140); c.fillRect(4, 22 + s * 18, 56, 3);
    }
    c.fillStyle = m('wood', 145, 0.1); c.fillRect(0, 0, 64, 4); c.fillRect(0, 0, 4, 80); c.fillRect(60, 0, 4, 80);
  }, { round: 3 });
}
function pew() {
  return bake(72, 40, (c, m) => {
    c.fillStyle = m('wood', 100); c.fillRect(4, 2, 64, 16); for (let i = 0; i < 3; i++) { c.fillStyle = m('wood', 102, -0.2); c.fillRect(4, 6 + i * 4, 64, 1); }
    c.fillStyle = m('wood', 130, 0.05); c.fillRect(2, 18, 68, 6);
    c.fillStyle = m('wood', 140); c.fillRect(4, 24, 5, 16); c.fillRect(63, 24, 5, 16); c.fillRect(2, 0, 7, 26); c.fillRect(63, 0, 7, 26);
    ell(c, 5.5, 2, 3.5, 3, m('wood', 150, 0.15)); ell(c, 66.5, 2, 3.5, 3, m('wood', 150, 0.15));
  }, { round: 3 });
}
function altar() {
  return bake(64, 48, (c, m) => {
    c.fillStyle = m('stone', 110); c.fillRect(6, 18, 52, 30);
    poly(c, [2, 14, 62, 14, 60, 20, 4, 20], m('stone', 130, 0.1));
    c.fillStyle = m('velvet', 140); c.fillRect(20, 14, 24, 30); c.fillStyle = m('gold', 145); c.fillRect(20, 40, 24, 3);
    ell(c, 32, 28, 5, 5, m.e('#ff3a2a')); ell(c, 32, 28, 2, 2, m.e('#ffd0a0'));                                  // an eye sigil
    for (const x of [9, 15, 49, 55]) { c.fillStyle = m('wax', 150); c.fillRect(x, 6, 3, 8); ell(c, x + 1.5, 4, 1.5, 2.5, m.f('#ffb040')); }
    c.fillStyle = m('crimson', 135); c.fillRect(8, 20, 3, 18); c.fillRect(52, 22, 2, 12);
  }, { round: 4 });
}
function tombstone() {
  return bake(40, 48, (c, m) => {
    poly(c, [6, 48, 6, 14, 20, 4, 34, 14, 34, 48], m('stone', 120)); ell(c, 20, 14, 14, 10, m('stone', 120));
    c.fillStyle = m('stone', 125, -0.3); c.fillRect(12, 20, 16, 1); c.fillRect(12, 24, 12, 1); c.fillRect(12, 28, 14, 1);
    poly(c, [6, 30, 12, 26, 14, 34, 8, 40], m('moss', 140)); for (let i = 0; i < 6; i++) poly(c, [3 + i * 6, 48, 5 + i * 6, 41, 7 + i * 6, 48], m('moss', 150));
  });
}
function barrel() {
  return bake(36, 44, (c, m) => {
    ell(c, 18, 22, 15, 21, m('wood', 120));
    for (let i = 0; i < 5; i++) stroke(c, [8 + i * 5, 4, 7 + i * 5.5, 40], m('wood', 120, -0.2), 1);
    for (const y of [8, 36]) { c.fillStyle = m('iron', 140); c.fillRect(3, y, 30, 3); }
    ell(c, 18, 3, 12, 3, m('wood', 150, 0.15));
  }, { round: 5 });
}
function cage() {
  return bake(56, 80, (c, m) => {
    stroke(c, [28, 0, 28, 8], m('iron', 100), 2);
    ell(c, 28, 74, 24, 5, m('iron', 110)); ell(c, 28, 12, 22, 5, m('iron', 110));
    stroke(c, [24, 60, 20, 72], m('bone', 100), 3); ell(c, 30, 64, 6, 5, m('bone', 104));                         // what is left inside
    ell(c, 28, 69, 4, 4, m('bone', 106)); ell(c, 26, 69, 1, 1, m('void', 108)); ell(c, 30, 69, 1, 1, m('void', 108));
    for (let i = 0; i < 7; i++) { const x = 6 + i * 7.3; stroke(c, [x, 12, x, 74], m('iron', 150 + (i % 2) * 6), 2); }
    c.fillStyle = m('iron', 160); c.fillRect(4, 36, 48, 2);
  }, { round: 2 });
}

function standingStone() {
  return bake(44, 96, (c, m) => {
    poly(c, [6, 96, 9, 30, 14, 10, 24, 2, 33, 8, 37, 34, 40, 96], m('stone', 120));
    stroke(c, [15, 20, 13, 60], m('stone', 122, -0.25), 1); stroke(c, [32, 40, 34, 80], m('stone', 122, -0.25), 1);
    c.lineWidth = 2; c.strokeStyle = m.e('#5ae0c8'); c.beginPath(); c.arc(23, 28, 7, 0.5, 5.6); c.stroke();           // carved, faintly lit runes
    stroke(c, [23, 42, 23, 56, 17, 50], m.e('#5ae0c8'), 2); stroke(c, [18, 64, 28, 64], m.e('#3aa898'), 2); stroke(c, [23, 64, 23, 74], m.e('#3aa898'), 2);
    for (let i = 0; i < 7; i++) poly(c, [2 + i * 6, 96, 5 + i * 6, 84 + (i % 3) * 3, 8 + i * 6, 96], m('moss', 150));
    ell(c, 12, 34, 4, 7, m('moss', 140)); ell(c, 33, 60, 4, 6, m('moss', 140));
  });
}
function hangingTree() {
  return bake(88, 112, (c, m) => {
    poly(c, [36, 112, 40, 70, 34, 44, 40, 30, 50, 34, 52, 70, 60, 112], m('wood', 120, -0.12));
    const br = (pts, w) => stroke(c, pts, m('wood', 115, -0.12), w);
    br([42, 44, 24, 28, 8, 26], 6); br([24, 28, 18, 10], 3); br([10, 26, 2, 16], 2); br([48, 40, 66, 22, 84, 20], 6); br([66, 22, 70, 4], 3); br([44, 34, 46, 6], 5); br([46, 14, 36, 2], 2); br([76, 20, 86, 8], 2);
    ell(c, 45, 56, 4, 6, m('void', 130)); poly(c, [28, 112, 38, 100, 58, 100, 70, 112], m('wood', 118, -0.15));
    stroke(c, [74, 22, 74, 52], m('bone', 140), 2); c.lineWidth = 2.5; c.strokeStyle = m('bone', 142); c.beginPath(); c.ellipse(74, 60, 5, 8, 0, 0, 7); c.stroke();
  }, { round: 4 });
}
function piano() {
  return bake(88, 60, (c, m) => {
    c.fillStyle = m('wood', 100, -0.2); c.fillRect(10, 34, 6, 26); c.fillRect(72, 34, 6, 26); c.fillRect(42, 40, 5, 20);
    poly(c, [8, 22, 18, 0, 84, 4, 80, 24], m('cloth', 105));                                                       // the raised lid
    poly(c, [2, 22, 86, 22, 84, 38, 4, 38], m('cloth', 130, 0.1)); c.fillStyle = m('gold', 132); c.fillRect(4, 22, 80, 1);
    c.fillStyle = m('wax', 150, 0.2); c.fillRect(8, 30, 72, 6); for (let i = 0; i < 17; i++) if (i % 7 !== 2 && i % 7 !== 6) { c.fillStyle = m('void', 155); c.fillRect(11 + i * 4, 30, 2, 3); }
    c.fillStyle = m('paper', 150, 0.2); c.fillRect(34, 11, 18, 11); for (const y of [13, 16, 19]) { c.fillStyle = m('void', 152); c.fillRect(36, y, 14, 1); }
    c.fillStyle = m('wax', 150); c.fillRect(14, 14, 3, 8); ell(c, 15.5, 11, 1.8, 3, m.f('#ffc060'));
  }, { round: 3 });
}
function sofa() {
  return bake(80, 48, (c, m) => {
    c.fillStyle = m('wood', 100); c.fillRect(8, 40, 5, 8); c.fillRect(67, 40, 5, 8);
    poly(c, [6, 32, 8, 8, 24, 3, 40, 6, 56, 3, 72, 8, 74, 32], m('velvet', 110)); stroke(c, [8, 8, 24, 3, 40, 6, 56, 3, 72, 8], m('gold', 114), 2);
    for (const [x, y] of [[20, 14], [32, 20], [44, 14], [56, 20], [26, 26], [50, 26]]) ell(c, x, y, 1.4, 1.4, m('gold', 118));
    c.fillStyle = m('velvet', 135, 0.1); c.fillRect(10, 27, 29, 10); c.fillRect(41, 27, 29, 10); c.fillStyle = m('velvet', 130, -0.1); c.fillRect(6, 36, 68, 6);
    ell(c, 7, 27, 7, 7, m('velvet', 150, 0.05)); ell(c, 73, 27, 7, 7, m('velvet', 150, 0.05)); c.fillStyle = m('velvet', 148); c.fillRect(2, 28, 9, 14); c.fillRect(69, 28, 9, 14);
  });
}
function grandClock() {
  return bake(40, 104, (c, m) => {
    c.fillStyle = m('wood', 100); c.fillRect(8, 34, 24, 58); c.fillStyle = m('wood', 110, 0.1); c.fillRect(4, 90, 32, 14); c.fillRect(5, 12, 30, 24);
    poly(c, [3, 13, 20, 1, 37, 13], m('wood', 115, 0.1)); ell(c, 20, 3, 2.5, 2.5, m('gold', 120));
    ell(c, 20, 24, 10, 10, m('gold', 125)); ell(c, 20, 24, 8, 8, m.e('#ffe8b0'));
    stroke(c, [20, 24, 20, 18], m('void', 140), 1.5); stroke(c, [20, 24, 24, 27], m('void', 140), 1.5); for (const [x, y] of [[20, 17], [27, 24], [20, 31], [13, 24]]) { c.fillStyle = m('void', 140); c.fillRect(x - 0.5, y - 0.5, 1, 1); }
    c.fillStyle = m('void', 115); c.fillRect(12, 40, 16, 46); stroke(c, [20, 40, 22, 70], m('gold', 125), 1.5); ell(c, 22, 73, 5, 5, m('gold', 130, 0.1));
  }, { round: 3 });
}
function organ() {
  return bake(96, 112, (c, m) => {
    c.fillStyle = m('wood', 90, -0.1); c.fillRect(4, 40, 88, 72); poly(c, [0, 42, 48, 30, 96, 42, 96, 48, 0, 48], m('wood', 95, 0.1));
    for (let i = 0; i < 11; i++) { const h = 34 + Math.abs(i - 5) * -4 + 22, x = 7 + i * 7.5; c.fillStyle = m('gold', 110 + i % 2 * 4); c.fillRect(x, 60 - h, 6, h); poly(c, [x, 60 - h, x + 3, 56 - h, x + 6, 60 - h], m('gold', 112, 0.2)); c.fillStyle = m('void', 130); c.fillRect(x + 1.5, 50, 3, 5); }
    c.fillStyle = m('wood', 130); c.fillRect(14, 66, 68, 8); c.fillRect(10, 78, 76, 8);
    c.fillStyle = m('wax', 145, 0.2); c.fillRect(18, 72, 60, 4); c.fillRect(16, 84, 64, 4); for (let i = 0; i < 14; i++) if (i % 7 !== 2 && i % 7 !== 6) { c.fillStyle = m('void', 150); c.fillRect(20 + i * 4, 72, 2, 2); c.fillRect(20 + i * 4, 84, 2, 2); }
    for (const x of [8, 86]) { c.fillStyle = m('wax', 150); c.fillRect(x, 60, 3, 8); ell(c, x + 1.5, 57, 1.8, 3, m.f('#ffb040')); }
    c.fillStyle = m('wood', 125, -0.2); c.fillRect(26, 94, 44, 14);
  }, { round: 3 });
}
function idol() {
  return bake(64, 88, (c, m) => {
    poly(c, [8, 88, 12, 68, 52, 68, 56, 88], m('stone', 100)); c.fillStyle = m('stone', 105, 0.15); c.fillRect(8, 65, 48, 5);
    ell(c, 32, 50, 19, 17, m('drowned', 120)); ell(c, 15, 60, 8, 6, m('drowned', 135)); ell(c, 49, 60, 8, 6, m('drowned', 135));     // squat body, folded legs
    ell(c, 32, 22, 15, 17, m('drowned', 140, 0.05)); poly(c, [18, 14, 6, 2, 24, 8], m('drowned', 130)); poly(c, [46, 14, 58, 2, 40, 8], m('drowned', 130));
    for (let i = 0; i < 6; i++) curve(c, [22 + i * 4, 32, 18 + i * 5, 44, 20 + i * 5 + (i % 2) * 3, 54], m('drowned', 155 + i % 2 * 5, 0.08), 3);   // tendrils over the chest
    ell(c, 25, 21, 4, 3, m.e('#e8f080')); ell(c, 39, 21, 4, 3, m.e('#e8f080')); c.fillStyle = m('void', 170); c.fillRect(24.5, 19, 1.5, 5); c.fillRect(38.5, 19, 1.5, 5);
    ell(c, 32, 10, 2.5, 2.5, m.e('#ff3a2a'));
  });
}
function boneThrone() {
  return bake(68, 100, (c, m) => {
    poly(c, [12, 74, 14, 18, 34, 6, 54, 18, 56, 74], m('void', 100));
    for (let i = 0; i < 5; i++) stroke(c, [16 + i * 9, 72, 12 + i * 11, 14 - (2 - Math.abs(i - 2)) * 5], m('bone', 110 + i % 2 * 5), 4);       // a back of long bones
    for (let i = 0; i < 4; i++) curve(c, [16, 34 + i * 9, 34, 28 + i * 9, 52, 34 + i * 9], m('bone', 120, -0.05), 2.5);
    c.fillStyle = m('velvet', 130); c.fillRect(12, 66, 44, 8); c.fillStyle = m('bone', 125); c.fillRect(8, 74, 52, 5);
    for (const x of [8, 60]) { stroke(c, [x, 56, x, 98], m('bone', 140), 5); ell(c, x, 54, 6, 6, m('bone', 150, 0.1)); ell(c, x - 2, 54, 1.4, 1.6, m('void', 160)); ell(c, x + 2, 54, 1.4, 1.6, m('void', 160)); }
    ell(c, 34, 14, 9, 9, m('bone', 150, 0.1)); c.fillStyle = m('bone', 150); c.fillRect(29, 20, 10, 6); ell(c, 30.5, 14, 2.2, 2.6, m.e('#ff3a2a')); ell(c, 37.5, 14, 2.2, 2.6, m.e('#ff3a2a'));
    for (let i = 0; i < 4; i++) ell(c, 18 + i * 11, 88, 5.5, 5, m('bone', 130 + i * 3, -0.05)); for (let i = 0; i < 4; i++) { ell(c, 16.5 + i * 11, 88, 1.2, 1.4, m('void', 150)); ell(c, 20 + i * 11, 88, 1.2, 1.4, m('void', 150)); }
  }, { round: 3 });
}

// ------------------------------------------------------------------------- set dressing (cosmetic, never blocking)
const tuft = () => bake(24, 16, (c, m) => { for (let i = 0; i < 7; i++) poly(c, [3 + i * 3, 16, 4 + i * 3 + (i % 3 - 1) * 2, 3 + (i % 3) * 3, 6 + i * 3, 16], m('moss', 120 + i)); });
const shrooms = () => bake(20, 16, (c, m) => { for (const [x, h, r] of [[5, 8, 4], [12, 11, 5], [16, 6, 3]]) { c.fillStyle = m('wax', 120); c.fillRect(x - 1, 16 - h, 2, h); ell(c, x, 16 - h, r, r * 0.6, m.e(x === 12 ? '#9affe8' : '#5ae0c8')); } }, { round: 2 });
const roots = () => bake(32, 12, (c, m) => { curve(c, [0, 10, 12, 2, 20, 9], m('wood', 120), 3); curve(c, [10, 11, 22, 4, 32, 10], m('wood', 125), 2); });
const books = () => bake(24, 14, (c, m) => { poly(c, [2, 14, 4, 8, 16, 7, 15, 14], m('velvet', 120)); poly(c, [8, 9, 18, 2, 23, 6, 13, 12], m('robe', 130)); c.fillStyle = m('wax', 135); c.fillRect(10, 8, 6, 1); });
const vase = () => bake(24, 16, (c, m) => { ell(c, 8, 12, 6, 4, m('porcelain', 120)); poly(c, [12, 14, 22, 10, 23, 14], m('porcelain', 125, -0.1)); poly(c, [14, 9, 18, 6, 20, 9], m('porcelain', 126)); });
const stubs = () => bake(16, 16, (c, m) => { for (const [x, h] of [[4, 6], [10, 9]]) { c.fillStyle = m('wax', 120); c.fillRect(x - 1, 16 - h, 3, h); ell(c, x, 14 - h, 1.2, 2, m.f('#ffb040')); } });
const skulls = () => bake(24, 16, (c, m) => { for (const [x, y] of [[6, 12], [16, 12], [11, 6]]) { ell(c, x, y, 5, 4.5, m('bone', 120 + y)); ell(c, x - 2, y, 1.2, 1.2, m('void', 140 + y)); ell(c, x + 2, y, 1.2, 1.2, m('void', 140 + y)); } });
const rubble = () => bake(24, 12, (c, m) => { for (const [x, y, r] of [[5, 9, 4], [12, 8, 5], [19, 10, 3]]) ell(c, x, y, r, r * 0.7, m('stone', 120 + x)); });
export const DRESSING = { forest: ['tuft', 'tuft', 'shrooms', 'roots'], mansion: ['books', 'vase', 'stubs'], crypt: ['skulls', 'rubble', 'bones', 'stubs'] };

/** Pick the frame for an enemy's animation state. a: { hurt, atk, die (0..1, 1 = corpse), walking, heal, raise }, t: ms. */
export function enemyFrame(spr, a, t, phase = 0) {
  const F = spr.frames; if (!F) return spr.img;
  if (a.die > 0 || a.dead) { const d = F.death; return d[Math.min(d.length - 1, Math.floor((a.die || 1) * d.length))]; }
  if (a.hurt > 0) return F.hurt[0];
  if (a.summon > 0 && F.summon) return F.summon[0];
  if (a.atk > 0) { const k = F.attack; return a.atk > 0.6 ? k[0] : k[Math.min(k.length - 1, 1 + (a.atk < 0.25 && k.length > 2 ? 1 : 0))]; }
  if (a.walking) return F.walk[((t / 90) | 0) & 3];
  return F.idle[(((t + phase * 137) / 520) | 0) & 1];
}

/** Build every sprite. Called once at start-up; the rest of the enemy frames finish in the background. */
export function buildSprites() {
  const jobs = [];
  const enemy = (look, h) => { const r = bakeEnemyFirst(look); jobs.push(...r.jobs); return { img: r.img, h, frames: r.frames, eye: ROLE_EYE[r.role], w: r.img.w }; };
  const SPR = {
    ghoul: enemy('ghoul', 0.86), hound: enemy('hound', 0.6), cultist: enemy('cultist', 0.92),
    shade: enemy('shade', 0.95), servant: enemy('servant', 0.92), drowned: enemy('drowned', 0.94),
    mass: enemy('mass', 0.72), priest: enemy('priest', 0.98),
    stag: enemy('stag', 1.36), widow: enemy('widow', 1.34), waiter: enemy('waiter', 1.7),
    chest: { img: chest(false), h: 0.42 }, chestOpen: { img: chest(true), h: 0.42 },
    keyBrass: { img: key('gold'), h: 0.2 }, keyBone: { img: key('bone'), h: 0.2 },
    bullets: { img: ammo(), h: 0.28 }, shells: { img: shells(), h: 0.26 },
    shotgun: { img: longGun(true), h: 0.22 }, rifle: { img: longGun(false), h: 0.22 },
    banish: { img: page('#a0ff90'), h: 0.3 }, flame: { img: page('#ff5020'), h: 0.3 }, leech: { img: page('#ff2040'), h: 0.3 }, dread: { img: page('#a060ff'), h: 0.3 },
    medkit: { img: medkit(), h: 0.28 }, cartridges: { img: cartridges(), h: 0.28 },
    grave: { img: grave(), h: 0.55 }, stump: { img: stump(), h: 0.6 }, bones: { img: bones(), h: 0.25 },
    candles: { img: candles(), h: 0.75, light: [1.0, 0.6, 0.25] }, armchair: { img: armchair(), h: 0.5 }, clock: { img: clock(), h: 0.8 },
    brazier: { img: brazier(), h: 0.7, light: [1.1, 0.5, 0.18] }, lamp: { img: lamp(), h: 0.8, light: [0.9, 0.62, 0.3] },
    // solid props placed by the level designer (blocking, see-through)
    log: { img: log(), h: 0.3, prop: 1 }, table: { img: table(), h: 0.45, prop: 1 }, sarcophagus: { img: sarcophagus(), h: 0.5, prop: 1 },
    statue: { img: statue(), h: 1.15, prop: 1 }, bookcase: { img: bookcase(), h: 1.0, prop: 1 }, pew: { img: pew(), h: 0.45, prop: 1 },
    altar: { img: altar(), h: 0.55, prop: 1, light: [1.0, 0.45, 0.2], lightR: 3.5 }, tombstone: { img: tombstone(), h: 0.6, prop: 1 },
    barrel: { img: barrel(), h: 0.5, prop: 1 }, cage: { img: cage(), h: 0.95, prop: 1 },
    headstone: { img: tombstone(), h: 0.6, prop: 1 }, standing_stone: { img: standingStone(), h: 1.1, prop: 1, light: [0.15, 0.5, 0.45], lightR: 2.5 },
    hanging_tree: { img: hangingTree(), h: 1.4, prop: 1 }, piano: { img: piano(), h: 0.62, prop: 1 }, sofa: { img: sofa(), h: 0.46, prop: 1 },
    grand_clock: { img: grandClock(), h: 1.0, prop: 1 }, organ: { img: organ(), h: 1.1, prop: 1, light: [0.9, 0.5, 0.2], lightR: 3 },
    idol: { img: idol(), h: 0.8, prop: 1 }, bone_throne: { img: boneThrone(), h: 0.95, prop: 1 },
    // cosmetic set dressing (realm.js scatters it with an art RNG)
    tuft: { img: tuft(), h: 0.14 }, shrooms: { img: shrooms(), h: 0.14 }, roots: { img: roots(), h: 0.09 }, books: { img: books(), h: 0.11 }, vase: { img: vase(), h: 0.12 },
    stubs: { img: stubs(), h: 0.13 }, skulls: { img: skulls(), h: 0.13 }, rubble: { img: rubble(), h: 0.09 },
  };
  // finish the enemy frames in small slices so start-up stays fast
  const step = () => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < 8) jobs.shift()(); if (jobs.length) setTimeout(step, 0); };
  setTimeout(step, 30);
  Object.defineProperty(SPR, 'pending', { get: () => jobs.length });                 // frames still to bake
  Object.defineProperty(SPR, 'finish', { value: () => { while (jobs.length) jobs.shift()(); } });
  return SPR;
}
