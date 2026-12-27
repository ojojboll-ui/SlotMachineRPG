// Level design metrics (docs/design/levels.md section 5) over many seeds per realm, plus the reachability
// guarantees with solid props. Run with LEVEL_METRICS=1 to print the table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, bfs, T, DIRS, sightLine, seesFrom, sharedWeakness, isDoorTile } from '../src/world/maze.js';
import { REALMS, ENEMIES } from '../src/world/data.js';
import { THREAT, MINOR, LEVELS } from '../src/world/levels-data.js';
import { seededRng } from '../src/rng.js';

const SEEDS = Number(process.env.LEVEL_SEEDS) || 100;
const levels = {};
const level = (realm, s) => ((levels[realm.id] ||= [])[s] ||= generate(realm, seededRng(s)));
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const isBack = t => ENEMIES[t].role === 'ranged' || ENEMIES[t].role === 'heal';
const roleOf = t => ENEMIES[t].role || 'melee';
const median = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const pct = (n, d) => (d ? n / d : 1);

function measure(realm) {
  const M = { rooms: [], areas: [], bossAreaOk: 0, archOk: 0, keyChestOk: 0, gallery: 0, ambush: 0, enemies: [], pickups: [], chests: [],
    encSizes: [], emptyBad: [], g3: 0, g3ok: 0, mixed: 0, backGroups: 0, backOk: 0, healers: 0, healersOk: 0, startBad: 0,
    chestN: 0, chestOk: 0, majorN: 0, majorOk: 0, pickRisky: 0, arenas: 0, arenasCover: 0, backN: 0, backCover: 0,
    breachN: 0, breachOk: 0, ambushN: 0, ambushOk: 0, keyGuardN: 0, keyGuardOk: 0, lockFirst: 0, lockN: 0, threat: [[], [], []],
    largest: [], propsCut: 0, firstSight: [] };
  for (let s = 1; s <= SEEDS; s++) {
    const L = level(realm, s), w = L.w, P = LEVELS[realm.id];
    const XY = i => ({ x: i % w, y: (i / w) | 0 });
    const opaqueOpen = (x, y) => { const t = L.tiles[y * w + x]; return t === T.WALL || t === T.EXIT; };
    const opaqueClosed = (x, y) => { const t = L.tiles[y * w + x]; return t === T.WALL || t === T.EXIT || isDoorTile(t); };
    const solid = new Set([...L.chests, ...L.props].map(c => c.y * w + c.x));
    const pillar = new Set(L.pillars.map(p => p.y * w + p.x));
    const foes = L.enemies.filter(e => !ENEMIES[e.type].boss);
    M.rooms.push(L.rooms.length); for (const r of L.rooms) M.areas.push(r.area);
    M.enemies.push(foes.length); M.pickups.push(L.pickups.length); M.chests.push(L.chests.length);
    const boss = L.rooms.find(r => r.kind === 'boss');
    if (boss && boss.area >= P.bossMin) M.bossAreaOk++;
    const count = k => L.rooms.filter(r => r.kind === k).length;
    if (count('start') === 1 && count('boss') === 1 && count('ante') === 1 && count('arena') >= 2 && count('vault') >= 2) M.archOk++;
    if (count('gallery')) M.gallery++; if (count('ambush')) M.ambush++;
    const keyChests = L.chests.filter(c => c.holds);
    if (keyChests.length === 2 && keyChests.every(c => ['vault', 'arena'].includes(L.rooms[L.roomOf[c.y * w + c.x]].kind))) M.keyChestOk++;

    // groups per room
    const byRoom = new Map();
    for (const e of foes) { const r = L.roomOf[e.y * w + e.x]; (byRoom.get(r) || byRoom.set(r, []).get(r)).push(e); }
    let empty = 0;
    for (const r of L.rooms) {
      const g = byRoom.get(r.id) || [];
      if (!g.length && !['start', 'ante', 'choke', 'rest', 'boss'].includes(r.kind)) empty++;
      if (r.kind === 'boss') continue;
      if (g.length >= 2) { M.encSizes.push(g.length); M.threat[r.zone].push(g.reduce((a, e) => a + THREAT[e.type], 0)); }
      M.largest.push(g.length);
      const types = g.map(e => e.type);
      if (g.length >= 3) { M.g3++; if (!sharedWeakness(types)) M.g3ok++; if (new Set(types.map(roleOf)).size >= 2) M.mixed++; }
      // posts: every ranged or healer member deeper (from the room's entry) than every melee member
      const ent = XY(r.entry);
      const dIn = bfs(L, ent.x, ent.y, (x, y) => L.roomOf[y * w + x] !== r.id || solid.has(y * w + x)).dist;
      const back = g.filter(e => isBack(e.type)), melee = g.filter(e => !isBack(e.type));
      if (back.length && melee.length) { M.backGroups++; if (Math.min(...back.map(e => dIn[e.y * w + e.x])) > Math.max(...melee.map(e => dIn[e.y * w + e.x]))) M.backOk++; }
      for (const e of back) { M.backN++; if (DIRS.concat([[1, 1], [1, -1], [-1, 1], [-1, -1]]).some(([dx, dy]) => { const j = (e.y + dy) * w + e.x + dx; return pillar.has(j) || (solid.has(j) && L.props.some(p => p.y * w + p.x === j)); })) M.backCover++; }
      for (const e of g.filter(e => ENEMIES[e.type].role === 'heal')) { M.healers++; if (g.some(o => o !== e && cheb(o, e) <= 5 && sightLine(opaqueOpen, e.x, e.y, o.x, o.y))) M.healersOk++; }
      // breach: from one step inside the entry, facing in
      if (['arena', 'gallery', 'skirmish', 'ambush'].includes(r.kind) && g.length >= 2) {
        let inn = null;
        for (let d = 0; d < 4; d++) { const x = ent.x + DIRS[d][0], y = ent.y + DIRS[d][1]; if (L.roomOf[y * w + x] === r.id && L.tiles[y * w + x] !== T.WALL) { inn = { x, y, d }; break; } }
        const seen = inn ? g.filter(e => seesFrom(opaqueOpen, inn.x, inn.y, inn.d, e.x, e.y)).length : 0;
        if (r.kind === 'ambush') { M.ambushN++; if (seen <= 1) M.ambushOk++; } else { M.breachN++; if (seen >= 2) M.breachOk++; }
      }
      if (r.kind === 'arena') { M.arenas++; if (L.pillars.filter(p => L.roomOf[p.y * w + p.x] === r.id || r.rects.some(q => p.x >= q.x0 && p.x <= q.x1 && p.y >= q.y0 && p.y <= q.y1)).length >= 2) M.arenasCover++; }
    }
    M.emptyBad.push(empty);
    // start safety
    const sd = bfs(L, L.start.x, L.start.y).dist;
    for (const e of foes) if (sd[e.y * w + e.x] <= 5 || sightLine(opaqueClosed, L.start.x, L.start.y, e.x, e.y)) M.startBad++;
    // loot behind risk
    const groupOf = rid => foes.filter(e => L.roomOf[e.y * w + e.x] === rid).length;
    const guarded = p => { const r = L.rooms[L.roomOf[p.y * w + p.x]]; return (r && r.kind === 'vault' && groupOf(r.id) >= 2) || L.enemies.filter(e => cheb(e, p) <= 4).length >= 2; };
    for (const c of L.chests) { M.chestN++; if (guarded(c)) M.chestOk++; }
    for (const p of L.pickups) {
      const r = L.rooms[L.roomOf[p.y * w + p.x]];
      if (r && (r.kind === 'vault' || groupOf(r.id) >= 2)) M.pickRisky++;
      if (MINOR.includes(p.kind) || p.kind === 'brass' || p.kind === 'bone' || (r && (r.kind === 'start' || r.kind === 'ante'))) continue;
      M.majorN++; if (guarded(p)) M.majorOk++;
    }
    // keys: guard group of 3+, lock seen first
    for (const [k, lockIdx] of [['brass', 0], ['bone', 1]]) {
      const c = L.chests.find(c => c.holds === k); if (!c) continue;
      M.keyGuardN++; if (groupOf(L.roomOf[c.y * w + c.x]) >= 3) M.keyGuardOk++;
      const lk = XY(L.locks[lockIdx]); M.lockN++;
      if (sd[lk.y * w + lk.x] < sd[c.y * w + c.x]) M.lockFirst++;
    }
    // props and chests never cut the level
    const r2 = bfs(L, L.start.x, L.start.y, (x, y) => solid.has(y * w + x));
    for (let i = 0; i < L.tiles.length; i++) if (L.tiles[i] !== T.WALL && L.tiles[i] !== T.EXIT && !solid.has(i) && r2.dist[i] < 0) { M.propsCut++; break; }
  }
  const z0 = mean(M.threat[0]), z2 = mean(M.threat[2]);
  return {
    rooms: mean(M.rooms), roomsMin: Math.min(...M.rooms), roomsMax: Math.max(...M.rooms), medianArea: median(M.areas),
    bossArea: pct(M.bossAreaOk, SEEDS), archetypes: pct(M.archOk, SEEDS), keyChestsInVaultOrArena: pct(M.keyChestOk, SEEDS),
    gallery: pct(M.gallery, SEEDS), ambush: pct(M.ambush, SEEDS),
    enemies: mean(M.enemies), enemiesMin: Math.min(...M.enemies), enemiesMax: Math.max(...M.enemies),
    pickups: mean(M.pickups), chests: mean(M.chests), perEncounter: mean(M.encSizes), largest: Math.max(...M.largest),
    emptyMax: Math.max(...M.emptyBad), emptyMean: mean(M.emptyBad),
    noSharedWeak3: pct(M.g3ok, M.g3), mixedRole3: pct(M.mixed, M.g3), backBehind: pct(M.backOk, M.backGroups), healersSee: pct(M.healersOk, M.healers),
    startBad: M.startBad, chestsGuarded: pct(M.chestOk, M.chestN), majorsGuarded: pct(M.majorOk, M.majorN), pickupsRisky: pct(M.pickRisky, mean(M.pickups) * SEEDS),
    arenasPillared: pct(M.arenasCover, M.arenas), backCover: pct(M.backCover, M.backN), breach: pct(M.breachOk, M.breachN), ambushHidden: pct(M.ambushOk, M.ambushN),
    keyGuard3: pct(M.keyGuardOk, M.keyGuardN), lockFirst: pct(M.lockFirst, M.lockN), threatZ2overZ0: z2 / z0, propsCut: M.propsCut,
  };
}

