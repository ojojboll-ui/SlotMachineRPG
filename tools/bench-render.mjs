// Frame-cost benchmark of the raycaster (node tools/bench-render.mjs). Renders 240 x 214 views of each realm of
// a fixed run, with every enemy as a 96 x 96 sprite (rim texels, emissive eyes), blob shadows, dynamic lights and
// (when particles.js is present) 384 live particles. Prints ms/frame per realm; budget is 4.0 ms on a desktop CPU.
import { createView } from '../src/gfx/raycast.js';
import { buildRealmGfx } from '../src/gfx/realm.js';
import { skyPanorama } from '../src/gfx/textures.js';
import { image, rgb } from '../src/gfx/paint.js';
import { newRun, enterRealm } from '../src/world/game.js';
let P = null; try { P = await import('../src/gfx/particles.js'); } catch { /* not there yet */ }

const fake = (w, h) => {   // an egg shape with a rim and two emissive eyes
  const im = image(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - w / 2) / (w * 0.35), dy = (y - h * 0.55) / (h * 0.45), q = dx * dx + dy * dy;
    if (q < 1) im.data[y * w + x] = q > 0.85 && dx > 0 ? rgb(120, 130, 110, 253) : rgb(90 + (x & 15), 100, 80);
  }
  for (const ex of [w * 0.42, w * 0.58]) for (let k = 0; k < 9; k++) im.data[((h * 0.3) | 0) * w + ((ex | 0) + (k % 3)) + ((k / 3) | 0) * w] = rgb(255, 60, 40, 254);
  return im;
};
const ENEMY = fake(96, 96), SKY = skyPanorama(), N = +(process.argv[2] || 200);
const all = [];
for (const [realm, id] of [[0, 'forest'], [1, 'mansion'], [2, 'crypt']]) {
  const run = newRun(12345); run.realm = realm; enterRealm(run); const L = run.level;
  const RG = buildRealmGfx(L, id, {});
  const V = createView(240, 214);
  const parts = P ? P.createParticles() : null;
  if (parts) { parts.setRealm(RG, id); for (let i = 0; i < 400; i++) parts.spawn(['blood', 'sparks', 'smoke', 'flame', 'motes'][i % 5], L.player.x + 0.5 + Math.cos(i) * 2, L.player.y + 0.5 + Math.sin(i) * 2, { n: 1, life: 1e9 }); }
  const sprites = L.enemies.map(e => ({ x: e.x + 0.5, y: e.y + 0.5, img: ENEMY, h: 0.9, minLight: 0.55, fogK: 0.35, bright: 0.5 }));
  const cam = { x: L.player.x + 0.5, y: L.player.y + 0.5, ang: 0, bob: 0 };
  const s = { L, ...RG, sky: id === 'forest' ? SKY : null, cam, sprites, doorAnim: () => 0, dyn: [{ x: cam.x, y: cam.y, r: 4, c: [1.2, 1.0, 0.6] }], particles: parts, time: 0 };
  for (let i = 0; i < 30; i++) V.render(s);
  const t0 = performance.now();
  for (let i = 0; i < N; i++) { cam.ang = i * 0.031; s.time = i * 16; V.render(s); }
  const ms = (performance.now() - t0) / N; all.push(ms);
  console.log(`${id.padEnd(8)} ${ms.toFixed(2)} ms/frame  (${L.enemies.length} enemy sprites${parts ? ', ' + parts.count() + ' particles' : ''})`);
}
console.log(`mean     ${(all.reduce((a, b) => a + b) / all.length).toFixed(2)} ms/frame  budget 4.0`);
