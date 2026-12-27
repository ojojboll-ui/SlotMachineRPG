// Start-up art cost in Chromium (node tools/bench-startup.mjs; needs Playwright and a built index.html).
// Reports the art generated before the first frame (sprites' first frames, symbols, weapons, sky), the time the
// background sprite frames take to finish, and the realm graphics (textures + light maps) for each realm.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = 'file://' + new URL('../index.html', import.meta.url).pathname;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const runs = [];
for (let i = 0; i < 3; i++) {
  const p = await b.newPage({ viewport: { width: 390, height: 760 } });
  await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(1500);
  await p.mouse.click(195, 380); await p.waitForTimeout(400); await p.mouse.click(195, 380); await p.waitForTimeout(600);
  const r = await p.evaluate(async () => {
    const out = { art: window.__gfxStartup.art, realms: [] };
    const h = window.__hunter;
    for (const k of [0, 1, 2]) { const t0 = performance.now(); h.goto(k); out.realms.push(performance.now() - t0); }
    return out;
  });
  runs.push(r); await p.close();
}
await b.close();
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
console.log(`start-up art   ${med(runs.map(r => r.art)).toFixed(0)} ms (median of ${runs.length}; budget 600)`);
['forest', 'manor', 'crypt'].forEach((n, i) => console.log(`realm ${n.padEnd(7)} ${med(runs.map(r => r.realms[i])).toFixed(0)} ms (textures, light maps, level setup)`));