const results = {};
const get = realm => (results[realm.id] ||= measure(realm));

test('level metrics: print', () => {
  const rows = REALMS.map(r => [r.id, get(r)]);
  if (process.env.LEVEL_METRICS) for (const [id, m] of rows) console.log(id, JSON.stringify(m, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
});

for (const realm of REALMS) {
  const P = LEVELS[realm.id];
  test(`${realm.id}: fewer, bigger rooms (P1.1)`, () => {
    const m = get(realm);
    assert.ok(m.rooms >= 7.5 && m.rooms <= 12, `rooms per level ${m.rooms}`);
    assert.ok(m.medianArea >= 28, `median room area ${m.medianArea}`);
    assert.equal(m.bossArea, 1, 'boss room area');
  });
  test(`${realm.id}: archetypes (P1.2)`, () => {
    const m = get(realm);
    assert.ok(m.archetypes >= 0.95, `start, boss, ante, >= 2 arenas, >= 2 vaults: ${m.archetypes}`);
    assert.equal(m.keyChestsInVaultOrArena, 1, 'key chests in a vault or an arena');
    // the wood has the fewest rooms (8-10): after start, boss, ante, two arenas and two vaults there is often room
    // for only one of gallery and ambush
    assert.ok(m.gallery >= (realm.id === 'forest' ? 0.7 : 0.9) && m.ambush >= (realm.id === 'forest' ? 0.2 : 0.7), `gallery ${m.gallery}, ambush ${m.ambush}`);
  });
  test(`${realm.id}: encounters mix roles and weaknesses (P1.3)`, () => {
    const m = get(realm);
    assert.ok(m.perEncounter >= 3.2, `mean enemies per encounter room ${m.perEncounter}`);
    assert.ok(m.largest <= P.maxGroup, `largest group ${m.largest}`);
    assert.ok(m.emptyMax <= 1, `rooms without enemies (start, ante, rest, choke excepted) ${m.emptyMax}`);
    assert.ok(m.noSharedWeak3 >= 0.9, `groups of 3+ with no shared weakness ${m.noSharedWeak3}`);
    assert.ok(m.mixedRole3 >= 0.85, `groups of 3+ with mixed roles ${m.mixedRole3}`);
  });
  test(`${realm.id}: placement posts (P1.4)`, () => {
    const m = get(realm);
    assert.ok(m.backBehind >= 0.85, `ranged and healers behind every melee member ${m.backBehind}`);
    assert.equal(m.healersSee, 1, 'every healer sees an ally within 5');
    assert.equal(m.startBad, 0, 'no enemy within 5 steps of the start or in its sight');
  });
  test(`${realm.id}: loot behind risk (P2.1)`, () => {
    const m = get(realm);
    assert.equal(m.chestsGuarded, 1, `chests guarded ${m.chestsGuarded}`);
    assert.equal(m.majorsGuarded, 1, `major pickups guarded ${m.majorsGuarded}`);
    assert.ok(m.pickupsRisky >= 0.65, `pickups in encounter rooms or vaults ${m.pickupsRisky}`);
  });
  test(`${realm.id}: cover (P2.2)`, () => {
    const m = get(realm);
    assert.equal(m.arenasPillared, 1, `arenas with >= 2 pillars ${m.arenasPillared}`);
    assert.ok(m.backCover >= 0.7, `back enemies next to a pillar or prop ${m.backCover}`);
    assert.equal(m.propsCut, 0, 'chests and props never cut the level');
  });
  test(`${realm.id}: breach and ambush (P2.3)`, () => {
    const m = get(realm);
    assert.ok(m.breach >= 0.75, `breach view shows >= 2 of the group ${m.breach}`);
    assert.ok(m.ambushHidden >= 0.75, `ambush shows <= 1 at breach ${m.ambushHidden}`);
  });
  test(`${realm.id}: keys (P2.4) and pacing (P2.5)`, () => {
    const m = get(realm);
    assert.equal(m.keyGuard3, 1, `key guard groups of 3+ ${m.keyGuard3}`);
    assert.ok(m.lockFirst >= 0.7, `lock seen before its key ${m.lockFirst}`);
    assert.ok(m.threatZ2overZ0 >= 1.4, `zone 2 threat over zone 0 ${m.threatZ2overZ0}`);
  });
}

test('props and chests never cut the maze; contract fields', () => {
  for (const realm of REALMS) for (let s = 1; s <= SEEDS; s++) {
    const L = level(realm, s), solid = new Set([...L.chests, ...L.props].map(c => c.y * L.w + c.x));
    const r = bfs(L, L.start.x, L.start.y, (x, y) => solid.has(y * L.w + x));
    for (let i = 0; i < L.tiles.length; i++) if (L.tiles[i] !== T.WALL && L.tiles[i] !== T.EXIT && !solid.has(i)) assert.ok(r.dist[i] >= 0, `${realm.id} ${s}: tile ${i} cut off`);
    const chest = new Set(L.chests.map(c => c.y * L.w + c.x)), rc = bfs(L, L.start.x, L.start.y, (x, y) => chest.has(y * L.w + x));
    for (let i = 0; i < L.tiles.length; i++) if (L.tiles[i] !== T.WALL && L.tiles[i] !== T.EXIT && !chest.has(i)) assert.ok(rc.dist[i] >= 0, `${realm.id} ${s}: tile ${i} walled in by chests`);
    for (const p of L.props) assert.ok(L.tiles[p.y * L.w + p.x] === T.FLOOR && !L.enemies.some(e => e.x === p.x && e.y === p.y) && !L.pickups.some(k => k.x === p.x && k.y === p.y), 'a prop stands alone on floor');
    for (const e of L.enemies) assert.ok(Number.isInteger(e.group) && e.zone >= 0 && e.zone <= 2 && ['front', 'back', 'flank', 'guard', 'boss'].includes(e.post), 'enemy contract fields');
    for (const r of L.rooms) assert.ok(typeof r.type === 'string' && L.tiles[r.cy * L.w + r.cx] !== T.WALL, 'room type and centre');
  }
});

test('generation is deterministic for a seed', () => {
  for (const realm of REALMS) {
    const a = generate(realm, seededRng(42)), b = generate(realm, seededRng(42));
    assert.deepEqual([...a.tiles], [...b.tiles]); assert.deepEqual(a.enemies, b.enemies); assert.deepEqual(a.props, b.props);
  }
});

test('every chest can be opened: a reachable tile lies beside it with chests and props blocking', async () => {
  const { generate, bfs, DIRS } = await import('../src/world/maze.js');
  const { REALMS } = await import('../src/world/data.js');
  const { seededRng } = await import('../src/rng.js');
  for (const realm of REALMS) for (let s = 1; s <= 150; s++) {
    const L = generate(realm, seededRng(s)), solid = new Set([...L.chests, ...(L.props || [])].map(c => c.y * L.w + c.x));
    const r = bfs(L, L.start.x, L.start.y, (x, y) => solid.has(y * L.w + x));
    for (const c of L.chests) assert.ok(DIRS.some(([dx, dy]) => r.dist[(c.y + dy) * L.w + c.x + dx] >= 0), `${realm.id} ${s}: chest ${c.x},${c.y} boxed in`);
  }
});
