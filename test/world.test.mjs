import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, bfs, T } from '../src/world/maze.js';
import { REALMS, ENEMIES } from '../src/world/data.js';
import { seededRng, gameRng } from '../src/rng.js';
import { newRun, enterRealm, strikeOf, lootOf, resolveAttack, step, turn } from '../src/world/game.js';
import * as S from '../src/slot/session.js';

const reach = (L, keys) => bfs(L, L.start.x, L.start.y, (x, y, t) => (t === T.LOCK_BRASS && !keys.brass) || (t === T.LOCK_BONE && !keys.bone));
const ok = (r, L, p) => r.dist[p.y * L.w + p.x] >= 0;

test('every realm is solvable: each key is reachable before the lock it opens', () => {
  for (const realm of REALMS) for (let s = 1; s <= 300; s++) {
    const L = generate(realm, seededRng(s));
    const keyAt = k => L.chests.find(c => c.holds === k) || L.pickups.find(p => p.kind === k);
    const brass = keyAt('brass'), bone = keyAt('bone');
    assert.ok(brass && bone, `keys placed (${realm.id} ${s})`);
    const r0 = reach(L, {}), r1 = reach(L, { brass: true }), r2 = reach(L, { brass: true, bone: true });
    assert.ok(ok(r0, L, brass), `brass key reachable (${realm.id} ${s})`);
    assert.ok(!ok(r0, L, bone), `bone key behind the brass lock (${realm.id} ${s})`);
    assert.ok(ok(r1, L, bone), `bone key reachable with brass (${realm.id} ${s})`);
    const cell = { x: L.exit.cx, y: L.exit.cy };
    assert.ok(!ok(r1, L, cell), `exit behind the bone lock (${realm.id} ${s})`);
    assert.ok(ok(r2, L, cell), `exit reachable with both keys (${realm.id} ${s})`);
    for (const c of L.chests) assert.ok(ok(r2, L, c), 'every chest reachable');
    assert.equal(L.tiles[L.exit.y * L.w + L.exit.x], T.EXIT);
  }
});

test('the dungeon reads slot results and never changes credits', () => {
  const run = newRun(5); enterRealm(run);
  const w = S.newWallet(100000), rng = gameRng();
  for (let i = 0; i < 400; i++) {
    const before = w.balance, res = S.playSpin(w, rng);
    const snap = JSON.stringify(res.outcome);
    strikeOf(run, res); lootOf(res);
    const e = run.level.enemies.find(x => !x.dead);
    run.hp = run.maxHp; resolveAttack(run, res, e);
    assert.equal(JSON.stringify(res.outcome), snap);
    assert.equal(w.balance, before - res.cost + res.win);
    while (S.inFreeSpins(w)) S.playSpin(w, rng);
  }
});

test('walking about never spins and never moves credits', () => {
  const run = newRun(9); enterRealm(run);
  const r = seededRng(3);
  for (let i = 0; i < 500 && !run.over; i++) {
    if (r.int(3) === 0) turn(run, r.pick([-1, 1])); else step(run, 0);
    run.hp = run.maxHp;
  }
  assert.equal(run.stats.spins, 0);
});

