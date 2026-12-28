// Level generation: rooms, not corridors. The map is cut by binary space partition into a few big rooms (and some
// neighbours are merged into halls with pillars or trees left standing in the old wall). Rooms are joined through
// doorways: first along a random spanning tree, so every room is reachable, then with extra doorways for loops. The
// tree path from the start room to the guardian's room is the spine; two locked doorways on it cut the level into
// three zones, and each zone holds the key to the next. Loops are only ever opened inside one zone, so the locks
// always gate progress.
//
// Every room then gets an archetype (arena, gallery, vault, ambush, ...; see levels-data.js), cover (pillars and
// solid props), an encounter composed from templates so a group mixes roles and never shares one weakness, placed
// by post (front near the entry, back at the far side behind cover, flank out of sight, guard by the loot), and loot
// that sits behind the enemies. Chests and props block movement and are never allowed to cut the level.
// Uses the meta RNG only: nothing here can see or touch the slot machine.

import { ENEMIES } from './data.js';
import { THREAT, ARCHETYPES, ENCOUNTERS, ZONE_MULT, KEY_VAULT_MULT, FIRST_SKIRMISH_BUDGET, MINOR, ANTE_SUPPLY, levelParams } from './levels-data.js';

export const T = { FLOOR: 0, WALL: 1, DOOR: 2, LOCK_BRASS: 3, LOCK_BONE: 4, EXIT: 5 };
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];   // east, south, west, north
const DIRS8 = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

export const isDoorTile = t => t === T.DOOR || t === T.LOCK_BRASS || t === T.LOCK_BONE;

/** BFS distances over walkable tiles. block(x, y, t) may veto a tile. */
export function bfs(map, sx, sy, block) {
  const { w, h, tiles } = map, dist = new Int32Array(w * h).fill(-1), prev = new Int32Array(w * h).fill(-1);
  const q = [sy * w + sx]; dist[q[0]] = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi], x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx, t = tiles[j];
      if (dist[j] >= 0 || t === T.WALL || t === T.EXIT || (block && block(nx, ny, t))) continue;
      dist[j] = dist[i] + 1; prev[j] = i; q.push(j);
    }
  }
  return { dist, prev };
}

/**
 * Walk the tiles that the straight line between two tile centres crosses, ends excluded: exactly what the eye (and the
 * raycaster) meets. visit(x, y) and corner(x1, y1, x2, y2), called where the line passes exactly between two tiles that
 * touch at a corner, return true to stop. Returns false when stopped.
 */
export function gridLine(ax, ay, bx, by, visit, corner) {
  const nx = Math.abs(bx - ax), ny = Math.abs(by - ay), sx = Math.sign(bx - ax), sy = Math.sign(by - ay);
  let x = ax, y = ay, i = 0, j = 0;
  while (i < nx || j < ny) {
    const d = (1 + 2 * i) * ny - (1 + 2 * j) * nx;
    if (d === 0) { if (corner && corner(x + sx, y, x, y + sy)) return false; x += sx; y += sy; i++; j++; }
    else if (d < 0) { x += sx; i++; } else { y += sy; j++; }
    if ((x !== bx || y !== by) && visit(x, y)) return false;
  }
  return true;
}

/** Line of sight between two tiles, ends excluded. No peeking through the crack where two walls touch corner to corner. */
export const sightLine = (opaque, ax, ay, bx, by) => gridLine(ax, ay, bx, by, opaque, (x1, y1, x2, y2) => opaque(x1, y1) && opaque(x2, y2));

/** Would a hunter at (px, py) facing dir see tile (tx, ty)? The same cone as game.js inView. */
export function seesFrom(opaque, px, py, dir, tx, ty, max = 10) {
  const [fx, fy] = DIRS[dir], dx = tx - px, dy = ty - py;
  const fwd = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
  if (fwd <= 0 || side > fwd || Math.max(Math.abs(dx), Math.abs(dy)) > max) return false;
  return sightLine(opaque, px, py, tx, ty);
}

const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const roleOf = type => ENEMIES[type].role || 'melee';
const isBack = type => { const r = ENEMIES[type].role; return r === 'ranged' || r === 'heal'; };

/** Does every member of the group share one weakness? (true is bad) */
export function sharedWeakness(types) {
  if (!types.length) return null;
  for (const k of ENEMIES[types[0]].weak || []) if (types.every(t => (ENEMIES[t].weak || []).includes(k))) return k;
  return null;
}

export function generate(realm, rng, tries = 0) {
  const P = levelParams(realm);
  // A level should hold both a gallery and an ambush; try a few layouts for one that does, else keep the best.
  let best = null, bestScore = -1, found = 0, extra = 0;
  for (let attempt = tries; ; attempt++) {
    const L = attemptLevel(realm, P, rng, best ? 0 : attempt >= 150 ? (attempt >= 300 ? 2 : 1) : 0);
    if (best && ++extra > 8 * (P.varietyTries ?? 4)) return best;
    if (!L) continue;
    const score = (L.rooms.some(r => r.kind === 'gallery') ? 1 : 0) + (L.rooms.some(r => r.kind === 'ambush') ? 1 : 0);
    if (score > bestScore) { best = L; bestScore = score; }
    if (bestScore === 2 || ++found > (P.varietyTries ?? 4)) return best;
  }
}

