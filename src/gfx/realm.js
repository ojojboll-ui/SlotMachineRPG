// Everything the renderer needs for one realm, built once when the realm is entered: textures, the look (fog,
// ambient, rim colour; art-direction.md §3.2), light maps (static and flickering), the floor image per room and the
// stain layer that blood and ichor particles write into.

import { T, isDoorTile } from '../world/maze.js';
import { buildLightMap, wallLights } from './raycast.js';
import { realmTextures } from './textures.js';
import { hex, artRng } from './paint.js';
import { DRESSING } from './sprites.js';

/** Per-realm look. fog = colour at the horizon, fog2 = at the top and bottom of the view. */
export const LOOK = {
  forest:  { fog: [34, 28, 74], fog2: [16, 12, 38], fogDist: 9, ambient: [0.46, 0.46, 0.66], rim: [138, 176, 255], floorLight: 0.16, ichor: '#6aff3a', exitLight: [1.1, 0.15, 0.1] },
  mansion: { fog: [46, 16, 32], fog2: [20, 6, 14], fogDist: 8, ambient: [0.40, 0.29, 0.34], rim: [106, 224, 255], floorLight: 0.16, ichor: '#6ae0ff', exitLight: [1.1, 0.35, 0.12] },
  crypt:   { fog: [16, 34, 36], fog2: [6, 12, 14], fogDist: 7, ambient: [0.30, 0.34, 0.34], rim: [255, 176, 96], floorLight: 0.16, ichor: '#ff9a3a', exitLight: [1.1, 0.15, 0.1] },
};
export const LANTERN = [0.95, 0.76, 0.52], LANTERN_R = 7.0;

// multiplied into the floor texel (so the floor pattern shows through)
const STAIN_PAL = ['#ffffff', '#c03030', '#902028', '#701820', '#60c050', '#60a0e0', '#e09040', '#9060c0'];

/**
 * Build the graphics of a realm.
 * SPR: the sprite table (decor/props with `light` add light sources). Returns RG, to spread into view.render().
 */
export function buildRealmGfx(L, realmId, SPR) {
  const t0 = performance.now();
  const look = LOOK[realmId] || LOOK.crypt;
  const tex = realmTextures(realmId);
  const sources = [];
  const add = (list, flick) => { for (const d of list || []) { const s = SPR[d.kind]; if (s && s.light) sources.push({ x: d.x + 0.5, y: d.y + 0.5, c: s.light, r: s.lightR || 4.5, flicker: flick && s.flicker !== false }); } };
  add(L.decos, true); add(L.props, true);
  sources.push({ x: L.exit.x + 0.5, y: L.exit.y + 0.5, c: look.exitLight, r: 3, tile: [L.exit.x, L.exit.y] });
  for (const s of wallLights(L, tex)) sources.push(s);
  const opaque = (x, y) => { if (x < 0 || y < 0 || x >= L.w || y >= L.h) return true; const t = L.tiles[y * L.w + x]; return t === T.WALL || t === T.EXIT || isDoorTile(t); };
  const { lm, lmF, lmS } = buildLightMap(L, sources, opaque);
  // a floor image per room (a cosmetic hash of the room id), the first one for corridors and doorways
  const nf = (tex.floors || [tex.floor]).length, floorMap = new Uint8Array(L.w * L.h);
  if (L.roomOf && nf > 1) for (let i = 0; i < floorMap.length; i++) { const r = L.roomOf[i]; floorMap[i] = r < 0 ? 0 : ((r * 2654435761) >>> 0) % nf; }
  const stains = { s: 16, data: new Uint8Array(L.w * 16 * L.h * 16), pal: Uint32Array.from(STAIN_PAL, c => hex(c)), w: L.w, h: L.h };
  // cosmetic set dressing, placed with an art RNG from the level shape (never the game RNG)
  const dressing = [], rr = artRng(L.w * 7919 + L.h * 104729 + (L.exit.x << 8) + L.exit.y), kinds = DRESSING[realmId] || [];
  const busy = new Set(); for (const o of [...L.enemies, ...L.chests, ...L.pickups, ...(L.props || []), ...L.decos]) busy.add(o.y * L.w + o.x);
  busy.add(L.start.y * L.w + L.start.x);
  for (const r of L.rooms || []) {
    const n = 3 + ((rr() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const x = r.x0 + ((rr() * (r.x1 - r.x0 + 1)) | 0), y = r.y0 + ((rr() * (r.y1 - r.y0 + 1)) | 0), i = y * L.w + x;
      if (busy.has(i) || L.tiles[i] !== T.FLOOR) continue;
      const kind = kinds[(rr() * kinds.length) | 0]; if (!SPR[kind]) continue;
      dressing.push({ x: x + 0.2 + rr() * 0.6, y: y + 0.2 + rr() * 0.6, img: SPR[kind].img, h: SPR[kind].h, fogK: 1, shadow: 0, flip: rr() < 0.5 });
    }
  }
  return { dressing, ms: performance.now() - t0, tex, lm, lmF, lmS, floorMap, stains, look, ambient: look.ambient, fog: look.fog, fog2: look.fog2, fogDist: look.fogDist, rim: look.rim, floorLight: look.floorLight, lantern: LANTERN, lanternR: LANTERN_R };
}

/** Stain palette indices for particles.js. */
export const STAIN = { blood: 1, bloodDark: 2, gore: 3, ichorGreen: 4, ichorBlue: 5, ichorAmber: 6, ichorViolet: 7 };