test('chests never cut the maze: every open tile stays reachable with both keys', () => {
  for (const realm of REALMS) for (let s = 1; s <= 200; s++) {
    const L = generate(realm, seededRng(s)), chest = new Set(L.chests.map(c => c.y * L.w + c.x));
    const r = bfs(L, L.start.x, L.start.y, (x, y) => chest.has(y * L.w + x));
    for (let i = 0; i < L.tiles.length; i++) if (L.tiles[i] !== T.WALL && L.tiles[i] !== T.EXIT && !chest.has(i)) assert.ok(r.dist[i] >= 0, `${realm.id} ${s}: tile ${i} cut off`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Combat rules on a hand-made arena: intents, weapon effects, props, the strike window.
// ---------------------------------------------------------------------------------------------------------------
import * as G from '../src/world/game.js';
import * as St from '../src/world/strike.js';
import * as M from '../src/slot/machine.js';
import { makeEnemy } from '../src/world/maze.js';
import { playRun, snapshot, summarize, report } from '../tools/bot.mjs';

/** A walled 12x12 room, the hunter at (x, y) facing east, and the given enemies [type, x, y]. */
function arena(px, py, foes, walls = []) {
  const w = 12, h = 12, tiles = new Uint8Array(w * h).fill(T.FLOOR);
  for (let i = 0; i < w; i++) { tiles[i] = tiles[(h - 1) * w + i] = tiles[i * w] = tiles[i * w + w - 1] = T.WALL; }
  for (const [x, y] of walls) tiles[y * w + x] = T.WALL;
  const L = { w, h, tiles, zone: new Int8Array(w * h).fill(0), rooms: [], roomOf: new Int16Array(w * h).fill(0), exit: { x: 0, y: 1, cx: 1, cy: 1 },
    chests: [], pickups: [], doors: {}, keys: {}, seen: new Uint8Array(w * h), rng: 77, realm: REALMS[0], player: { x: px, y: py, dir: 0 },
    enemies: foes.map(([t, x, y], i) => Object.assign(makeEnemy(t, x, y, i + 1), { awake: true })) };
  const run = newRun(1); run.level = L;
  G.planIntents(run);
  return { run, L };
}
/** A slot result with the given middle row and line wins (no free spins, no hold). */
const forged = (row, wins = []) => ({ kind: 'spin', bet: 100, freeAward: 0, hold: null, outcome: { grid: [row.map(() => 'skull'), row, row.map(() => 'skull')], wins, expanded: [], coins: 0, stops: [0, 0, 0, 0, 0] } });
const FIVE_FIRE = forged(['fire', 'fire', 'fire', 'fire', 'fire']);
const BLANK = forged(['skull', 'skull', 'skull', 'skull', 'skull']);

test('melee shows a strike, hits next phase; stepping away turns it into a half-damage pursuit', () => {
  const { run, L } = arena(5, 5, [['ghoul', 6, 5]]);
  const g = L.enemies[0];
  assert.equal(g.intent.kind, 'strike'); assert.equal(g.intent.dmg, ENEMIES.ghoul.atk); assert.ok(g.intent.threat);
  const hp = run.hp; step(run, 2);           // back off one tile west
  assert.equal(run.hp, hp - Math.ceil(ENEMIES.ghoul.atk / 2), 'pursuit at half damage');
  assert.equal(g.x, 5);
});

test('a ranged enemy aims, then fires only if its line still holds', () => {
  const a = arena(2, 5, [['cultist', 6, 5]]);
  assert.equal(a.L.enemies[0].intent.kind, 'aim');
  const hp = a.run.hp; step(a.run, 1);        // sidestep south: still in the open
  assert.equal(a.run.hp, hp - ENEMIES.cultist.atk);
  // a pillar between: stepping behind it wastes the shot
  const b = arena(2, 5, [['cultist', 6, 5]], [[4, 6], [3, 6]]);
  assert.equal(b.L.enemies[0].intent.kind, 'aim');
  const hp2 = b.run.hp; const r = step(b.run, 1);   // to (2, 6): the pillar at (3, 6) and (4, 6) blocks the line
  assert.equal(b.run.hp, hp2, 'no damage behind cover');
  assert.ok(r.ev.some(e => e.type === 'aimLost'));
});

test('a brute winds up over three tiles; stepping out of them makes it smash air', () => {
  const { run, L } = arena(5, 5, [['mass', 6, 5]]);
  const m = L.enemies[0];
  assert.equal(m.intent.kind, 'windup'); assert.equal(m.intent.tiles.length, 3);
  const hp = run.hp; step(run, 2);
  assert.equal(run.hp, hp);
});

test('rifle pierce carries what is left into the next enemy on the line', () => {
  const { run, L } = arena(2, 5, [['ghoul', 4, 5], ['ghoul', 6, 5]]);
  run.weapons.rifle = true; run.weapon = 'rifle'; run.cartridges = 5;
  const [a, b] = L.enemies, out = G.commitStrike(run, FIVE_FIRE, a);
  assert.ok(a.dead);
  assert.ok(out.ev.some(e => e.type === 'pierce' && e.enemy === b));
  assert.ok(b.hp < b.maxHp);
});

test('coach gun knockback pushes, or slams into a wall for +3', () => {
  const a = arena(3, 5, [['servant', 4, 5]]);
  a.run.weapons.shotgun = true; a.run.weapon = 'shotgun'; a.run.shells = 5;
  const s = a.L.enemies[0]; s.hp = s.maxHp = 200;
  const half = forged(['fire', 'fire', 'skull', 'skull', 'skull']);   // 10 raw: knocks back, servant takes it plainly
  G.commitStrike(a.run, half, s);
  assert.deepEqual([s.x, s.y], [5, 5]);
  const b = arena(9, 5, [['servant', 10, 5]]);
  b.run.weapons.shotgun = true; b.run.weapon = 'shotgun'; b.run.shells = 5;
  const t = b.L.enemies[0]; t.hp = t.maxHp = 200;
  const ev = G.commitStrike(b.run, half, t).ev;
  assert.deepEqual([t.x, t.y], [10, 5]);
  assert.ok(ev.some(e => e.type === 'hurt' && e.slam && e.n === 3));
});

test('a whiff steadies the hand for the next strike that lands', () => {
  const { run, L } = arena(5, 5, [['drowned', 6, 5]]);
  run.weapon = 'sabre'; const d = L.enemies[0]; d.hp = d.maxHp = 500;
  G.commitStrike(run, BLANK, d);
  assert.equal(run.steady, 3);
  const before = d.hp; G.commitStrike(run, forged(['sword', 'skull', 'skull', 'skull', 'skull']), d);
  assert.equal(before - d.hp, 3 + 3);
  assert.equal(run.steady, 0);
});

test('props block movement and pathing, never sight', () => {
  const { run, L } = arena(2, 5, [['cultist', 8, 5]]);
  L.props = [{ x: 3, y: 5, kind: 'crate' }];
  assert.equal(G.passable(L, 3, 5), false);
  assert.ok(G.lineOfSight(L, 2, 5, 8, 5));
  const r = step(run, 0);
  assert.ok(r.blocked);
  assert.deepEqual([L.player.x, L.player.y], [2, 5]);
});

test('previewStrike is pure; gamble doubles or wipes line effects but keeps the row', () => {
  const { run, L } = arena(2, 5, [['ghoul', 4, 5], ['ghoul', 6, 5]]);
  const res = forged(['fire', 'skull', 'skull', 'skull', 'skull'], [{ line: 1, sym: 'fire', n: 3, pay10: 6 }]);
  const pend = St.beginStrike(run, res, { target: L.enemies[0] });
  const before = snapshot(run);
  const pv = St.previewStrike(run, pend);
  assert.equal(snapshot(run), before, 'preview changes nothing');
  assert.equal(pv.fx.rowDmg, 5); assert.equal(pv.fx.lineDmg, 6);
  assert.equal(St.previewStrike(run, St.gambleStrike(pend, true)).fx.lineDmg, 12);
  const lost = St.previewStrike(run, St.gambleStrike(pend, false)).fx;
  assert.equal(lost.lineDmg, 0); assert.equal(lost.rowDmg, 5);
  const odds = St.respinReels(run, pend);
  assert.equal(odds.length, 5);
  for (const o of odds) { assert.ok(o.killChance >= 0 && o.killChance <= 1); assert.ok(o.price >= 1); }
});

test('respin, gamble and the strike window never move credits outside the session', () => {
  const run = newRun(11); enterRealm(run);
  const w = S.newWallet(1e9), rng = gameRng();
  for (let i = 0; i < 300 && !run.over; i++) {
    const res = S.playSpin(w, rng); let bal = w.balance;
    const e = run.level.enemies.find(x => !x.dead && !ENEMIES[x.type].boss) || null;
    let pend = St.beginStrike(run, res, { target: e });
    St.previewStrike(run, pend);
    const offers = St.windowOffers(w, pend);
    if (offers.respin) {
      const odds = St.respinReels(run, pend, w), reel = i % 5;
      assert.equal(odds[reel].price, S.respinPriceFor(w, reel));
      assert.equal(w.balance, bal);
      const r2 = S.playRespin(w, rng, reel); bal = w.balance;
      if (r2) pend = St.respinStrike(pend, r2);
    }
    if (w.gamble) { const g = S.playGamble(w, rng, 'red'); bal = w.balance; if (g) pend = St.gambleStrike(pend, g.won); S.collect(w); bal = w.balance; }
    const snap = JSON.stringify(pend.res.outcome);
    run.hp = run.maxHp; St.applyStrike(run, pend);
    assert.equal(w.balance, bal, 'the dungeon moved no credits');
    assert.equal(JSON.stringify(pend.res.outcome), snap);
    while (S.inFreeSpins(w)) S.playSpin(w, rng);
  }
});

test('the bet changes nothing in the dungeon: same seed, bet 100 and 2000, identical run after every turn', () => {
  for (const seed of [3, 8]) {
    const a = [], b = [];
    playRun(seed, { mode: 'smart', bet: 100, onTurn: s => a.push(s) });
    playRun(seed, { mode: 'smart', bet: 2000, onTurn: s => b.push(s) });
    assert.ok(a.length > 50);
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) assert.fail(`seed ${seed}: runs differ at turn ${i}`);
  }
});

test('zone-2 packs get elites', () => {
  let elites = 0;
  for (let s = 1; s <= 20; s++) for (let r = 0; r < 3; r++) {
    const run = newRun(s); run.realm = r; enterRealm(run);
    for (const e of run.level.enemies) if (e.elite) { elites++; assert.ok(e.hp > ENEMIES[e.type].hp); }
  }
  assert.ok(elites > 20, `elites placed (${elites})`);
});

test('bot metrics (smart, blind, random)', () => {
  const N = +(process.env.SIM_RUNS || 40), out = {};
  for (const mode of ['smart', 'blind', 'random']) {
    const res = []; for (let s = 1; s <= N; s++) res.push(playRun(s, { mode }));
    out[mode] = summarize(res);
    console.log(report(mode, out[mode]));
    assert.equal(out[mode].stuck, 0, `${mode} bot never gets stuck`);
  }
  // density: outside boss fights the hunter faces a crowd, not one enemy at a time (was 1.5 and 8% before packs mustered)
  assert.ok(out.smart.around >= 1.95, `awake enemies in sight per attack turn ${out.smart.around}`);
  assert.ok(out.smart.crowd >= 0.27, `turns with three or more in sight ${out.smart.crowd}`);
  assert.ok(out.smart.win >= out.blind.win + 0.25, 'reading intents and weaknesses matters (smart >= blind + 25 pp)');
  assert.ok(out.random.win <= out.blind.win + 0.05, 'random play is no better than blind');
  if (process.env.STRICT_BALANCE) {   // the production lead's targets, for tuning runs (SIM_RUNS=200)
    assert.ok(out.smart.win >= 0.55 && out.smart.win <= 0.85, 'M1 smart');
    assert.ok(out.blind.win <= 0.40, 'M1 blind'); assert.ok(out.random.win <= 0.20, 'M1 random');
    assert.ok(out.smart.inView >= 2.5, 'M2 in view'); assert.ok(out.smart.liveIntents >= 1.3, 'M2 live intents');
  }
});

test('hounds lunge from three tiles; priests show whom they will mend', () => {
  const a = arena(2, 5, [['hound', 5, 5]]);
  assert.equal(a.L.enemies[0].intent.kind, 'lunge');
  const hp = a.run.hp; G.turn(a.run, 1); step(a.run, 3);     // turning is free; stepping is not
  assert.equal(a.run.hp, hp - ENEMIES.hound.atk);
  const b = arena(2, 5, [['priest', 8, 5], ['ghoul', 7, 7]]);
  b.L.enemies[1].hp = 3; G.planIntents(b.run);
  const it = b.L.enemies[0].intent;
  assert.equal(it.kind, 'heal'); assert.equal(it.target, b.L.enemies[1].id);
});

test('the wounded Shepherd charges along a line: sidestep it', () => {
  const { run, L } = arena(2, 5, [['stag', 6, 5]]);
  const s = L.enemies[0]; s.hp = 30; s.phase2 = true; G.planIntents(run);
  assert.equal(s.intent.kind, 'windup'); assert.ok(s.intent.charge);
  const hp = run.hp; step(run, 1);         // sidestep south out of the line
  assert.equal(run.hp, hp);
});

test('gunfire wakes nearby packs; the sabre is silent; packs wake together by group', () => {
  const a = arena(2, 5, [['ghoul', 4, 5], ['ghoul', 9, 9], ['cultist', 5, 3]]);
  for (const e of a.L.enemies.slice(1)) e.awake = false;
  a.L.enemies[1].group = 4; a.L.enemies[2].group = 5;
  a.run.weapon = 'sabre'; G.commitStrike(a.run, BLANK, a.L.enemies[0]);
  assert.ok(!a.L.enemies[1].awake && !a.L.enemies[2].awake, 'sabre makes no noise');
  a.run.weapon = 'revolver'; const ev = G.commitStrike(a.run, BLANK, a.L.enemies[0]).ev;
  assert.ok(ev.some(e => e.type === 'noise'));
  assert.ok(a.L.enemies[2].awake, 'within 6 steps');
  assert.ok(!a.L.enemies[1].awake, 'beyond 6 steps');
});

test('sabre lanterns block 3 each and riposte the first melee blow', () => {
  const { run, L } = arena(5, 5, [['ghoul', 6, 5]]);
  run.weapon = 'sabre'; const g = L.enemies[0]; g.hp = g.maxHp = 100;
  const out = G.resolveAttack(run, forged(['shield', 'shield', 'skull', 'skull', 'skull']), g);
  assert.equal(out.fx.block, 6);
  assert.ok(out.ev.some(e => e.type === 'riposte'));
  assert.equal(g.hp, 100 - 3 * 2, 'riposte is blade, the ghoul is weak to it');
  assert.equal(run.hp, run.maxHp - Math.max(0, ENEMIES.ghoul.atk - 6));
});

test('a vengeful elite bursts on death and hurts the hunter next to it', () => {
  const { run, L } = arena(5, 5, [['ghoul', 6, 5]]);
  const g = L.enemies[0]; g.elite = 'vengeful'; g.hp = 1;
  run.weapon = 'sabre';
  const ev = G.commitStrike(run, forged(['sword', 'skull', 'skull', 'skull', 'skull']), g).ev;
  assert.ok(ev.some(e => e.type === 'burst' && e.dmg === 6));
  assert.equal(run.hp, run.maxHp - 6);
  assert.ok(L.pickups.length >= 1, 'elites always drop something');
});

test('gunfire does not carry through a locked door, and packs open plain ones', () => {
  let locked = 0, opened = 0;
  for (let seed = 1; seed <= 12; seed++) for (const realm of [1, 2]) {
    const run = newRun(seed); run.realm = realm; enterRealm(run);
    const L = run.level;
    G.noise(run, 99);
    for (const e of L.enemies) if (L.zone[e.y * L.w + e.x] > 0) { assert.equal(e.awake, false, 'asleep behind the lock'); locked++; }
    G.planIntents(run);
    for (let t = 0; t < 12 && !opened; t++) { run.hp = run.maxHp; for (const v of G.useMedkit(Object.assign(run, { hp: 1, medkits: 9, maxHp: 9999 })).ev) if (v.type === 'door' && v.enemy) opened++; }
  }
  assert.ok(locked > 50); assert.ok(opened > 0, 'an enemy opened a door');
});

test('every solid prop, pickup and decoration the levels place has a sprite: nothing blocks unseen', async () => {
  const { readFileSync } = await import('node:fs');
  const art = readFileSync(new URL('../src/gfx/sprites.js', import.meta.url), 'utf8').split('export function buildSprites')[1], kinds = new Set();
  for (const realm of REALMS) for (let s = 1; s <= 40; s++) {
    const L = generate(realm, seededRng(s));
    for (const o of [...(L.props || []), ...L.pickups, ...L.decos]) kinds.add({ brass: 'keyBrass', bone: 'keyBone' }[o.kind] || o.kind);
  }
  for (const k of kinds) assert.ok(new RegExp(`\\b${k}: \\{ img`).test(art), `sprite for ${k}`);
});

test('sight is exact and mutual: no peeking between walls that touch at a corner', () => {
  const run = newRun(1); enterRealm(run); const L = run.level;
  L.w = 9; L.h = 9; L.tiles = new Uint8Array(81); L.doors = {};
  L.tiles[4 * 9 + 5] = T.WALL;
  assert.ok(G.lineOfSight(L, 4, 4, 6, 6), 'past one corner');
  L.tiles[5 * 9 + 4] = T.WALL;
  assert.ok(!G.lineOfSight(L, 4, 4, 6, 6), 'not through the crack');
  const r = seededRng(4); for (let i = 0; i < 81; i++) L.tiles[i] = r.int(4) ? T.FLOOR : T.WALL;
  for (let a = 0; a < 81; a++) for (let b = 0; b < 81; b++) assert.equal(G.lineOfSight(L, a % 9, a / 9 | 0, b % 9, b / 9 | 0), G.lineOfSight(L, b % 9, b / 9 | 0, a % 9, a / 9 | 0));
});