function attemptLevel(realm, P, rng, relax) {
  const w = P.size, h = P.size, N = w * h;
  const tiles = new Uint8Array(N).fill(T.WALL);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? T.WALL : tiles[y * w + x]);
  const set = (x, y, t) => { tiles[y * w + x] = t; };
  const map = { w, h, tiles, at, set };
  const XY = i => ({ x: i % w, y: (i / w) | 0 });

  // 1. binary space partition into few, big rooms. A region's border rows are walls shared with its neighbours.
  const rects = [];
  const split = (x0, y0, x1, y1, depth) => {
    const iw = x1 - x0 - 1, ih = y1 - y0 - 1, big = Math.max(iw, ih);
    const leaf = () => rects.push({ x0: x0 + 1, y0: y0 + 1, x1: x1 - 1, y1: y1 - 1 });
    const stop = big <= P.roomMax && (iw * ih <= 30 || rng.int(100) < 30 + depth * 10);
    if (stop || (iw < 9 && ih < 9)) return leaf();
    const vertical = iw > ih ? true : ih > iw ? false : rng.int(2) === 0;
    const len = vertical ? iw : ih;
    if (len < 9) return leaf();
    const cut = 5 + rng.int(len - 9 + 1);            // both sides keep at least 4 interior tiles
    if (vertical) { split(x0, y0, x0 + cut, y1, depth + 1); split(x0 + cut, y0, x1, y1, depth + 1); }
    else { split(x0, y0, x1, y0 + cut, depth + 1); split(x0, y0 + cut, x1, y1, depth + 1); }
  };
  split(0, 0, w - 1, h - 1, 0);
  let roomOf = new Int16Array(N).fill(-1);
  rects.forEach((r, id) => { for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { set(x, y, T.FLOOR); roomOf[y * w + x] = id; } });
  let rooms = rects.map((r, id) => ({ id, rects: [r], area: (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) }));
  const pillars = new Set();

  // 2. halls: merge a few neighbours that share a long wall, leaving trees, a colonnade or an arch in it
  {
    const shared = new Map();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (at(x, y) !== T.WALL) continue;
      for (const [a, b] of [[roomOf[y * w + x - 1], roomOf[y * w + x + 1]], [roomOf[(y - 1) * w + x], roomOf[(y + 1) * w + x]]]) {
        if (a < 0 || b < 0 || a === b) continue;
        const k = Math.min(a, b) + ',' + Math.max(a, b);
        (shared.get(k) || shared.set(k, []).get(k)).push(y * w + x);
      }
    }
    const merged = new Set(); let merges = 0;
    const merge = (a, b, line) => {
      line.sort((p, q) => p - q);
      const n = line.length, keep = new Set();
      if (P.mergePattern === 'colonnade') for (let i = 0; i < n; i += 2) keep.add(i);
      else if (P.mergePattern === 'arch') { keep.add(0); keep.add(n - 1); }
      else { keep.add(1 + rng.int(n - 2)); if (n >= 6) keep.add(1 + rng.int(n - 2)); }
      line.forEach((t, i) => { if (keep.has(i)) { if (i > 0 && i < n - 1) pillars.add(t); return; } tiles[t] = T.FLOOR; roomOf[t] = a; });
      for (let i = 0; i < N; i++) if (roomOf[i] === b) roomOf[i] = a;
      rooms[a].rects.push(...rooms[b].rects); rooms[a].merged = true; rooms[b].dead = true;
      rooms[a].area += rooms[b].area; merged.add(a); merged.add(b); merges++;
    };
    const pairs = rng.shuffle([...shared.entries()]).map(([k, line]) => { const [a, b] = k.split(',').map(Number); return { a, b, line }; });
    for (const { a, b, line } of pairs) {
      if (merges >= P.maxMerges || merged.has(a) || merged.has(b) || line.length < 4) continue;
      if (rooms[a].area + rooms[b].area + line.length > P.mergeMaxArea || rng.int(100) >= P.merge) continue;
      merge(a, b, line);
    }
    // too many rooms for the realm: merge the smallest neighbours until it fits
    for (const { a, b, line } of pairs.slice().sort((p, q) => rooms[p.a].area + rooms[p.b].area - rooms[q.a].area - rooms[q.b].area)) {
      if (rooms.filter(r => !r.dead).length <= P.maxRooms) break;
      if (merged.has(a) || merged.has(b) || line.length < 4 || rooms[a].area + rooms[b].area + line.length > P.mergeMaxArea + 8) continue;
      merge(a, b, line);
    }
    const remap = new Int16Array(rooms.length).fill(-1);
    rooms = rooms.filter(r => !r.dead); rooms.forEach((r, i) => { remap[r.id] = i; r.id = i; });
    for (let i = 0; i < N; i++) if (roomOf[i] >= 0) roomOf[i] = remap[roomOf[i]];
  }
  const tilesOf = rooms.map(() => []);
  for (let i = 0; i < N; i++) if (roomOf[i] >= 0) tilesOf[roomOf[i]].push(i);
  for (const r of rooms) shape(r);
  function shape(r, keepArea) {
    const ts = tilesOf[r.id].filter(i => tiles[i] !== T.WALL);
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (const i of ts) { const { x, y } = XY(i); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    Object.assign(r, { x0, y0, x1, y1, bw: x1 - x0 + 1, bh: y1 - y0 + 1 }); if (!keepArea) r.area = ts.length;
    r.short = Math.min(r.bw, r.bh); r.long = Math.max(r.bw, r.bh);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    let best = ts[0], bd = 1e9;
    for (const i of ts) { const { x, y } = XY(i), d = Math.abs(x - mx) + Math.abs(y - my); if (d < bd) { bd = d; best = i; } }
    r.cx = best % w; r.cy = (best / w) | 0;
  }

  // 3. which rooms touch, and through which wall tiles a doorway could join them
  const links = new Map();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (at(x, y) !== T.WALL) continue;
    for (const [a, b] of [[roomOf[y * w + x - 1], roomOf[y * w + x + 1]], [roomOf[(y - 1) * w + x], roomOf[(y + 1) * w + x]]]) {
      if (a < 0 || b < 0 || a === b) continue;
      const k = a < b ? a + ',' + b : b + ',' + a;
      (links.get(k) || links.set(k, []).get(k)).push(y * w + x);
    }
  }
  const edges = [...links.entries()].map(([k, t]) => { const [a, b] = k.split(',').map(Number); return { a, b, tiles: t.sort((p, q) => p - q) }; });
  const doorway = e => { const mid = e.tiles.slice(1, -1); return rng.pick(mid.length ? mid : e.tiles); };
  const other = (e, r) => (e.a === r ? e.b : e.a);

  // 4. a random spanning tree over the rooms
  const parent = rooms.map((_, i) => i), find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const tree = [], adj = rooms.map(() => []);
  for (const e of rng.shuffle(edges.slice())) {
    const ra = find(e.a), rb = find(e.b); if (ra === rb) continue;
    parent[ra] = rb; e.door = doorway(e); e.tree = true; tree.push(e); adj[e.a].push(e); adj[e.b].push(e);
  }
  if (tree.length !== rooms.length - 1) return null;

  // 5. plan: a small start room, the guardian's big room farthest along the tree, two locks on the spine so that
  // every zone holds at least two rooms of its own, the room before the guardian in the last zone, a dead end in
  // zones 0 and 1 for the key.
  const bossMin = relax >= 2 ? 12 : relax ? P.bossMin - 8 : P.bossMin;
  const minSpine = relax >= 2 ? 3 : 4, minZone = relax >= 2 ? 1 : 2;
  const smalls = rng.shuffle(rooms.filter(r => r.area <= 20));
  const starts = smalls.length ? smalls : rooms.slice().sort((a, b) => a.area - b.area).slice(0, 3);
  let plan = null;
  for (const startRoom of starts) {
    const depth = new Int32Array(rooms.length).fill(-1), via = new Array(rooms.length).fill(null);
    const order = [startRoom.id]; depth[startRoom.id] = 0;
    for (let i = 0; i < order.length; i++) for (const e of adj[order[i]]) { const o = other(e, order[i]); if (depth[o] < 0) { depth[o] = depth[order[i]] + 1; via[o] = e; order.push(o); } }
    let bossRoom = null;
    for (const r of rooms) if (r !== startRoom && r.area >= bossMin && (!bossRoom || depth[r.id] * 100 + r.area > depth[bossRoom.id] * 100 + bossRoom.area)) bossRoom = r;
    if (!bossRoom) continue;
    const spine = []; for (let r = bossRoom.id; via[r]; r = other(via[r], r)) spine.unshift(via[r]);
    if (spine.length + 1 < minSpine) continue;
    const spineRooms = [startRoom.id]; for (const e of spine) spineRooms.push(other(e, spineRooms[spineRooms.length - 1]));
    const n = spine.length, leafOf = r => adj[r].length === 1 && r !== startRoom.id && r !== bossRoom.id && depth[r] >= 2;
    let best = null;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (!relax && j > n - 2) continue;       // the ante (room before the boss) stays in zone 2
      const z = zonesFor(spine[i], spine[j], startRoom.id, spineRooms[i + 1], spineRooms[j + 1]);
      const own = [0, 0, 0], leaves = [0, 0, 0];
      for (const r of rooms) { if (r === startRoom || r === bossRoom) continue; own[z[r.id]]++; if (leafOf(r.id)) leaves[z[r.id]]++; }
      if (own.some(c => c < minZone)) continue;
      if (!relax && (!leaves[0] || !leaves[1])) continue;
      const score = Math.abs(i - 0.3 * n) + Math.abs(j - 0.66 * n);
      if (!best || score < best.score) best = { score, i, j, z };
    }
    if (best) { plan = { startRoom, bossRoom, depth, spine, spineRooms, lock1: spine[best.i], lock2: spine[best.j], zoneOfRoom: best.z }; break; }
  }
  if (!plan) return null;
  function zonesFor(l1, l2, s, e1, e2) {
    const z = new Int8Array(rooms.length).fill(-1);
    const fill = (st, zz) => { const q = [st]; z[st] = zz; for (let i = 0; i < q.length; i++) for (const e of adj[q[i]]) { if (e === l1 || e === l2) continue; const o = other(e, q[i]); if (z[o] < 0) { z[o] = zz; q.push(o); } } };
    fill(s, 0); fill(e1, 1); fill(e2, 2);
    return z;
  }
  const { startRoom, bossRoom, spine, spineRooms, lock1, lock2, zoneOfRoom } = plan;
  for (const e of tree) tiles[e.door] = T.FLOOR;
  tiles[lock1.door] = T.LOCK_BRASS; tiles[lock2.door] = T.LOCK_BONE;
  const onSpine = new Set(spineRooms);
  const anteRoom = rooms[spineRooms[spineRooms.length - 2]] !== startRoom ? rooms[spineRooms[spineRooms.length - 2]] : null;
  const start = { x: startRoom.cx, y: startRoom.cy };

  // 6. the key vaults: the dead end of zones 0 and 1 farthest from the start (so the lock is usually seen first)
  const d0 = bfs(map, start.x, start.y).dist;
  const opaqueStart = (x, y) => tiles[y * w + x] !== T.FLOOR;
  const keyVault = [null, null];
  for (const z of [0, 1]) {
    const inZ = rooms.filter(r => zoneOfRoom[r.id] === z && r !== startRoom && r !== bossRoom);
    const leaves = inZ.filter(r => adj[r.id].length === 1 && plan.depth[r.id] >= 2), off = inZ.filter(r => !onSpine.has(r.id));
    // the guards need room out of the start's reach and sight
    const safeTiles = r => tilesOf[r.id].filter(i => d0[i] > 6 && !sightLine(opaqueStart, start.x, start.y, i % w, (i / w) | 0)).length;
    let pool = leaves.length ? leaves : off.length ? off : inZ.length ? inZ : rooms.filter(r => zoneOfRoom[r.id] === z);
    if (pool.some(r => safeTiles(r) >= 8)) pool = pool.filter(r => safeTiles(r) >= 8);
    keyVault[z] = pool.slice().sort((a, b) => d0[b.cy * w + b.cx] - d0[a.cy * w + a.cx])[0];
  }
  const isKeyVault = r => r === keyVault[0] || r === keyVault[1];

  // 7. loops: extra doorways between rooms of the same zone (never into a key vault)
  for (const e of edges) {
    if (e.door !== undefined || zoneOfRoom[e.a] !== zoneOfRoom[e.b] || isKeyVault(rooms[e.a]) || isKeyVault(rooms[e.b]) || rng.int(100) >= P.loop) continue;
    e.door = doorway(e); tiles[e.door] = T.FLOOR; e.loop = true;
  }
  const open = edges.filter(e => e.door !== undefined), degree = rooms.map(() => 0);
  for (const e of open) { degree[e.a]++; degree[e.b]++; }
  const gadj = rooms.map(() => []); for (const e of open) { gadj[e.a].push(e); gadj[e.b].push(e); }
  // BFS order over the room graph: how deep each room is and the doorway through which it is first reached
  const rdepth = new Int32Array(rooms.length).fill(-1), entryEdge = new Array(rooms.length).fill(null);
  { const q = [startRoom.id]; rdepth[startRoom.id] = 0; for (let i = 0; i < q.length; i++) for (const e of gadj[q[i]]) { const o = other(e, q[i]); if (rdepth[o] < 0) { rdepth[o] = rdepth[q[i]] + 1; entryEdge[o] = e; q.push(o); } } }

  // 8. archetypes
  const kind = new Array(rooms.length).fill(null);
  kind[startRoom.id] = 'start'; kind[bossRoom.id] = 'boss';
  if (anteRoom && anteRoom !== startRoom) kind[anteRoom.id] = 'ante';
  for (const z of [0, 1]) if (keyVault[z] && !kind[keyVault[z].id]) kind[keyVault[z].id] = 'vault';
  const firstRoom = spineRooms[1];
  for (const z of [0, 1, 2]) {
    const inZ = rooms.filter(r => zoneOfRoom[r.id] === z && !kind[r.id]);
    const big = r => r.area >= 36 && r.short >= 5;
    let cands = inZ.filter(r => onSpine.has(r.id) && big(r) && r.id !== firstRoom);
    if (!cands.length) cands = inZ.filter(r => big(r) && r.id !== firstRoom);
    if (!cands.length) cands = inZ.filter(r => r.area >= 28 && r.id !== firstRoom);
    if (!cands.length && z < 2) cands = inZ.filter(r => r.id !== firstRoom && r.area >= 20);
    if (!cands.length && z < 2) cands = inZ.filter(r => r.area >= 20);
    if (!cands.length && z < 2) cands = inZ.filter(r => r.area >= 16);
    if (cands.length) { const r = cands.sort((a, b) => b.area - a.area)[0]; kind[r.id] = z === 2 && r.long / r.short >= 1.6 && r.long >= 7 ? 'gallery' : 'arena'; }
  }
  for (const r of rooms) if (!kind[r.id] && degree[r.id] === 1) kind[r.id] = r.area <= 24 ? 'vault' : 'ambush';
  for (const r of rooms) if (!kind[r.id] && r.long >= 7 && r.long / r.short >= 1.8) kind[r.id] = 'gallery';
  for (const r of rooms) if (!kind[r.id] && (r.short <= 2 || r.area <= 10)) kind[r.id] = 'choke';
  for (const z of [0, 1, 2]) {
    let alt = 0;
    for (const r of rooms.filter(r => zoneOfRoom[r.id] === z && !kind[r.id]).sort((a, b) => rdepth[a.id] - rdepth[b.id])) kind[r.id] = r.id === firstRoom ? 'skirmish' : (alt++ % 2 === (z === 0 ? 0 : 1)) ? 'skirmish' : 'ambush';
  }
  if (!kind.includes('gallery')) {   // at least one gallery: the most elongated ordinary room
    const ok = r => r.id !== firstRoom && r.long >= 6 && (kind[r.id] === 'skirmish' || kind[r.id] === 'ambush' || (kind[r.id] === 'arena' && r.zone === 2));
    const g = rooms.filter(ok).sort((a, b) => b.long / b.short - a.long / a.short)[0];
    if (g && (g.long / g.short >= 1.25 || kind[g.id] !== 'arena')) kind[g.id] = 'gallery';
  }
  if (!kind.includes('ambush')) {   // at least one ambush: a skirmish, else the last zone's big room, with 2+ doorways
    const a = rooms.filter(r => kind[r.id] === 'skirmish' && r.id !== firstRoom && degree[r.id] >= 2)[0]
      || rooms.filter(r => kind[r.id] === 'arena' && r.zone === 2 && degree[r.id] >= 2)[0];
    if (a) kind[a.id] = 'ambush';
  }
  // pacing: the spine room right after an arena is a calm beat when it would only be a skirmish or an ambush
  for (let k = 1; k + 1 < spineRooms.length; k++) {
    const r = spineRooms[k], nx = spineRooms[k + 1];
    if (kind[r] === 'arena' && (kind[nx] === 'skirmish' || kind[nx] === 'ambush') && nx !== firstRoom) kind[nx] = 'rest';
  }
  const labelsUsed = new Set();
  function relabel(r) {
    const names = (P.labels && P.labels[r.kind]) || [];
    const free = names.filter(n => !labelsUsed.has(n)); r.label = free.length ? rng.pick(free) : names.length ? rng.pick(names) : r.kind;
    labelsUsed.add(r.label);
  }
  for (const r of rooms) {
    r.type = r.kind = kind[r.id]; r.zone = zoneOfRoom[r.id]; r.depth = rdepth[r.id]; r.spine = onSpine.has(r.id);
    r.entry = entryEdge[r.id] ? entryEdge[r.id].door : -1; r.keyVault = isKeyVault(r);
    relabel(r);
  }

  // 9. arches and doors. A closed door hides the room behind it, so you breach onto the whole group at once.
  const isLock = e => e === lock1 || e === lock2;
  const needsDoor = e => { const r = [e.a, e.b].find(id => entryEdge[id] === e); return r !== undefined && P.doorKinds.includes(kind[r]); };
  for (const e of open) {
    if (isLock(e) || (P.doors.entry && needsDoor(e)) || rng.int(100) >= P.widen) continue;
    const i = e.tiles.indexOf(e.door), nb = [e.tiles[i + 1], e.tiles[i - 1]].filter(t => t !== undefined && !pillars.has(t));
    if (nb.length) { const t = rng.pick(nb); tiles[t] = T.FLOOR; e.wide = t; }
  }
  for (const e of open) {
    if (isLock(e) || tiles[e.door] !== T.FLOOR || e.wide !== undefined) continue;
    if (rng.int(100) >= (needsDoor(e) ? P.doors.entry : P.doors.other)) continue;
    const { x, y } = XY(e.door);
    const ns = at(x - 1, y) === T.WALL && at(x + 1, y) === T.WALL, ew = at(x, y - 1) === T.WALL && at(x, y + 1) === T.WALL;
    if (ns || ew) tiles[e.door] = T.DOOR;
  }
  const zone = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (roomOf[i] >= 0) zone[i] = zoneOfRoom[roomOf[i]];
  for (const e of open) { const z = Math.max(zoneOfRoom[e.a], zoneOfRoom[e.b]); zone[e.door] = z; if (e.wide !== undefined) zone[e.wide] = z; }

  // 10. the way out: a wall tile on the guardian room's edge, not beside a doorway, at the map's edge if possible
  const isGap = i => tiles[i] !== T.WALL && roomOf[i] < 0;
  const exits = [];
  for (const i of tilesOf[bossRoom.id]) {
    if (tiles[i] === T.WALL) continue;
    const { x, y } = XY(i);
    for (const [dx, dy] of DIRS) {
      const gx = x + dx, gy = y + dy, g = gy * w + gx;
      if (at(gx, gy) !== T.WALL || pillars.has(g) || roomOf[g] >= 0) continue;
      if (DIRS.some(([ax, ay]) => { const j = (gy + ay) * w + gx + ax; return gx + ax >= 0 && gy + ay >= 0 && gx + ax < w && gy + ay < h && isGap(j); })) continue;
      if (DIRS.some(([ax, ay]) => isGap((y + ay) * w + x + ax))) continue;
      exits.push({ gx, gy, ex: x, ey: y, outer: gx === 0 || gy === 0 || gx === w - 1 || gy === h - 1, blind: at(gx + dx, gy + dy) === T.WALL });
    }
  }
  if (!exits.length) return null;
  const outer = exits.filter(e => e.outer), blind = exits.filter(e => e.blind), ex0 = rng.pick(outer.length ? outer : blind.length ? blind : exits);
  const exit = { x: ex0.gx, y: ex0.gy, cx: ex0.ex, cy: ex0.ey };
  set(exit.x, exit.y, T.EXIT);

  // ---------------------------------------------------------------------------------------------------------------
  // Things. One per tile; nothing in a doorway. Chests and props block movement; pillars are walls. Each of them
  // must leave every open tile reachable.
  // ---------------------------------------------------------------------------------------------------------------
  const used = new Set([start.y * w + start.x, exit.cy * w + exit.cx]);
  const solid = new Set();            // chests and props
  const nearDoor = i => isGap(i) || DIRS.some(([dx, dy]) => isGap(i + dy * w + dx));
  const besideWall = i => DIRS.some(([dx, dy]) => tiles[i + dy * w + dx] === T.WALL);
  const chestSet = new Set();         // the chests among them
  // Nothing may be cut off: every open tile is reachable with chests and props blocking (props are solid), and also
  // with only the chests blocking (so a prop is never walled in by chests either).
  const reachN = set => { const r = bfs(map, start.x, start.y, (x, y) => set.has(y * w + x)); let n = 0; for (const d of r.dist) if (d >= 0) n++; return n; };
  // ...and every chest can be opened: it has a reachable open tile beside it
  const chestsOpenable = () => { const r = bfs(map, start.x, start.y, (x, y) => solid.has(y * w + x)); for (const c of chestSet) if (!DIRS.some(([dx, dy]) => r.dist[c + dy * w + dx] >= 0)) return false; return true; };
  const allReachable = () => { let open = 0; for (const t of tiles) if (t !== T.WALL && t !== T.EXIT) open++; return reachN(solid) === open - solid.size && reachN(chestSet) === open - chestSet.size && chestsOpenable(); };
  const opaqueClosed = (x, y) => { const t = at(x, y); return t === T.WALL || t === T.EXIT || isDoorTile(t); };
  const opaqueOpen = (x, y) => { const t = at(x, y); return t === T.WALL || t === T.EXIT; };

  /** Try to make tile i a pillar (wall) or a solid thing; keep it only if nothing is cut off. */
  const tryPillar = i => {
    if (tiles[i] !== T.FLOOR || used.has(i) || solid.has(i) || nearDoor(i)) return false;
    const { x, y } = XY(i);
    if (DIRS.some(([dx, dy]) => at(x + dx, y + dy) !== T.FLOOR) || cheb({ x, y }, exit) <= 1 || cheb({ x, y }, { x: exit.cx, y: exit.cy }) <= 1) return false;
    tiles[i] = T.WALL;
    if (!allReachable()) { tiles[i] = T.FLOOR; return false; }
    pillars.add(i); return true;
  };
  const trySolid = (i, chest = false) => {
    if (tiles[i] !== T.FLOOR || used.has(i) || solid.has(i) || nearDoor(i)) return false;
    solid.add(i); if (chest) chestSet.add(i);
    if (!allReachable()) { solid.delete(i); chestSet.delete(i); return false; }
    used.add(i); return true;
  };

  // room geometry from its entry: the tile one step inside, the direction facing in, BFS depth inside the room
  const inside = r => {
    if (r.entry < 0) return null;
    const { x, y } = XY(r.entry);
    for (let d = 0; d < 4; d++) { const [dx, dy] = DIRS[d], j = (y + dy) * w + x + dx; if (roomOf[j] === r.id && tiles[j] !== T.WALL) return { x: x + dx, y: y + dy, dir: d, door: { x, y } }; }
    return null;
  };
  const dInOf = r => {
    const ent = XY(r.entry >= 0 ? r.entry : start.y * w + start.x);
    const res = bfs(map, ent.x, ent.y, (x, y) => { const j = y * w + x; return (roomOf[j] !== r.id) || solid.has(j); });
    return res.dist;
  };

  // 11. cover: pillars by archetype, trees in the wood
  const inRoomFloor = (r, x, y) => x >= 0 && y >= 0 && x < w && y < h && roomOf[y * w + x] === r.id && tiles[y * w + x] === T.FLOOR;
  const gridPillars = (r, nx, ny) => {
    let n = 0;
    for (let a = 1; a <= nx; a++) for (let b = 1; b <= ny; b++) {
      const x = r.x0 + Math.round((r.bw - 1) * a / (nx + 1)), y = r.y0 + Math.round((r.bh - 1) * b / (ny + 1));
      if (inRoomFloor(r, x, y) && tryPillar(y * w + x)) n++;
    }
    return n;
  };
  for (const r of rooms) {
    if (r.kind === 'start') continue;
    const dIn = dInOf(r), ent = inside(r);
    const tryP = (x, y) => inRoomFloor(r, x, y) && dIn[y * w + x] > 1 && tryPillar(y * w + x);
    let placed = 0;
    if (P.trees && r.kind !== 'boss' && r.kind !== 'vault') {
      const want = 2 + rng.int(4);
      for (let y = r.y0 + 1 + rng.int(2); y < r.y1 && placed < want; y += 3) for (let x = r.x0 + 1 + rng.int(2); x < r.x1 && placed < want; x += 3) {
        if (rng.int(100) >= 55) continue;
        if (tryP(x + rng.int(3) - 1, y + rng.int(3) - 1)) placed++;
      }
    }
    if (r.kind === 'arena' || r.kind === 'boss') {
      if (placed < 2) placed += gridPillars(r, r.short >= 8 && r.kind === 'arena' ? 3 : 2, r.short >= 8 && r.kind === 'arena' ? 3 : 2);
      if (placed < 2) for (const i of rng.shuffle(tilesOf[r.id].slice())) { if (placed >= 2) break; const { x, y } = XY(i); if (tryP(x, y)) placed++; }
    } else if (r.kind === 'gallery' && ent && !P.trees) {
      // a row across the room at 60% depth, every other tile: the back line shoots through the gaps
      const horiz = r.bw >= r.bh;
      const nearEnd = horiz ? (Math.abs(ent.x - r.x0) <= Math.abs(ent.x - r.x1) ? r.x0 : r.x1) : (Math.abs(ent.y - r.y0) <= Math.abs(ent.y - r.y1) ? r.y0 : r.y1);
      const farEnd = horiz ? (nearEnd === r.x0 ? r.x1 : r.x0) : (nearEnd === r.y0 ? r.y1 : r.y0);
      const c = Math.round(nearEnd + (farEnd - nearEnd) * 0.6);
      const a0 = horiz ? r.y0 : r.x0, a1 = horiz ? r.y1 : r.x1;
      for (let a = a0 + 1; a < a1; a += 2) { if (horiz ? tryP(c, a) : tryP(a, c)) placed++; }
    } else if (r.kind === 'ambush' && ent) {
      const corners = [[r.x0 + 1, r.y0 + 1], [r.x1 - 1, r.y0 + 1], [r.x0 + 1, r.y1 - 1], [r.x1 - 1, r.y1 - 1]]
        .sort((p, q) => cheb({ x: p[0], y: p[1] }, ent) - cheb({ x: q[0], y: q[1] }, ent));
      for (const [x, y] of corners.slice(0, 2)) if (tryP(x, y)) placed++;
    } else if ((r.kind === 'skirmish' || r.kind === 'vault') && !P.trees && r.area >= 20 && rng.int(100) < 50) {
      if (tryP(r.cx, r.cy)) placed++;
    }
  }

  // 12. solid props: cover for the back line, a line across galleries, one in vaults and the ante; landmarks
  const props = [];
  const addProp = (i, kind, extra) => { if (!trySolid(i)) return false; props.push({ ...XY(i), kind, ...extra }); return true; };
  let graveyardDone = !P.graveyard;
  for (const r of rooms) {
    if (r.kind === 'start' || r.kind === 'boss' || !P.props.length) continue;
    const dIn = dInOf(r); let D = 0; for (const i of tilesOf[r.id]) D = Math.max(D, dIn[i]);
    const ok = i => tiles[i] === T.FLOOR && dIn[i] > 1 && !used.has(i);
    const band = (lo, hi) => rng.shuffle(tilesOf[r.id].filter(i => ok(i) && dIn[i] >= lo * D && dIn[i] <= hi * D));
    if (!graveyardDone && (r.kind === 'arena' || r.kind === 'skirmish') && r.area >= 30) {
      graveyardDone = true; r.variant = 'graveyard'; let n = 0;
      for (let y = r.y0 + 1; y < r.y1 && n < 6; y += 2) for (let x = r.x0 + 1; x + 2 < r.x1 && n < 6; x += 4) for (let k = 0; k < 3; k++) {
        const i = y * w + x + k; if (inRoomFloor(r, x + k, y) && ok(i) && addProp(i, 'headstone')) n++;
      }
    }
    let want = r.kind === 'arena' ? 1 + rng.int(3) : r.kind === 'gallery' ? 2 + rng.int(2) : r.kind === 'vault' || r.kind === 'ante' ? 1 : 0;
    if (r.kind === 'gallery') for (const i of band(0.35, 0.55)) { if (want <= 0) break; if (!DIRS.some(([dx, dy]) => solid.has(i + dy * w + dx)) && addProp(i, rng.pick(P.props))) want--; }
    else for (const i of band(0.45, 0.85)) { if (want <= 0) break; if (addProp(i, rng.pick(P.props))) want--; }
    if ((r.kind === 'arena' || r.kind === 'vault') && P.landmarks.length) {
      const c = tilesOf[r.id].filter(i => ok(i) && !DIRS8.some(([dx, dy]) => pillars.has(i + dy * w + dx)))
        .sort((a, b) => cheb(XY(a), { x: r.cx, y: r.cy }) - cheb(XY(b), { x: r.cx, y: r.cy }));
      for (const i of c.slice(0, 6)) if (addProp(i, rng.pick(P.landmarks), { landmark: true })) break;
    }
  }

  // 13. chests: the keys in the key vaults, then one per other vault, then behind the arenas and galleries
  const chests = [], pickups = [];
  const chestTiles = new Map();      // room id -> [tile]
  const chestSpot = r => {
    const dIn = dInOf(r); let D = 0; for (const i of tilesOf[r.id]) D = Math.max(D, dIn[i]);
    const c = tilesOf[r.id].filter(i => tiles[i] === T.FLOOR && !used.has(i) && !nearDoor(i) && besideWall(i) && dIn[i] >= Math.max(2, D * 0.5));
    c.sort((a, b) => dIn[b] - dIn[a] || a - b);
    const top = rng.shuffle(c.slice(0, Math.max(3, c.length >> 1)));
    return top.find(i => trySolid(i, true));
  };
  const chestAt = (r, i, holds) => { chests.push({ ...XY(i), holds, open: false }); (chestTiles.get(r.id) || chestTiles.set(r.id, []).get(r.id)).push(i); };
  for (const [z, key] of [[0, 'brass'], [1, 'bone']]) {
    const r = keyVault[z]; let i = r && chestSpot(r);
    if (i === undefined || !r) {   // fall back to any room of the zone
      for (const o of rooms.filter(o => zoneOfRoom[o.id] === z && o !== startRoom)) { i = chestSpot(o); if (i !== undefined) { chestAt(o, i, key); break; } }
      if (i === undefined) { const f = tilesOf[(r || startRoom).id].find(t => tiles[t] === T.FLOOR && !used.has(t)); used.add(f); pickups.push({ ...XY(f), kind: key }); }
    } else chestAt(r, i, key);
  }
  const chestRooms = [...rooms.filter(r => r.kind === 'vault' && !r.keyVault), ...rooms.filter(r => r.kind === 'arena').sort((a, b) => b.zone - a.zone),
    ...rooms.filter(r => r.kind === 'gallery'), ...rooms.filter(r => r.kind === 'vault'), ...rooms.filter(r => r.kind === 'ambush')];
  for (const r of chestRooms) {
    if (chests.length >= P.chests) break;
    if ((chestTiles.get(r.id) || []).length >= 2) continue;
    const i = chestSpot(r); if (i !== undefined) chestAt(r, i, null);
  }

  // 14. encounters: compose each room's group from templates, then place it by post
  const templates = ENCOUNTERS[realm.id] || ENCOUNTERS.crypt;
  const roster = P.roster;
  const melee = z => roster.filter(t => !isBack(t) && (z > 0 || t !== 'mass') && THREAT[t]);
  const enemies = [];
  let nextId = 0;
  const groups = [];
  let firstSkirmishDone = false;
  const budgetOf = r => {
    const A = ARCHETYPES[r.kind]; if (!A) return 0;
    if (r.id === firstRoom && r.kind === 'skirmish' && !firstSkirmishDone) { firstSkirmishDone = true; r.first = true; return FIRST_SKIRMISH_BUDGET; }
    let b = A.budget * (r.kind === 'rest' || r.kind === 'choke' ? 1 : ZONE_MULT[r.zone] * P.budgetScale);
    if (r.keyVault) b *= KEY_VAULT_MULT;
    return b;
  };
  const allowed = (r, type, group) => {
    if (r.zone === 0 && type === 'mass') return false;
    if (r.zone === 0 && ENEMIES[type].role === 'heal' && group.some(s => ENEMIES[s.type].role === 'heal')) return false;
    if (r.first && isBack(type)) return false;
    if (group.filter(s => isBack(s.type)).length >= 3 && isBack(type)) return false;
    return true;
  };
  const compose = r => {
    // a big ante room keeps a sentry, so the walk to the boss is not through an empty hall
    const A = r.kind === 'ante' && r.area >= 40 ? { budget: 4, maxN: 1, minN: 1 } : ARCHETYPES[r.kind];
    const budget = r.kind === 'ante' ? A.budget : budgetOf(r);
    const maxN = Math.min(A.maxN + (r.zone === 2 && A.maxN >= 3 ? 1 : 0) + (r.kind === 'vault' && r.area >= 36 ? 1 : 0), P.maxGroup);
    if (!maxN || budget <= 0) return [];
    let pool = templates.filter(t => t.minZone <= r.zone && t.kinds.includes(r.kind));
    if (r.kind === 'gallery') { const g2 = pool.filter(t => t.slots.filter(s => s.post === 'back').length >= 2); if (g2.length) pool = g2; }
    if (r.kind === 'ambush') { const f = pool.filter(t => t.slots.some(s => s.post === 'flank')); if (f.length) pool = f; }
    if (!pool.length) pool = templates.filter(t => t.minZone <= r.zone);
    let bestG = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const g = [];
      if (r.kind === 'vault') {   // the zone's toughest melee guards the loot
        const tough = melee(r.zone).sort((a, b) => THREAT[b] - THREAT[a])[0];
        if (tough) g.push({ type: tough, post: 'guard' });
      }
      let cost = g.reduce((a, s) => a + THREAT[s.type], 0), guard = 0;
      while (g.length < maxN && cost < budget && guard++ < 4) {
        const t = rng.weighted(pool.map(t => [t, t.weight]));
        let added = 0;
        for (const s of t.slots) {
          if (g.length >= maxN || cost >= budget) break;
          if (cost + THREAT[s.type] > budget + 1 || !allowed(r, s.type, g)) continue;
          g.push({ ...s }); cost += THREAT[s.type]; added++;
        }
        if (!added) break;
      }
      // top up to the archetype's minimum with the cheapest allowed melee
      while (g.length < Math.min(r.keyVault ? 3 : A.minN, maxN)) { const m = melee(r.zone).filter(t => allowed(r, t, g)).sort((a, b) => THREAT[a] - THREAT[b])[0]; if (!m) break; g.push({ type: m, post: 'front' }); }
      fixMix(g, r);
      if (valid(g)) { upgrade(g, r, budget, maxN); return g; }
      bestG = bestG || g;
    }
    return bestG;
  };
  const valid = g => g.length < 3 || (!sharedWeakness(g.map(s => s.type)) && new Set(g.map(s => roleOf(s.type))).size >= 2);
  const costOf = g => g.reduce((a, s) => a + THREAT[s.type], 0);
  // A full group with budget left over trades its cheapest members for tougher ones of the same kind (deeper zones).
  function upgrade(g, r, budget, maxN) {
    for (let guard = 0; guard < 6 && g.length >= maxN && costOf(g) < budget - 1; guard++) {
      let done = false;
      for (const j of g.map((s, j) => j).sort((a, b) => THREAT[g[a].type] - THREAT[g[b].type])) {
        if (g[j].post === 'guard') continue;
        const back = isBack(g[j].type);
        for (const t of roster.filter(t => THREAT[t] > THREAT[g[j].type] && isBack(t) === back).sort((a, b) => THREAT[a] - THREAT[b])) {
          const old = g[j]; g[j] = { type: t, post: old.post };
          if (costOf(g) <= budget + 1 && valid(g) && g.filter(s => s.type === t).length <= 2 && allowed(r, t, g.filter((_, k) => k !== j))) { done = true; break; }
          g[j] = old;
        }
        if (done) break;
      }
      if (!done) break;
    }
  }
  // In a group of 3+: at least two roles, and no weakness shared by every member. Swap in a roster type if needed.
  function fixMix(g, r) {
    if (g.length < 3) return;
    for (let pass = 0; pass < 3; pass++) {
      const types = g.map(s => s.type), k = sharedWeakness(types), roles = new Set(types.map(roleOf));
      if (!k && roles.size >= 2) return;
      const cand = roster.filter(t => THREAT[t] && allowed(r, t, g) && (!k || !(ENEMIES[t].weak || []).includes(k)) && (roles.size >= 2 || roleOf(t) !== [...roles][0]));
      if (!cand.length) return;
      const t = rng.pick(cand);
      // replace the cheapest member whose role is repeated (never the vault's guard)
      const counts = {}; for (const s of g) counts[roleOf(s.type)] = (counts[roleOf(s.type)] || 0) + 1;
      const idx = g.map((s, i) => i).filter(i => g[i].post !== 'guard' && counts[roleOf(g[i].type)] > 1).sort((a, b) => THREAT[g[a].type] - THREAT[g[b].type])[0];
      const j = idx !== undefined ? idx : g.findIndex(s => s.post !== 'guard');
      if (j < 0) return;
      g[j] = { type: t, post: isBack(t) ? 'back' : (g[j].post === 'back' ? 'front' : g[j].post) };
    }
  }

  const startDist = bfs(map, start.x, start.y).dist;
  const startSafe = i => startDist[i] > 5 && !sightLine(opaqueClosed, start.x, start.y, i % w, (i / w) | 0);
  const placeGroup = (r, g) => {
    const ent = inside(r), dIn = dInOf(r);
    let D = 0; for (const i of tilesOf[r.id]) D = Math.max(D, dIn[i]);
    let cand = tilesOf[r.id].filter(i => tiles[i] === T.FLOOR && !used.has(i) && !nearDoor(i) && dIn[i] >= 2 && startSafe(i));
    if (cand.length < g.length + 2) cand = tilesOf[r.id].filter(i => tiles[i] === T.FLOOR && !used.has(i) && dIn[i] >= 1 && startSafe(i));
    const loot = chestTiles.get(r.id) || [];
    const placed = [];
    if (r.kind === 'ambush') {   // one bait in view; the rest wait out of sight of the breach
      let bait = false;
      g = g.map(s => { if (s.post === 'front' && !bait) { bait = true; return s; } return s.post === 'front' ? { ...s, post: 'flank' } : s; });
    }
    const order = { guard: 0, front: 1, flank: 2, back: 3 };
    const slots = g.map((s, k) => ({ ...s, k })).sort((a, b) => order[a.post] - order[b.post] || (ENEMIES[a.type].role === 'heal') - (ENEMIES[b.type].role === 'heal'));
    const coverNear = i => DIRS8.some(([dx, dy]) => { const j = i + dy * w + dx; return pillars.has(j) || solid.has(j) && !loot.includes(j); });
    const seen = i => ent && seesFrom(opaqueOpen, ent.x, ent.y, ent.dir, i % w, (i / w) | 0);
    const losEnt = i => ent && (sightLine(opaqueOpen, ent.x, ent.y, i % w, (i / w) | 0) || sightLine(opaqueOpen, ent.door.x, ent.door.y, i % w, (i / w) | 0));
    for (const s of slots) {
      const meleeMax = placed.filter(p => !isBack(p.type)).reduce((a, p) => Math.max(a, dIn[p.i]), 0);
      const minBack = Math.max(4, Math.ceil(0.66 * D), meleeMax + 1);
      let best = -1, bs = -1e9;
      const cx = placed.length ? placed.reduce((a, p) => a + p.i % w, 0) / placed.length : 0, cy = placed.length ? placed.reduce((a, p) => a + ((p.i / w) | 0), 0) / placed.length : 0;
      for (const i of cand) {
        if (used.has(i)) continue;
        const d = dIn[i], x = i % w, y = (i / w) | 0;
        let sc = rng.float() * 0.6;
        if (s.post === 'front') { sc -= Math.abs(d - 2.5) * 2; if (seen(i)) sc += 5; }
        else if (s.post === 'flank') { sc += losEnt(i) ? -8 : 2; sc -= Math.max(0, d - 3) * 1.5; if (ent && cheb({ x, y }, ent.door) <= 3) sc += 1; }
        else if (s.post === 'guard') {
          const l = loot.length ? loot.map(XY).sort((a, b) => cheb(a, { x, y }) - cheb(b, { x, y }))[0] : null;
          if (l) { const dl = cheb(l, { x, y }); sc += dl <= 2 ? 6 - dl : -dl * 2; if (d < dIn[l.y * w + l.x]) sc += 2; }
          else sc -= Math.abs(d - D * 0.6);
        } else {   // back
          sc += d >= minBack ? 4 + d * 0.3 : -20 + d;
          if (coverNear(i)) sc += 4; else if (besideWall(i)) sc += 1;
          if (ENEMIES[s.type].role === 'heal') { if (placed.some(p => cheb(XY(p.i), { x, y }) <= 5 && sightLine(opaqueOpen, x, y, p.i % w, (p.i / w) | 0))) sc += 6; else sc -= 12; }
          else if (ent && sightLine(opaqueOpen, x, y, ent.x, ent.y)) sc += 4;
          if (r.kind === 'ambush' && seen(i)) sc -= 8; else if (r.kind !== 'ambush' && seen(i)) sc += 2;
        }
        if (placed.length) { const dc = Math.max(Math.abs(x - cx), Math.abs(y - cy)); if (dc > 5) sc -= (dc - 5) * 3; }
        if (sc > bs) { bs = sc; best = i; }
      }
      if (best < 0) continue;
      used.add(best); placed.push({ ...s, i: best });
    }
    // the back line stands deeper than every melee member: swap places with a melee member that went deeper
    for (let k = 0; k < 6; k++) {
      const back = placed.filter(p => isBack(p.type)), mel = placed.filter(p => !isBack(p.type));
      if (!back.length || !mel.length) break;
      const b = back.sort((p, q) => dIn[p.i] - dIn[q.i])[0], m = mel.sort((p, q) => dIn[q.i] - dIn[p.i])[0];
      if (dIn[b.i] > dIn[m.i]) break;
      if (dIn[b.i] < dIn[m.i]) { const t = b.i; b.i = m.i; m.i = t; continue; }
      const deeper = cand.filter(i => !used.has(i) && dIn[i] > dIn[m.i]).sort((p, q) => dIn[q] - dIn[p])[0];
      if (deeper === undefined) break;
      used.delete(b.i); used.add(deeper); b.i = deeper;
    }
    // a healer must see an ally within 5: move it next to the group if it does not
    for (const p of placed.filter(p => ENEMIES[p.type].role === 'heal')) {
      const sees = i => placed.some(o => o !== p && cheb(XY(o.i), XY(i)) <= 5 && sightLine(opaqueOpen, i % w, (i / w) | 0, o.i % w, (o.i / w) | 0));
      if (sees(p.i)) continue;
      const meleeMax = placed.filter(o => !isBack(o.type)).reduce((a, o) => Math.max(a, dIn[o.i]), 0);
      const alts = cand.filter(i => !used.has(i) && sees(i)).sort((a, b) => dIn[b] - dIn[a]);
      const alt = alts.find(i => dIn[i] > meleeMax) ?? alts[0];
      if (alt !== undefined) { used.delete(p.i); used.add(alt); p.i = alt; }
    }
    return placed;
  };

  const plans = new Map();
  for (const r of rooms) if (r.kind !== 'boss' && r.kind !== 'start') { const g = compose(r); if (g && g.length) plans.set(r.id, g); }
  // zone 2 is one or two big fights, not a string of small ones: its other rooms become calm beats with a sentry
  {
    const z2 = [...plans.entries()].filter(([id, g]) => rooms[id].zone === 2 && ['skirmish', 'ambush', 'gallery', 'arena'].includes(rooms[id].kind))
      .sort((a, b) => costOf(b[1]) - costOf(a[1]) || rooms[b[0]].area - rooms[a[0]].area);
    for (const [id, g] of z2.slice(2)) { rooms[id].kind = rooms[id].type = 'rest'; g.splice(1); g[0] = { type: g[0].type, post: 'front' }; relabel(rooms[id]); }
  }
  // keep the level's total within the realm's target (2 boss escorts included, the boss not)
  {
    const [lo, hi] = P.enemies, total = () => [...plans.values()].reduce((a, g) => a + g.length, 0) + 2;
    const minOf = r => (r.keyVault ? 3 : ARCHETYPES[r.kind].minN);
    const trimOrder = ['rest', 'choke', 'skirmish', 'ambush', 'gallery', 'vault', 'arena'];
    for (let guard = 0; guard < 40 && total() > hi; guard++) {
      const cands = [...plans.entries()].map(([id, g]) => ({ r: rooms[id], g })).filter(({ r, g }) => g.length > minOf(r))
        .sort((a, b) => a.r.zone - b.r.zone || trimOrder.indexOf(a.r.kind) - trimOrder.indexOf(b.r.kind) || b.g.length - a.g.length);
      let cut = false;
      for (const { g } of cands) {
        for (let j = g.length - 1; j >= 0 && !cut; j--) { if (g[j].post === 'guard') continue; const k = g.splice(j, 1)[0]; if (valid(g)) cut = true; else g.splice(j, 0, k); }
        if (cut) break;
      }
      if (!cut) break;
    }
    const growOrder = ['arena', 'gallery', 'ambush', 'skirmish', 'vault'];
    for (let guard = 0; guard < 40 && total() < lo; guard++) {
      const cands = rooms.filter(r => growOrder.includes(r.kind) && !r.first && (plans.get(r.id) || []).length < Math.min(ARCHETYPES[r.kind].maxN + (r.zone === 2 ? 1 : 0), P.maxGroup))
        .sort((a, b) => b.zone - a.zone || (plans.get(a.id) || []).length - (plans.get(b.id) || []).length || growOrder.indexOf(a.kind) - growOrder.indexOf(b.kind));
      let grown = false;
      for (const r of cands) {
        const g = plans.get(r.id) || [];
        for (const t of rng.shuffle(roster.filter(t => THREAT[t]))) {
          if (!allowed(r, t, g)) continue;
          g.push({ type: t, post: isBack(t) ? 'back' : r.kind === 'ambush' ? 'flank' : 'front' });
          if (valid(g)) { grown = true; break; }
          g.pop();
        }
        if (grown) { plans.set(r.id, g); break; }
      }
      if (!grown) break;
    }
  }
  // pacing: the last zone's groups are clearly tougher than the first zone's (mean threat x1.5). Trade members for
  // cheaper ones of the same kind in zone 0, or tougher ones in zone 2, until it holds.
  {
    const enc = z => [...plans.entries()].filter(([id, g]) => rooms[id].zone === z && g.length >= 2);
    const meanT = z => { const e = enc(z); return e.length ? e.reduce((a, [, g]) => a + costOf(g), 0) / e.length : 0; };
    const swap = (z, up) => {
      for (const [id, g] of rng.shuffle(enc(z))) {
        const r = rooms[id];
        for (const j of rng.shuffle(g.map((_, j) => j))) {
          if (g[j].post === 'guard') continue;
          const back = isBack(g[j].type);
          const opts = roster.filter(t => THREAT[t] && isBack(t) === back && (up ? THREAT[t] > THREAT[g[j].type] : THREAT[t] < THREAT[g[j].type]));
          for (const t of rng.shuffle(opts)) {
            const old = g[j]; g[j] = { type: t, post: old.post };
            if (valid(g) && g.filter(s => s.type === t).length <= 2 && allowed(r, t, g.filter((_, k) => k !== j))) return true;
            g[j] = old;
          }
        }
      }
      return false;
    };
    // move one member from a zone-0 group above its minimum to a zone-2 group below its maximum
    const shift = () => {
      const to = rng.shuffle(enc(2)).find(([id, g]) => g.length < Math.min(ARCHETYPES[rooms[id].kind].maxN + 1, P.maxGroup));
      if (!to) return false;
      for (const [id, g] of rng.shuffle(enc(0))) {
        if (g.length <= (rooms[id].keyVault ? 3 : ARCHETYPES[rooms[id].kind].minN)) continue;
        for (let j = g.length - 1; j >= 0; j--) {
          if (g[j].post === 'guard') continue;
          const [k] = g.splice(j, 1);
          if (valid(g)) for (const t of rng.shuffle(roster.filter(t => THREAT[t]))) {
            if (!allowed(rooms[to[0]], t, to[1])) continue;
            to[1].push({ type: t, post: isBack(t) ? 'back' : rooms[to[0]].kind === 'ambush' ? 'flank' : 'front' });
            if (valid(to[1])) return true;
            to[1].pop();
          }
          g.splice(j, 0, k);
        }
      }
      return false;
    };
    for (let guard = 0; guard < 60 && meanT(0) > 0 && meanT(2) < 1.6 * meanT(0); guard++) if (!swap(2, true) && !swap(0, false) && !shift()) break;
  }
  for (const r of rooms) {
    const g = plans.get(r.id);
    if (!g) continue;
    const placed = placeGroup(r, g);
    const gid = placed.length >= 2 ? r.id : -1;
    for (const p of placed) {
      const e = makeEnemy(p.type, p.i % w, (p.i / w) | 0, nextId++);
      e.group = gid; e.zone = r.zone; e.post = p.post; enemies.push(e);
    }
    if (placed.length) groups.push({ room: r.id, members: placed.length });
  }
  // the guardian at the way out, with two escorts asleep beside it
  {
    const r = bossRoom, esc = [melee(2).sort((a, b) => THREAT[b] - THREAT[a])[0], roster.find(t => ENEMIES[t].role === 'ranged') || roster[0]].filter(Boolean);
    const cand = tilesOf[r.id].filter(i => tiles[i] === T.FLOOR && !used.has(i) && !nearDoor(i) && startSafe(i))
      .sort((a, b) => cheb(XY(a), { x: exit.cx, y: exit.cy }) - cheb(XY(b), { x: exit.cx, y: exit.cy }) || a - b);
    for (const type of esc) {
      const i = cand.find(i => !used.has(i) && cheb(XY(i), { x: exit.cx, y: exit.cy }) >= 1);
      if (i === undefined) break;
      used.add(i); const e = makeEnemy(type, i % w, (i / w) | 0, nextId++);
      e.group = r.id; e.zone = r.zone; e.post = 'guard'; enemies.push(e);
    }
    const b = makeEnemy(realm.boss, exit.cx, exit.cy, 99);
    b.group = r.id; b.zone = r.zone; b.post = 'boss'; enemies.push(b);
  }

  // every chest is guarded: in a vault with 2+ guards, or 2+ enemies within 4 tiles. Move the ones that are not.
  const near = (p, k = 4) => enemies.filter(e => cheb(e, p) <= k).length;
  const groupSize = rid => enemies.filter(e => e.group === rid && rid >= 0).length;
  const guarded = (c, rid) => (rooms[rid].kind === 'vault' && groupSize(rid) >= 2) || near(c) >= 2;
  for (const c of chests) {
    const ci = c.y * w + c.x, rid = roomOf[ci];
    if (guarded(c, rid)) continue;
    solid.delete(ci); chestSet.delete(ci); used.delete(ci);
    const spots = [];
    for (const r of rooms) for (const i of tilesOf[r.id]) if (tiles[i] === T.FLOOR && !used.has(i) && !nearDoor(i) && near(XY(i)) >= 2 && startSafe(i)) spots.push(i);
    spots.sort((a, b) => (besideWall(b) - besideWall(a)) || (roomOf[a] === rid ? -1 : 0) - (roomOf[b] === rid ? -1 : 0) || near(XY(b)) - near(XY(a)));
    const ni = spots.find(i => trySolid(i, true));
    if (ni === undefined) { trySolid(ci, true); continue; }
    Object.assign(c, XY(ni));
  }

  // 15. pickups: about 30% minor ones lying free, the rest behind the enemies or in vaults; the realm's weapons
  const [plo, phi] = P.pickups, total = plo + rng.int(phi - plo + 1);
  const encounter = new Set(groups.filter(g => g.members >= 2).map(g => g.room));
  const isRisky = i => { const r = rooms[roomOf[i]]; return r && ((r.kind === 'vault' && groupSize(r.id) >= 2) || near(XY(i)) >= 2); };
  const freeTile = i => tiles[i] === T.FLOOR && !used.has(i) && !nearDoor(i) && !(i % w === exit.cx && ((i / w) | 0) === exit.cy);
  const riskySpots = () => { const s = []; for (const r of rooms) if (encounter.has(r.id) || r.kind === 'vault') for (const i of tilesOf[r.id]) if (freeTile(i) && isRisky(i)) s.push(i); return s; };
  const put = (i, kind) => { used.add(i); pickups.push({ ...XY(i), kind }); };
  const risky = kind => {
    const s = riskySpots(); if (!s.length) return false;
    put(rng.pick(s), kind); return true;
  };
  // the start room shows a round and a page in sight
  {
    const s = rng.shuffle(tilesOf[startRoom.id].filter(i => freeTile(i) && (i !== start.y * w + start.x) && sightLine(opaqueOpen, start.x, start.y, i % w, (i / w) | 0)));
    if (s[0] !== undefined) put(s[0], 'bullets');
    if (s[1] !== undefined) put(s[1], 'banish');
  }
  // the ante room supplies the boss's weakness, plus a medkit
  if (anteRoom) {
    const weak = (ENEMIES[realm.boss].weak || [])[0], s = rng.shuffle(tilesOf[anteRoom.id].filter(freeTile));
    if (s[0] !== undefined) put(s[0], ANTE_SUPPLY[weak] || 'medkit');
    if (s[1] !== undefined) put(s[1], 'medkit');
  }
  // weapons: the shotgun in a zone-0 vault that is not the key vault (a detour), the rifle in a zone-1 back line
  for (const [kindW, z] of realm.weapons || []) {
    const pref = kindW === 'shotgun'
      ? [...rooms.filter(r => r.zone === z && r.kind === 'vault' && !r.keyVault), ...rooms.filter(r => r.zone === z && r.kind === 'vault'), ...rooms.filter(r => r.zone === z && r.kind === 'arena')]
      : [...rooms.filter(r => r.zone === z && r.kind === 'gallery'), ...rooms.filter(r => r.zone === z && r.kind === 'arena'), ...rooms.filter(r => r.zone === z && encounter.has(r.id))];
    let done = false;
    for (const r of pref) {
      const dIn = dInOf(r), s = tilesOf[r.id].filter(i => freeTile(i) && isRisky(i)).sort((a, b) => dIn[b] - dIn[a]);
      if (s.length) { put(s[0], kindW); done = true; break; }
    }
    if (!done) risky(kindW);
  }
  // caches: 2-3 pickups side by side behind each arena's back line
  const loot = realm.loot || [['bullets', 1]];
  const majors = loot.filter(([k]) => !MINOR.includes(k)), minors = loot.filter(([k]) => MINOR.includes(k));
  for (const r of rooms.filter(r => r.kind === 'arena')) {
    const dIn = dInOf(r), s = tilesOf[r.id].filter(i => freeTile(i) && isRisky(i)).sort((a, b) => dIn[b] - dIn[a]);
    if (!s.length) continue;
    const n = 2 + rng.int(2); put(s[0], rng.weighted(majors)); let k = 1;
    for (const [dx, dy] of rng.shuffle(DIRS8.slice())) { if (k >= n) break; const j = s[0] + dy * w + dx; if (s.includes(j) && !used.has(j)) { put(j, rng.weighted(loot)); k++; } }
  }
  // each vault holds a major pickup
  for (const r of rooms.filter(r => r.kind === 'vault')) { const s = tilesOf[r.id].filter(freeTile); if (s.length) put(rng.pick(s), rng.weighted(majors)); }
  // bait in the middle of each ambush
  for (const r of rooms.filter(r => r.kind === 'ambush')) { const s = tilesOf[r.id].filter(i => freeTile(i) && isRisky(i)).sort((a, b) => cheb(XY(a), { x: r.cx, y: r.cy }) - cheb(XY(b), { x: r.cx, y: r.cy })); if (s.length) put(s[0], rng.weighted(majors)); }
  // the rest: minor ones free (calm rooms first), major ones behind enemies
  const freeQuota = Math.round(total * 0.25);
  let freeCount = pickups.filter(p => !isRisky(p.y * w + p.x)).length;
  for (let guard = 0; pickups.length < total + 2 && guard < 200; guard++) {   // +2: the keys may lie in chests, not here
    if (pickups.filter(p => p.kind !== 'brass' && p.kind !== 'bone').length >= total) break;
    if (freeCount < freeQuota) {
      const calm = rooms.filter(r => !encounter.has(r.id) && r.kind !== 'vault');
      const s = []; for (const r of (calm.length ? calm : rooms)) for (const i of tilesOf[r.id]) if (freeTile(i) && !isRisky(i)) s.push(i);
      if (s.length) { put(rng.pick(s), rng.weighted(minors.length ? minors : loot)); freeCount++; continue; }
      freeCount = freeQuota;
    }
    if (!risky(rng.weighted(loot))) break;
  }

  // 16. set dressing: a light in every room (two in arenas, at opposite ends), then scattered decorations
  const decos = [];
  for (const r of rooms) {
    const spots = tilesOf[r.id].filter(i => freeTile(i) && besideWall(i));
    if (!spots.length) continue;
    const a = rng.pick(spots); used.add(a); decos.push({ ...XY(a), kind: realm.light });
    if (r.kind === 'arena' || r.kind === 'boss') {
      const b = spots.filter(i => !used.has(i)).sort((p, q) => cheb(XY(q), XY(a)) - cheb(XY(p), XY(a)))[0];
      if (b !== undefined) { used.add(b); decos.push({ ...XY(b), kind: realm.light }); }
    }
  }
  for (const r of rooms) for (const i of tilesOf[r.id]) if (freeTile(i) && rng.int(100) < (besideWall(i) ? 9 : 3)) { used.add(i); decos.push({ ...XY(i), kind: rng.pick(realm.deco) }); }

  for (const r of rooms) shape(r, true);
  // face the longest open run from the start
  const run = d => { let n = 0, x = start.x, y = start.y; while (at(x + DIRS[d][0], y + DIRS[d][1]) !== T.WALL && n < 20) { x += DIRS[d][0]; y += DIRS[d][1]; n++; } return n; };
  const dir = [0, 1, 2, 3].sort((a, b) => run(b) - run(a))[0];
  return { ...map, zone, rooms, roomOf, start: { ...start, dir }, exit, locks: [lock1.door, lock2.door], chests, enemies, pickups, decos, props,
    pillars: [...pillars].filter(i => tiles[i] === T.WALL).map(XY), spine: spineRooms.slice() };
}

export function makeEnemy(type, x, y, id) {
  const d = ENEMIES[type];
  return { id, type, x, y, hp: d.hp, maxHp: d.hp, awake: false, stun: 0, tick: 0, dead: false, fx: { hurt: 0, atk: 0, die: 0 } };
}
