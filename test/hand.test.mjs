import test from 'node:test';
import assert from 'node:assert/strict';
import { skeleton, FINGERS, LIMITS, THUMB_LIMITS } from '../src/gfx/hand.js';
import { POSES } from '../src/gfx/weapons.js';

const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), len = a => Math.hypot(...a);

test('every weapon is held by a human hand: four fingers and a thumb that bend only toward the palm', () => {
  for (const [name, pose] of Object.entries(POSES)) {
    const K = skeleton(pose);
    assert.equal(K.fingers.length, 4, name); assert.equal(pose.fingers.length, 4, name); assert.equal(K.thumb.pts.length, 4, name);
    pose.fingers.forEach((f, i) => f.forEach((a, j) => assert.ok(a >= LIMITS[j][0] && a <= LIMITS[j][1], `${name} ${FINGERS[i].name} joint ${j}: ${a}`)));
    pose.thumb.bend.forEach((a, j) => assert.ok(a >= THUMB_LIMITS[j][0] && a <= THUMB_LIMITS[j][1], `${name} thumb`));
    for (const F of K.fingers) {
      const seg = [0, 1, 2].map(j => sub(F.pts[j + 1], F.pts[j]));
      seg.forEach((s, j) => assert.ok(Math.abs(len(s) - F.len[j]) < 1e-6, 'bones keep their length'));
      // the turn from one bone to the next is always toward the palm
      const ang = seg.map(s => Math.atan2(dot(s, K.n), dot(s, K.f))).map((a, j, A) => (j && a < A[0] - 0.01 ? a + Math.PI * 2 : a));
      assert.ok(ang[1] >= ang[0] - 1e-6 && ang[2] >= ang[1] - 1e-6, `${name} ${F.name} bends one way`);
    }
    // fingers keep their order across the hand, index beside the thumb
    const side = K.fingers.map(F => dot(sub(F.pts[0], pose.wrist), K.s));
    for (let i = 1; i < 4; i++) assert.ok(side[i] < side[i - 1], `${name} finger order`);
    assert.ok(dot(sub(K.thumb.pts[1], pose.wrist), K.s) > 0, `${name} thumb on the index side`);
  }
});
