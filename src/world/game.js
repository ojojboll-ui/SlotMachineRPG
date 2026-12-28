// The dungeon crawl: a run, a realm, and Doom RPG style turns. Walking, turning and using items are free; only
// combat and chests spin the reels. Every function here reads slot results and never changes them, and nothing
// depends on the bet: credits move only in src/slot/session.js.
//
// Enemies are deterministic: at the end of every enemy phase each awake enemy plans what it will do next and shows it
// in e.intent; in the next enemy phase it does exactly that (or what is left of it if the hunter moved). The
// randomness lives in the reels. See src/world/strike.js for the strike window (take, respin, gamble).
//
// e.intent = { kind, dmg, tiles?, target?, threat }
//   kind    'strike'  melee blow next phase (step away: it pursues one tile and strikes for half, drowned full)
//           'aim'     ranged: fires next phase if its line to you still holds (corners, closed doors, pillars and other
//                     enemies break it)
//           'lunge'   bounds up to 2 tiles and strikes in the same phase
//           'windup'  smash / sweep / charge next phase over `tiles` ([[x, y]...]); stand elsewhere. charge: true for
//                     the Antlered Shepherd's line charge.
//           'heal'    mends enemy `target` (an enemy id) for dmg
//           'summon'  a minion appears on tiles[0] next phase (stand on it, or kill the caster, to stop it)
//           'grasp'   That Which Waits Below drags you next to it next phase unless you break its line of sight
//           'shroud'  the Widow hides in paper next phase (2 turns: only blade and scatter bite, she moves each turn)
//           'move'    walks (retreat: true when a ranged enemy backs off)
//           'idle'    nothing (stunned: n when stunned)
//   dmg     damage the action does if it lands (heal amount for 'heal')
//   target  'player' for attacks, an enemy id for heals
//   threat  true if the action hurts the hunter when nothing changes before the enemy phase
//
// Events (ev arrays returned by step, turn, useMedkit, castSpell, resolveAttack, resolveChest, applyStrike):
//   msg {text}, sfx {name}, bump, move, door {x, y}, loot {text, loot?, sfx?}, key {key, text}, weapon {text, sfx},
//   heal {n}, wake {enemy}, stunned {enemy}, spell {key, text}, enemyHeal {enemy, ally, n}, summon {enemy, minion, text},
//   hurt {enemy, n, mod, warded?, pierce?, spill?, slam?, riposte?, burst?}, miss {enemy}, kill {enemy, text},
//   strike {fx, enemy, weapon, kind}, death, exit
//   enemyAtk {enemy, hit, dmg, blocked, warded, ranged, intent, pursuit?, lunge?, smash?, charge?}
//     hit is false when a smash, sweep or charge lands on empty floor
// New in this version:
//   aimLost {enemy}                         an aim was wasted: its line to you broke
//   knockback {enemy, from:[x,y], to:[x,y]|null, slam: enemy|null}   coach gun push (to null: slammed into something)
//   pierce {from: enemy, enemy}             rifle round went through into the next enemy on the line
//   spill {from: enemy, enemy, n}           overkill line damage spilt onto the nearest other enemy in view
//   riposte {enemy, n}                      the sabre returned a melee blow
//   noise {n, woke}                         gunfire or a spell woke `woke` sleeping enemies within n steps
//   phase {enemy, text}                     a boss enters its second phase
//   charge {enemy, from:[x,y], to:[x,y]}    the Antlered Shepherd charged along a line
//   pulled {enemy, from:[x,y], to:[x,y]}    That Which Waits Below dragged the hunter
//   shroud {enemy, text}                    the Widow hid in paper
//   teleport {enemy, from:[x,y], to:[x,y]}  the shrouded Widow moved
//   burst {enemy, dmg}                      a vengeful elite burst on death; dmg is what the hunter took (0 if clear)
//   steady {n}                              a whiff: the next strike that lands gets +n
//   door may carry {enemy}: an enemy opened it
//   ward {enemy}                            a warded elite's sigil halved a hit (also hurt.warded)

import { HERO, STEADY, WEAPONS, WEAPON_ORDER, ENEMIES, ELITE, ELITES, ELITE_ORDER, REALMS, KEY_NAMES, LINE_HIT, LINE_WARD,
         LINE_HEAL, LINE_TOME, TOME_STUN, ROW_TOME, ROW_WARD, EYE_HIT, SILVER_HIT, SILVER_GRAND, CHEST, SPELLS, SPELL_ORDER,
         AMMO_NAMES, WEAK_MULT, RESIST_MULT } from './data.js';
import { generate, bfs, T, DIRS, isDoorTile, makeEnemy } from './maze.js';
import { seededRng } from '../rng.js';

export function newRun(seed) {
  return {
    seed, realm: 0, hp: HERO.hp, maxHp: HERO.hp, medkits: HERO.startMedkits, bullets: HERO.startBullets,
    shells: 0, cartridges: 0, spells: { banish: 1, flame: 0, leech: 0, dread: 0 }, ward: 0, hone: 0,
    weapon: 'revolver', weapons: { sabre: true, revolver: true, shotgun: false, rifle: false }, target: null,
    stats: { kills: 0, chests: 0, spins: 0, dealt: 0, taken: 0, steps: 0 },
    level: null, turn: 0, block: 0, steady: 0, riposte: 0, over: false, won: false,
  };
}

/** Build the realm the run is in. The meta RNG is derived from the run seed and the realm, never from game RNG. */
export function enterRealm(run) {
  const realm = REALMS[run.realm], rng = seededRng(run.seed * 31 + run.realm * 977 + 7);
  const L = generate(realm, rng);
  L.realm = realm; L.keys = {}; L.doors = {}; L.seen = new Uint8Array(L.w * L.h); L.rng = rng.u32();
  L.player = { ...L.start };
  run.level = L; run.block = 0; run.riposte = 0; run.steady = run.steady || 0; run.ward = Math.min(run.ward, 10);
  makeElites(run, seededRng(run.seed * 131 + run.realm * 7919 + 3));
  reveal(run);
  return L;
}

/** One elite per pack in zone 2 (the forest: zone 1 and up, half the packs). Packs are e.group, else the room. */
function makeElites(run, rng) {
  const L = run.level, realm = L.realm, packs = new Map();
  for (const e of L.enemies) {
    if (ENEMIES[e.type].boss) continue;
    const z = e.zone ?? (L.zone ? L.zone[e.y * L.w + e.x] : -1);
    const forest = realm.id === 'forest';
    if (z < (forest ? ELITE.forestZone : 2)) continue;
    const g = e.group ?? -1, key = g >= 0 ? 'g' + g : 'r' + (L.roomOf ? L.roomOf[e.y * L.w + e.x] : e.id);
    (packs.get(key) || packs.set(key, []).get(key)).push(e);
  }
  for (const [, pack] of [...packs.entries()].sort((a, b) => a[1][0].id - b[1][0].id)) {
    const forest = realm.id === 'forest';
    if (forest && rng.int(100) >= ELITE.forestChance) continue;
    if (pack.length < 2 && !forest) { if (rng.int(100) >= 50) continue; }
    const e = rng.pick(pack.slice().sort((a, b) => a.id - b.id));
    const D = ENEMIES[e.type];
    let affix = rng.pick(ELITE_ORDER);
    if (affix === 'shepherd' && pack.length < 2) affix = 'warded';
    if (affix === 'frenzied' && D.pattern === 'brute') affix = 'vengeful';
    e.elite = affix; e.maxHp = e.hp = Math.round(D.hp * ELITE.hpMult);
  }
}

const metaRng = L => { const r = seededRng(L.rng); L.rng = r.u32(); return r; };

export const tileAt = (L, x, y) => (x < 0 || y < 0 || x >= L.w || y >= L.h ? T.WALL : L.tiles[y * L.w + x]);
export const doorOpen = (L, x, y) => (L.doors[y * L.w + x] || 0) >= 1;
const propSet = L => L._props || (L._props = new Set((L.props || []).map(p => p.y * L.w + p.x)));
/** Solid set dressing: blocks movement like a chest, never sight. */
export const propAt = (L, x, y) => propSet(L).has(y * L.w + x);
export function passable(L, x, y) {
  const t = tileAt(L, x, y);
  if (t === T.WALL || t === T.EXIT) return false;
  if (isDoorTile(t)) return doorOpen(L, x, y);
  return !propAt(L, x, y);
}
const opaque = (L, x, y) => { const t = tileAt(L, x, y); return t === T.WALL || t === T.EXIT || (isDoorTile(t) && !doorOpen(L, x, y)); };
export const enemyAt = (L, x, y) => L.enemies.find(e => !e.dead && e.x === x && e.y === y);
export const chestAt = (L, x, y) => L.chests.find(c => c.x === x && c.y === y);
const blocked = (L, x, y) => !passable(L, x, y) || !!enemyAt(L, x, y) || !!chestAt(L, x, y);
const free = (L, x, y) => !blocked(L, x, y) && !(L.player.x === x && L.player.y === y);

/** Tiles in a line from a to b, both ends excluded, are all see-through. */
export function lineOfSight(L, ax, ay, bx, by) {
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3;
  for (let i = 1; i < n; i++) {
    const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n);
    if ((x !== ax || y !== ay) && (x !== bx || y !== by) && opaque(L, x, y)) return false;
  }
  return true;
}
/** The tiles on the line from a to b, ends excluded, in order. */
function lineTiles(ax, ay, bx, by) {
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3, out = [];
  for (let i = 1; i < n; i++) {
    const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n);
    if ((x === ax && y === ay) || (x === bx && y === by)) continue;
    const l = out[out.length - 1]; if (!l || l[0] !== x || l[1] !== y) out.push([x, y]);
  }
  return out;
}
/** A shot from enemy e to the hunter: line of sight and no other enemy in the way. */
export function clearShot(L, e) {
  const p = L.player;
  if (!lineOfSight(L, e.x, e.y, p.x, p.y)) return false;
  return !lineTiles(e.x, e.y, p.x, p.y).some(([x, y]) => enemyAt(L, x, y));
}

/** Mark what the hunter can see on the minimap: a short radius with line of sight. */
export function reveal(run) {
  const L = run.level, p = L.player, R = 9;
  for (let y = p.y - R; y <= p.y + R; y++) for (let x = p.x - R; x <= p.x + R; x++) {
    if (x < 0 || y < 0 || x >= L.w || y >= L.h) continue;
    if (lineOfSight(L, p.x, p.y, x, y)) L.seen[y * L.w + x] = 1;
  }
}

export const weapon = run => WEAPONS[run.weapon];
export const ammoOf = (run, w = run.weapon) => (WEAPONS[w].ammo ? run[WEAPONS[w].ammo] : Infinity);
export const reach = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));   // tiles, diagonals count as one

/** Is the enemy in front of the hunter (within 45 degrees of the facing) and in sight? */
export function inView(L, e, max = 10) {
  const p = L.player, [fx, fy] = DIRS[p.dir], dx = e.x - p.x, dy = e.y - p.y;
  const fwd = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
  if (fwd <= 0 || side > fwd || reach(p, e) > max) return false;
  if (reach(p, e) === 1 && side === 1 && opaque(L, p.x + fx, p.y + fy) && opaque(L, e.x - fx, e.y - fy)) return false;   // round a corner
  return lineOfSight(L, p.x, p.y, e.x, e.y);
}

/** Enemies the hunter could aim at within range, nearest first. */
export function targets(run, range = weapon(run).range) {
  const L = run.level, p = L.player;
  return L.enemies.filter(e => !e.dead && inView(L, e, range)).sort((a, b) => reach(p, a) - reach(p, b) || a.id - b.id);
}

/** The chosen target if it can still be hit, else the nearest one. */
export function currentTarget(run, range) {
  const list = targets(run, range), t = list.find(e => e.id === run.target) || list[0] || null;
  run.target = t ? t.id : run.target;
  return t;
}
export function cycleTarget(run) {
  const list = targets(run); if (!list.length) return null;
  const i = list.findIndex(e => e.id === run.target), t = list[(i + 1) % list.length];
  run.target = t.id; return t;
}
export function setTarget(run, e) { run.target = e ? e.id : null; }

/** What pressing ATTACK would hit, or why it cannot. */
export function attackTarget(run) {
  const W = weapon(run);
  if (ammoOf(run) <= 0) return { why: `No ${AMMO_NAMES[W.ammo]} for the ${W.name.toLowerCase()}.` };
  const t = currentTarget(run);
  if (t) return { enemy: t, dist: reach(run.level.player, t) };
  if (targets(run, 10).length) return { why: `Out of reach for the ${W.name.toLowerCase()}.` };
  return { why: 'Nothing to strike.' };
}

export function chestAhead(run) {
  const L = run.level, p = L.player, [dx, dy] = DIRS[p.dir], c = chestAt(L, p.x + dx, p.y + dy);
  return c && !c.open ? c : null;
}

export function cycleWeapon(run) {
  const i = WEAPON_ORDER.indexOf(run.weapon), n = WEAPON_ORDER.length;
  for (let k = 1; k <= n; k++) {
    const w = WEAPON_ORDER[(i + k) % n];
    if (run.weapons[w] && (ammoOf(run, w) > 0 || k === n)) { run.weapon = w; return w; }
  }
  return run.weapon;
}

export function turn(run, d) { const p = run.level.player; p.dir = (p.dir + d + 4) % 4; reveal(run); return { ev: [] }; }

/** Step forward (0), right (1), back (2) or left (3) relative to facing. */
export function step(run, rel) {
  const L = run.level, p = L.player, d = (p.dir + rel) % 4, [dx, dy] = DIRS[d], nx = p.x + dx, ny = p.y + dy;
  const t = tileAt(L, nx, ny), ev = [];
  if (t === T.EXIT) {
    if (p.x !== L.exit.cx || p.y !== L.exit.cy) return { ev: [{ type: 'msg', text: 'A way out, but not from this side.' }], blocked: true };
    const boss = L.enemies.find(e => ENEMIES[e.type].boss);
    if (boss && !boss.dead) return { ev: [{ type: 'msg', text: 'Not while the guardian lives.' }], blocked: true };
    return { ev: [{ type: 'exit' }], exit: true };
  }
  if (isDoorTile(t) && !doorOpen(L, nx, ny)) {
    if (t !== T.DOOR) {
      const key = t === T.LOCK_BRASS ? 'brass' : 'bone';
      if (!L.keys[key]) return { ev: [{ type: 'msg', text: `Locked. It needs the ${KEY_NAMES[key].toLowerCase()}.` }, { type: 'sfx', name: 'error' }], blocked: true };
      ev.push({ type: 'msg', text: `The ${KEY_NAMES[key].toLowerCase()} turns.` });
    }
    L.doors[ny * L.w + nx] = 0.001;     // the renderer slides it open
    ev.push({ type: 'door', x: nx, y: ny });
    return { ev: ev.concat(endTurn(run)) };
  }
  const c = chestAt(L, nx, ny);
  if (c) return { ev: [{ type: 'msg', text: c.open ? 'An empty chest.' : 'A chest. Open it to spin the reels.' }], blocked: true };
  const e = enemyAt(L, nx, ny);
  if (e) return { ev: [{ type: 'msg', text: `The ${ENEMIES[e.type].name.toLowerCase()} blocks the way.` }], blocked: true };
  if (!passable(L, nx, ny)) return { ev: [{ type: 'bump' }], blocked: true };
  p.x = nx; p.y = ny; run.stats.steps++;
  ev.push({ type: 'move' });
  for (const k of L.pickups.filter(k => k.x === nx && k.y === ny)) { L.pickups.splice(L.pickups.indexOf(k), 1); ev.push(takePickup(run, k)); }
  reveal(run);
  return { ev: ev.concat(endTurn(run)) };
}

const PICKUP = {
  medkit: run => { run.medkits++; return ['A medkit.', 'heal']; },
  bullets: (run, n = 6) => { run.bullets += n; return [`${n} revolver rounds.`, 'coin']; },
  shells: (run, n = 4) => { run.shells += n; return [`${n} shotgun shells.`, 'coin']; },
  cartridges: (run, n = 2) => { run.cartridges += n; return [`${n} rifle cartridges.`, 'coin']; },
  shotgun: run => { const had = run.weapons.shotgun; run.weapons.shotgun = true; run.shells += 6; if (!had) run.weapon = 'shotgun'; return [had ? '6 shotgun shells.' : 'A coach gun! Two barrels, wide spread.', had ? 'coin' : 'winBig', !had]; },
  rifle: run => { const had = run.weapons.rifle; run.weapons.rifle = true; run.cartridges += 4; return [had ? '4 rifle cartridges.' : 'An elephant rifle! It reaches across any room.', had ? 'coin' : 'winBig', !had]; },
};
for (const k of SPELL_ORDER) PICKUP[k] = run => { run.spells[k]++; return [`A page of black magic: ${SPELLS[k].name}.`, 'curse']; };

function takePickup(run, k) {
  if (k.kind === 'brass' || k.kind === 'bone') { run.level.keys[k.kind] = true; return { type: 'key', key: k.kind, text: `The ${KEY_NAMES[k.kind].toLowerCase()}!` }; }
  const [text, sfx, big] = (PICKUP[k.kind] || PICKUP.bullets)(run, k.n);
  return { type: big ? 'weapon' : 'loot', text, sfx };
}

export function useMedkit(run) {
  if (run.medkits <= 0) return { ev: [{ type: 'msg', text: 'No medkits left.' }, { type: 'sfx', name: 'error' }], blocked: true };
  if (run.hp >= run.maxHp) return { ev: [{ type: 'msg', text: 'You are not hurt.' }], blocked: true };
  run.medkits--; const h = Math.min(run.maxHp - run.hp, HERO.medkitHeal); run.hp += h;
  return { ev: [{ type: 'heal', n: h }, { type: 'msg', text: `Bandaged. +${h} health.` }].concat(endTurn(run)) };
}

/** Black magic: no spin, but the dark moves afterwards. */
export function castSpell(run, key) {
  const S = SPELLS[key], L = run.level;
  if (!run.spells[key]) return { ev: [{ type: 'msg', text: `You know no ${S.name}.` }, { type: 'sfx', name: 'error' }], blocked: true };
  const hit = S.all ? targets(run, 8) : [currentTarget(run, 8)].filter(Boolean);
  if (!hit.length) return { ev: [{ type: 'msg', text: 'Nothing in sight to curse.' }], blocked: true };
  run.spells[key]--;
  const ev = [{ type: 'spell', key, text: S.name + '.' }];
  for (const e of hit) {
    if (e.dead) continue;
    if (S.stun) { e.stun = Math.max(e.stun, S.stun); e.awake = true; e.intent = idleIntent(e); ev.push({ type: 'stunned', enemy: e }); }
    if (S.dmg) {
      const before = e.hp; ev.push(...hurt(run, e, S.dmg, 'magic'));
      if (S.leech) { const h = Math.min(run.maxHp - run.hp, before - Math.max(0, e.hp)); run.hp += h; if (h) ev.push({ type: 'heal', n: h }); }
    }
  }
  if (S.noise) ev.push(...noise(run, S.noise));
  return { ev: ev.concat(endTurn(run)) };
}

export function nearestVisible(run, range) {
  const L = run.level, p = L.player;
  let best = null, bd = 1e9;
  for (const e of L.enemies) {
    if (e.dead) continue;
    const d = reach(p, e);
    if (d <= range && d < bd && lineOfSight(L, p.x, p.y, e.x, e.y)) { best = e; bd = d; }
  }
  return best;
}

/** Weakness: 'weak' (double), 'resist' (half) or '' for an attack kind against an enemy. */
export function affinity(e, kind) {
  const D = ENEMIES[e.type];
  if (e.shroud > 0 && kind) return kind === 'blade' || kind === 'scatter' ? 'weak' : 'resist';
  return kind && D.weak && D.weak.includes(kind) ? 'weak' : kind && D.resist && D.resist.includes(kind) ? 'resist' : '';
}
const MULT = { weak: WEAK_MULT, resist: RESIST_MULT, '': 1 };

/** What n raw damage of a kind does to e right now, without changing anything. */
export function damageOn(e, n, kind) {
  const mod = affinity(e, kind);
  let d = n * MULT[mod];
  const warded = e.elite === 'warded' && !e.wardBroken && d > 0;
  if (warded) d /= 2;
  return { n: Math.max(0, Math.round(d)), mod, warded };
}
/** The least raw damage of a kind that kills e. */
export function rawToKill(e, kind) {
  let lo = 1, hi = 4096;
  while (lo < hi) { const m = (lo + hi) >> 1; if (damageOn(e, m, kind).n >= e.hp) hi = m; else lo = m + 1; }
  return lo;
}

function hurt(run, e, n, kind, tag) {
  const L = run.level, dm = damageOn(e, n, kind), real = Math.min(e.hp, dm.n);
  if (dm.warded) e.wardBroken = true;
  e.hp -= real; e.awake = true; run.stats.dealt += real;
  const ev = [{ type: 'hurt', enemy: e, n: real, mod: dm.mod, ...(dm.warded ? { warded: true } : {}), ...(tag ? { [tag]: true } : {}) }];
  if (dm.warded) ev.push({ type: 'ward', enemy: e });
  const D = ENEMIES[e.type];
  if (e.hp <= 0) {
    e.dead = true; run.stats.kills++; e.intent = null;
    ev.push({ type: 'kill', enemy: e, text: `The ${(e.elite ? ELITES[e.elite].name + ' ' : '') + D.name.toLowerCase()} falls.` });
    const d = D.drops;
    if (d) L.pickups.push({ x: e.x, y: e.y, kind: d, n: d === 'bullets' ? 3 : 1 });
    if (e.elite) {
      const kind = seededRng((L.rng ^ Math.imul(e.id + 1, 2654435761)) >>> 0).weighted(ELITE.drops);
      const spot = d ? dropSpot(L, e) : [e.x, e.y];
      L.pickups.push({ x: spot[0], y: spot[1], kind, n: kind === 'shells' ? 2 : undefined });
      if (e.elite === 'vengeful') ev.push(...burst(run, e));
    }
    if (D.boss) ev.push({ type: 'msg', text: 'The way out stands open.' });
  } else if (D.boss && !e.phase2 && e.hp <= e.maxHp / 2) {
    e.phase2 = true;
    const text = { stag: 'The Shepherd lowers its antlers.', widow: 'The paper around the Widow rustles and folds.', waiter: 'Something below reaches up.' }[e.type] || `${D.name} rages.`;
    ev.push({ type: 'phase', enemy: e, text });
  }
  return ev;
}
function dropSpot(L, e) {
  for (const [dx, dy] of [[0, 0], ...DIRS]) {
    const x = e.x + dx, y = e.y + dy;
    if (passable(L, x, y) && !chestAt(L, x, y) && !(L.player.x === x && L.player.y === y) && !L.pickups.some(k => k.x === x && k.y === y)) return [x, y];
  }
  return [e.x, e.y];
}

/** A vengeful elite bursts: damage on every tile around it, the hunter included. */
function burst(run, e) {
  const L = run.level, p = L.player, n = ELITES.vengeful.dmg, ev = [];
  let took = 0;
  if (reach(e, p) === 1) took = takeDamage(run, n).dmg;
  ev.push({ type: 'burst', enemy: e, dmg: took });
  for (const o of L.enemies) if (!o.dead && o !== e && reach(o, e) === 1) ev.push(...hurt(run, o, n, '', 'burst'));
  if (run.hp <= 0 && !run.over) { run.over = true; ev.push({ type: 'death' }); }
  return ev;
}

/** Damage to the hunter: the turn's block first, then the lasting ward. */
function takeDamage(run, n) {
  const out = { blocked: 0, warded: 0, dmg: 0 };
  out.blocked = Math.min(run.block, n); n -= out.blocked; run.block -= out.blocked;
  out.warded = Math.min(run.ward, n); n -= out.warded; run.ward -= out.warded;
  out.dmg = Math.min(run.hp, n); run.hp -= out.dmg; run.stats.taken += out.dmg;
  return out;
}

/** Noise: every sleeping enemy within n steps wakes, with its pack. */
export function noise(run, n) {
  if (!n) return [];
  const L = run.level, p = L.player, ev = [];
  // a locked door keeps the sound in: what sleeps behind it could not come anyway
  const { dist } = bfs(L, p.x, p.y, (x, y, t) => (t === T.LOCK_BRASS || t === T.LOCK_BONE) && !doorOpen(L, x, y));
  let woke = 0;
  for (const e of L.enemies) {
    if (e.dead || e.awake) continue;
    const d = dist[e.y * L.w + e.x];
    if (d >= 0 && d <= n) { const before = ev.length; wake(L, e, ev); woke += ev.length - before; }
  }
  return woke ? [{ type: 'noise', n, woke }, ...ev] : [];
}

// -----------------------------------------------------------------------------------------------------------------
// Spins. The UI plays the spin through the slot session first (the outcome is settled and saved before it is shown),
// then hands the result here. With the strike window (strike.js) the result is previewed, maybe respun or gambled,
// and then committed.
// -----------------------------------------------------------------------------------------------------------------

/**
 * How a slot result strikes, for the weapon drawn. Pure: no state changes.
 * lineMult: the gamble's multiplier on every line effect (1, 2, 4, 8; 0 after a lost gamble). The middle row, the
 * Eye and Hold & Spin always stay. The Elder Sign crit needs lineMult > 0 and is not itself multiplied.
 */
export function strikeOf(run, res, weaponKey = run.weapon, lineMult = 1) {
  const o = res.outcome, row = o.grid[1], W = WEAPONS[weaponKey];
  const fx = { row: [], lines: [], eye: 0, hold: 0, crit: 1, dmg: 0, block: 0, heal: 0, stun: 0, lineMult,
    rowDmg: 0, lineDmg: 0, lineBlock: 0, lineHeal: 0, raw: 0, steady: 0, riposte: 0 };
  for (let c = 0; c < 5; c++) {
    const s = row[c];
    if (s === W.key) fx.row.push({ c, dmg: W.row + (weaponKey === 'sabre' ? run.hone : 0) });
    else if (s === 'tome') fx.row.push({ c, dmg: ROW_TOME });
    else if (s === 'shield') fx.row.push({ c, block: W.wardRow || ROW_WARD });
  }
  for (const w of o.wins) {
    const ln = { line: w.line, sym: w.sym, n: w.n };
    if (w.sym === 'sword' || w.sym === 'fire') ln.dmg = (LINE_HIT[w.n] + (w.sym === 'sword' ? run.hone * 2 : 0)) * lineMult;
    else if (w.sym === 'shield') ln.block = LINE_WARD[w.n] * lineMult;
    else if (w.sym === 'flask') ln.heal = LINE_HEAL[w.n] * lineMult;
    else if (w.sym === 'tome') { ln.dmg = LINE_TOME[w.n] * lineMult; ln.stun = lineMult > 0 ? TOME_STUN[w.n] : 0; }
    else if (w.sym === 'crown') { ln.crit = lineMult > 0 ? (w.n === 5 ? 3 : 2) : 1; fx.crit = Math.max(fx.crit, ln.crit); }
    fx.lines.push(ln);
  }
  fx.eye = o.expanded.length * EYE_HIT;
  if (res.hold) fx.hold = res.hold.coins * SILVER_HIT + (res.hold.full ? SILVER_GRAND : 0);
  fx.rowDmg = fx.row.reduce((a, x) => a + (x.dmg || 0), 0);
  fx.lineDmg = fx.lines.reduce((a, x) => a + (x.dmg || 0), 0);
  fx.raw = (fx.rowDmg + fx.lineDmg + fx.eye) * fx.crit + fx.hold;
  fx.steady = fx.raw > 0 ? run.steady || 0 : 0;
  fx.dmg = fx.raw + fx.steady;
  const rowBlock = fx.row.reduce((a, x) => a + (x.block || 0), 0);
  fx.lineBlock = fx.lines.reduce((a, x) => a + (x.block || 0), 0);
  fx.block = rowBlock + fx.lineBlock;
  fx.lineHeal = fx.heal = fx.lines.reduce((a, x) => a + (x.heal || 0), 0);
  fx.stun = fx.lines.reduce((a, x) => Math.max(a, x.stun || 0), 0);
  if (W.riposte && rowBlock > 0) fx.riposte = W.riposte;
  return fx;
}

/** Can the hunter fight a free spin? The target is the enemy ahead, else the nearest one in sight. */
export function freeSpinTarget(run, prev) {
  if (prev && !prev.dead && inView(run.level, prev, 10)) return prev;
  return currentTarget(run, 10) || nearestVisible(run, 9);
}

/** The enemies on the line from the hunter through e and beyond, in order, up to `range`, stopping at walls. */
function lineBeyond(L, e, range) {
  const p = L.player, dx = e.x - p.x, dy = e.y - p.y, k = Math.max(Math.abs(dx), Math.abs(dy)) || 1, out = [];
  const far = { x: p.x + Math.round(dx * range / k), y: p.y + Math.round(dy * range / k) };
  let past = false;
  for (const [x, y] of lineTiles(p.x, p.y, far.x, far.y).concat([[far.x, far.y]])) {
    if (x === e.x && y === e.y) { past = true; continue; }
    if (opaque(L, x, y)) break;
    if (!past) continue;
    const o = enemyAt(L, x, y); if (o && o !== e) out.push(o);
  }
  return out;
}

/**
 * Commit a strike on the board: damage, spread, pierce, knockback, spill, block, heal, riposte, ammo, noise and
 * the whiff pity. No enemy turn. Used by applyStrike (strike.js) and resolveAttack.
 * spinKind: the kind of the spin that opened the strike ('spin' spends a round of ammunition).
 */
export function commitStrike(run, res, target, lineMult = 1, spinKind = res.kind) {
  const L = run.level, W = weapon(run), fx = strikeOf(run, res, run.weapon, lineMult);
  const ev = [{ type: 'strike', fx, enemy: target, weapon: run.weapon, kind: res.kind }];
  run.stats.spins++;
  if (spinKind === 'spin' && W.ammo) run[W.ammo] = Math.max(0, run[W.ammo] - 1);
  run.block += fx.block;
  if (fx.riposte) run.riposte = fx.riposte;
  if (fx.heal) { const h = Math.min(run.maxHp - run.hp, fx.heal); run.hp += h; if (h) ev.push({ type: 'heal', n: h }); }
  if (target && !target.dead) {
    if (fx.stun) { target.stun = Math.max(target.stun, fx.stun); target.intent = idleIntent(target); }
    const around = W.spread && fx.dmg > 0 ? L.enemies.filter(e => !e.dead && e !== target && reach(e, target) === 1) : [];
    const queue = W.pierce && fx.dmg > 0 ? lineBeyond(L, target, W.range) : [];
    if (fx.dmg > 0) {
      const need = rawToKill(target, W.kind), excess = Math.max(0, fx.dmg - need);
      ev.push(...hurt(run, target, fx.dmg, W.kind));
      if (excess > 0 && W.pierce) {
        let left = excess, from = target;
        for (const o of queue) {
          if (o.dead || left <= 0) continue;
          const n2 = rawToKill(o, W.kind);
          ev.push({ type: 'pierce', from, enemy: o }, ...hurt(run, o, left, W.kind, 'pierce'));
          left -= n2; from = o;
        }
      } else if (excess > 0 && fx.lineDmg > 0) {
        const spill = Math.round(Math.min(excess, fx.lineDmg * fx.crit) * 0.5);
        const o = spill > 0 && L.enemies.filter(x => !x.dead && x !== target && x.awake && inView(L, x, 10) && !around.includes(x))
          .sort((a, b) => reach(target, a) - reach(target, b) || a.id - b.id)[0];
        if (o) ev.push({ type: 'spill', from: target, enemy: o, n: spill }, ...hurt(run, o, spill, W.kind, 'spill'));
      }
      run.steady = 0;
    } else {
      ev.push({ type: 'miss', enemy: target });
      run.steady = Math.min(STEADY.max, (run.steady || 0) + STEADY.per);
      ev.push({ type: 'steady', n: run.steady });
    }
    for (const e of around) if (!e.dead) ev.push(...hurt(run, e, fx.dmg * W.spread, W.kind));
    if (W.knockback && fx.raw >= W.knockback && !target.dead) ev.push(...knockback(run, target, W.slam));
  }
  if (W.noise && spinKind !== 'free') ev.push(...noise(run, W.noise));
  if (run.hp <= 0 && !run.over) { run.over = true; ev.push({ type: 'death' }); }
  return { ev, fx };
}

function knockback(run, e, slam) {
  const L = run.level, p = L.player, dx = Math.sign(e.x - p.x), dy = Math.sign(e.y - p.y);
  const from = [e.x, e.y], nx = e.x + dx, ny = e.y + dy;
  const ev = [];
  if (!ENEMIES[e.type].unmoved && free(L, nx, ny) && !(dx && dy && opaque(L, e.x + dx, e.y) && opaque(L, e.x, e.y + dy))) {
    e.x = nx; e.y = ny;
    if (e.intent && (e.intent.kind === 'windup' || e.intent.kind === 'strike' || e.intent.kind === 'lunge')) e.intent = { kind: 'move', dmg: 0, threat: false };
    ev.push({ type: 'knockback', enemy: e, from, to: [nx, ny], slam: null });
  } else {
    const other = enemyAt(L, nx, ny);
    ev.push({ type: 'knockback', enemy: e, from, to: null, slam: other || null });
    ev.push(...hurt(run, e, slam, '', 'slam'));
    if (other) ev.push(...hurt(run, other, slam, '', 'slam'));
  }
  return ev;
}

/**
 * Apply an attack spin at once (no strike window). target may be null on a free spin with nobody left in sight.
 * Enemies act afterwards unless the spin awarded or was a free spin or a Hold & Spin.
 */
export function resolveAttack(run, res, target, lineMult = 1, spinKind = res.kind) {
  const { ev, fx } = commitStrike(run, res, target, lineMult, spinKind);
  if (!run.over) ev.push(...afterSpin(run, res));
  return { ev, fx };
}
/** The dark holds still during free spins and Hold & Spin. */
export function afterSpin(run, res) {
  const frozen = res.kind === 'free' || res.freeAward > 0 || !!res.hold;
  if (!frozen) return endTurn(run);
  if (res.freeAward) return [{ type: 'msg', text: `Blood moon! ${res.freeAward} free spins. The dark holds still.` }];
  return [];
}

/** What a chest gives for a slot result. Pure. With the coach gun, gunshot lines also give shells. lineMult as strikeOf. */
export function lootOf(res, run, lineMult = 1) {
  const o = res.outcome, row = o.grid[1], L = { bullets: 0, shells: 0, medkits: 0, ward: 0, maxHp: 0, banish: 0, flame: 0, hone: 0, cartridges: 0 };
  const cnt = k => row.filter(s => s === k).length, m = lineMult;
  L.bullets += cnt('fire') * CHEST.bulletsPerGun;
  L.ward += cnt('shield') * CHEST.wardPerLantern;
  if (cnt('flask') >= CHEST.flasksForMedkit) L.medkits++;
  if (cnt('tome') >= CHEST.tomesForSpell) L.flame++;
  for (const w of o.wins) {
    if (w.sym === 'fire') { L.bullets += CHEST.bulletLine[w.n] * m; if (run && run.weapons.shotgun) L.shells += CHEST.shellLine[w.n] * m; }
    if (w.sym === 'flask') L.medkits += CHEST.medkitLine[w.n] * m;
    if (w.sym === 'shield') L.ward += CHEST.wardLine[w.n] * m;
    if (w.sym === 'crown') L.maxHp += CHEST.hpLine[w.n] * m;
    if (w.sym === 'tome') L.banish += CHEST.spellLine[w.n] * m;
    if (w.sym === 'sword') L.hone += CHEST.honeLine[w.n] * m;
  }
  L.cartridges += o.coins * CHEST.silverPerObol + (res.hold ? res.hold.coins * CHEST.silverPerObol : 0);
  return L;
}

const LOOT_TEXT = { bullets: n => `${n} rounds`, shells: n => `${n} shells`, cartridges: n => `${n} cartridges`, medkits: n => `${n} medkit${n > 1 ? 's' : ''}`,
  ward: n => `ward +${n}`, maxHp: n => `max health +${n}`, banish: n => `${n} sign${n > 1 ? 's' : ''} of banishing`, flame: n => `${n} black flame${n > 1 ? 's' : ''}`, hone: n => `sabre +${n}` };

/** Apply a chest spin. first: the spin that opened the chest (it also gives what the chest holds). */
export function resolveChest(run, res, chest, first, lineMult = 1) {
  const loot = lootOf(res, run, lineMult), ev = [], got = [];
  run.stats.spins++;
  if (first) {
    chest.open = true; run.stats.chests++;
    const L = run.level;
    if (chest.holds === 'brass' || chest.holds === 'bone') { L.keys[chest.holds] = true; ev.push({ type: 'key', key: chest.holds, text: `The ${KEY_NAMES[chest.holds].toLowerCase()}!` }); }
    if (PICKUP[chest.holds]) ev.push(takePickup(run, { kind: chest.holds }));
  }
  for (const k in loot) {
    const n = loot[k]; if (!n) continue;
    if (k === 'maxHp') { run.maxHp += n; run.hp += n; } else if (SPELLS[k]) run.spells[k] += n; else run[k] += n;
    got.push(LOOT_TEXT[k](n));
  }
  ev.push({ type: 'loot', text: got.length ? 'Found ' + got.join(', ') + '.' : (first && chest.holds ? 'Nothing else but dust.' : 'Dust and old bones.'), loot });
  return { ev, loot };
}

// -----------------------------------------------------------------------------------------------------------------
// The enemies' turn: every awake enemy does what it showed, then shows what it will do next.
// -----------------------------------------------------------------------------------------------------------------

const idleIntent = e => ({ kind: 'idle', dmg: 0, threat: false, ...(e.stun > 0 ? { stunned: e.stun } : {}) });

function endTurn(run) {
  const L = run.level, p = L.player, ev = [];
  run.turn++;
  // doors finish opening at once in the rules; the renderer animates them
  for (const k in L.doors) if (L.doors[k] > 0) L.doors[k] = Math.max(L.doors[k], 1);
  for (const e of L.enemies.slice()) {
    if (e.dead) continue;
    const D = ENEMIES[e.type];
    if (!e.awake && reach(e, p) <= D.sight && lineOfSight(L, e.x, e.y, p.x, p.y)) wake(L, e, ev);
    if (!e.awake || !e.intent) continue;     // just woken: it shows its intent first
    if (e.stun > 0) { e.stun--; e.intent = null; ev.push({ type: 'stunned', enemy: e }); continue; }
    e.tick++;
    executeIntent(run, e, ev);
    if (run.hp <= 0) break;
  }
  if (run.hp > 0) {
    for (const e of L.enemies) {           // shepherds mend their pack
      if (e.dead || !e.awake || e.elite !== 'shepherd' || e.stun > 0) continue;
      for (const o of L.enemies) if (!o.dead && o !== e && o.hp < o.maxHp && sameGroup(L, o, e) && lineOfSight(L, e.x, e.y, o.x, o.y)) {
        const n = Math.min(ELITES.shepherd.heal, o.maxHp - o.hp); o.hp += n; ev.push({ type: 'enemyHeal', enemy: e, ally: o, n });
      }
    }
    for (const e of L.enemies) if (!e.dead && e.shroud > 0 && --e.shroud === 0) e.shroudCd = 4;
  }
  run.block = 0; run.riposte = 0;
  for (const e of L.enemies) e.wardBroken = false;
  if (run.hp <= 0) { run.over = true; ev.push({ type: 'death' }); }
  else planIntents(run);
  return ev;
}

/** The pack an enemy belongs to: e.group when the level sets it (-1: alone), else its room. null when alone. */
function groupOf(L, e) {
  if (e.group !== undefined) return e.group >= 0 ? 'g' + e.group : null;
  const r = L.roomOf ? L.roomOf[e.y * L.w + e.x] : -1;
  return r >= 0 ? 'r' + r : null;
}
const sameGroup = (L, a, b) => { const g = groupOf(L, a); return g !== null && g === groupOf(L, b); };

/** One enemy wakes, and its pack with it (e.group when the level says, else everyone in its room). */
function wake(L, e, ev) {
  const g = groupOf(L, e);
  for (const o of L.enemies) {
    if (o.dead || o.awake) continue;
    if (o === e || (g !== null && groupOf(L, o) === g)) { o.awake = true; o.intent = null; ev.push({ type: 'wake', enemy: o }); }
  }
}

/** Plan and show what every awake enemy does next. Called at the end of every enemy phase. */
export function planIntents(run) {
  const L = run.level;
  for (const e of L.enemies) {
    if (e.dead || !e.awake) continue;
    e.intent = e.stun > 0 ? idleIntent(e) : planIntent(run, e);
  }
}

const speedOf = e => ENEMIES[e.type].speed + (e.elite === 'frenzied' ? 1 : 0);
const patternOf = e => (e.elite === 'frenzied' && ENEMIES[e.type].pattern === 'melee' ? 'lunge' : ENEMIES[e.type].pattern);

/** Melee reach: next to the hunter, diagonals too unless both corners are solid. */
function adjacent(L, e) {
  const p = L.player;
  if (reach(e, p) !== 1) return false;
  if (e.x === p.x || e.y === p.y) return true;
  return !opaque(L, e.x, p.y) || !opaque(L, p.x, e.y);
}

function summonType(L, e) {
  const D = ENEMIES[e.type];
  if (D.summon) return D.summon;
  if (e.elite === 'herald') {
    const mate = L.enemies.find(o => o !== e && sameGroup(L, o, e) && ENEMIES[o.type].range === 1 && !ENEMIES[o.type].boss);
    return mate ? mate.type : ENEMIES[e.type].range === 1 ? e.type : 'ghoul';
  }
  return null;
}
function summonDue(L, e) {
  const D = ENEMIES[e.type];
  if (D.summon) return (e.tick + 1) % D.every === 0 && (e.summoned || 0) < 5;
  if (e.elite === 'herald') return (e.tick + 1) % ELITES.herald.every === 0 && (e.summoned || 0) < ELITES.herald.max;
  return false;
}
function summonSpot(L, e) {
  const p = L.player;
  if (L.enemies.filter(o => !o.dead && o.minion).length >= 3) return null;
  const spots = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dy]) => [e.x + dx, e.y + dy])
    .filter(([x, y]) => free(L, x, y) && !(x === L.exit.x && y === L.exit.y));
  if (!spots.length) return null;
  spots.sort((a, b) => (Math.abs(a[0] - p.x) + Math.abs(a[1] - p.y)) - (Math.abs(b[0] - p.x) + Math.abs(b[1] - p.y)));
  return spots[0];
}

/** The three tiles a smash or sweep from e covers, centred on the hunter's tile. */
function arcTiles(L, e) {
  const p = L.player, dx = Math.sign(p.x - e.x), dy = Math.sign(p.y - e.y);
  if (dx && dy) return [[p.x, e.y], [p.x, p.y], [e.x, p.y]];
  if (dx) return [[p.x, p.y - 1], [p.x, p.y], [p.x, p.y + 1]];
  return [[p.x - 1, p.y], [p.x, p.y], [p.x + 1, p.y]];
}

function retreatTile(L, e) {
  const p = L.player;
  let best = null, bs = -1;
  for (const [dx, dy] of DIRS) {
    const x = e.x + dx, y = e.y + dy;
    if (!free(L, x, y)) continue;
    const s = reach({ x, y }, p) * 10 + (lineOfSight(L, x, y, p.x, p.y) ? 5 : 0);
    if (reach({ x, y }, p) > reach(e, p) && s > bs) { bs = s; best = [x, y]; }
  }
  return best;
}

/** The straight line of up to n tiles from e toward the hunter, when the hunter is on it. */
function chargeLine(L, e, n) {
  const p = L.player;
  if (e.x !== p.x && e.y !== p.y) return null;
  const dx = Math.sign(p.x - e.x), dy = Math.sign(p.y - e.y), out = [];
  for (let k = 1; k <= n; k++) {
    const x = e.x + dx * k, y = e.y + dy * k;
    if (!passable(L, x, y) || chestAt(L, x, y)) break;
    out.push([x, y]);
  }
  return out.some(([x, y]) => x === p.x && y === p.y) && reach(e, p) >= 2 ? out : null;
}

function planIntent(run, e) {
  const L = run.level, p = L.player, D = ENEMIES[e.type], d = reach(e, p), pat = patternOf(e);
  const atk = { kind: 'strike', dmg: D.atk, target: 'player', threat: true };
  // summoners call for help every few turns
  if (summonDue(L, e)) { const s = summonSpot(L, e); if (s) return { kind: 'summon', dmg: 0, tiles: [s], threat: false, minion: summonType(L, e) }; }
  // healers mend the most hurt ally in sight
  if (D.heal) {
    const ally = L.enemies.filter(o => !o.dead && o !== e && o.hp <= o.maxHp - 4 && reach(o, e) <= 6 && lineOfSight(L, e.x, e.y, o.x, o.y))
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.id - b.id)[0];
    if (ally) return { kind: 'heal', dmg: Math.min(D.heal, ally.maxHp - ally.hp), target: ally.id, threat: false };
  }
  // bosses in their second phase
  if (e.phase2) {
    if (e.type === 'stag' && !(e.chargeCd > 0)) { const line = chargeLine(L, e, 4); if (line) return { kind: 'windup', dmg: D.charge, tiles: line, charge: true, target: 'player', threat: true }; }
    if (e.type === 'widow' && !(e.shroud > 0) && !(e.shroudCd > 0)) return { kind: 'shroud', dmg: 0, threat: false };
    if (e.type === 'waiter' && d >= 2 && !(e.graspCd > 0) && lineOfSight(L, e.x, e.y, p.x, p.y)) return { kind: 'grasp', dmg: 0, target: 'player', threat: true };
  }
  if (pat === 'sweep') {
    if (d <= D.range && lineOfSight(L, e.x, e.y, p.x, p.y)) return { kind: 'windup', dmg: D.atk, tiles: sweepTiles(L, e), target: 'player', threat: true };
    return { kind: 'idle', dmg: 0, threat: false };
  }
  if (pat === 'brute') {
    if (adjacent(L, e)) return { kind: 'windup', dmg: D.atk, tiles: arcTiles(L, e), target: 'player', threat: true };
    return { kind: 'move', dmg: 0, threat: false };
  }
  if (pat === 'ranged') {
    if (d <= 1 && !e.shroud) { const r = retreatTile(L, e); if (r) return { kind: 'move', dmg: 0, retreat: true, tiles: [r], threat: false }; }
    if (d <= D.range && clearShot(L, e)) return { kind: 'aim', dmg: D.atk, target: 'player', threat: true };
    return { kind: 'move', dmg: 0, threat: false };
  }
  if (adjacent(L, e)) return atk;
  if (pat === 'lunge' && d <= 3) {
    const path = pathTo(L, e, 2);
    if (path) return { kind: 'lunge', dmg: D.atk, tiles: path, target: 'player', threat: true };
  }
  return { kind: 'move', dmg: 0, threat: false };
}

/** A sweep: the hunter's tile and the two beside it, seen from e. */
function sweepTiles(L, e) {
  const p = L.player, dx = p.x - e.x, dy = p.y - e.y;
  if (Math.abs(dx) >= Math.abs(dy)) return [[p.x, p.y - 1], [p.x, p.y], [p.x, p.y + 1]];
  return [[p.x - 1, p.y], [p.x, p.y], [p.x + 1, p.y]];
}

/** The steps (at most n) e would take toward the hunter that end next to the hunter, or null. */
function pathTo(L, e, n) {
  const save = [e.x, e.y], out = [];
  for (let s = 0; s < n && !adjacent(L, e); s++) {
    const nxt = pathStep(L, e); if (!nxt || nxt.door) break;
    e.x = nxt.x; e.y = nxt.y; out.push([nxt.x, nxt.y]);
  }
  const ok = adjacent(L, e);
  [e.x, e.y] = save;
  return ok && out.length ? out : null;
}

function executeIntent(run, e, ev) {
  const L = run.level, p = L.player, D = ENEMIES[e.type], it = e.intent;
  switch (it.kind) {
    case 'strike': {
      if (adjacent(L, e)) { ev.push(...enemyAttack(run, e, D.atk, { intent: 'strike' })); break; }
      walk(L, e, 1, false, ev); // pursuit
      if (adjacent(L, e)) ev.push(...enemyAttack(run, e, D.relentless ? D.atk : Math.ceil(D.atk / 2), { intent: 'strike', pursuit: true }));
      break;
    }
    case 'lunge': {
      walk(L, e, 2, false, ev);
      if (adjacent(L, e)) ev.push(...enemyAttack(run, e, D.atk, { intent: 'lunge', lunge: true }));
      break;
    }
    case 'aim': {
      if (e.shroud > 0) teleport(L, e, ev);
      if (reach(e, p) <= D.range && clearShot(L, e)) ev.push(...enemyAttack(run, e, it.dmg, { intent: 'aim' }));
      else ev.push({ type: 'aimLost', enemy: e });
      break;
    }
    case 'windup': {
      if (it.charge) { ev.push(...charge(run, e, it)); break; }
      const onIt = it.tiles.some(([x, y]) => x === p.x && y === p.y);
      if (onIt) ev.push(...enemyAttack(run, e, it.dmg, { intent: 'windup', smash: true }));
      else ev.push({ type: 'enemyAtk', enemy: e, hit: false, dmg: 0, blocked: 0, warded: 0, ranged: false, intent: 'windup', smash: true });
      break;
    }
    case 'heal': {
      const ally = L.enemies.find(o => o.id === it.target && !o.dead);
      if (ally) { const n = Math.min(it.dmg, ally.maxHp - ally.hp); if (n > 0) { ally.hp += n; ev.push({ type: 'enemyHeal', enemy: e, ally, n }); } }
      break;
    }
    case 'summon': {
      const [x, y] = it.tiles[0];
      if (free(L, x, y) && L.enemies.filter(o => !o.dead && o.minion).length < 3) {
        const m = makeEnemy(it.minion || summonType(L, e), x, y, 100 + L.enemies.length);
        m.awake = true; m.minion = true; m.group = e.group ?? -1; m.intent = null; L.enemies.push(m); e.summoned = (e.summoned || 0) + 1;
        ev.push({ type: 'summon', enemy: e, minion: m, text: `${D.name} calls out of the dark.` });
      }
      break;
    }
    case 'grasp': {
      e.graspCd = 4;
      if (!lineOfSight(L, e.x, e.y, p.x, p.y)) { ev.push({ type: 'aimLost', enemy: e }); break; }
      const spots = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dy]) => [e.x + dx, e.y + dy])
        .filter(([x, y]) => free(L, x, y) && !(x === L.exit.x && y === L.exit.y))
        .sort((a, b) => (Math.abs(a[0] - p.x) + Math.abs(a[1] - p.y)) - (Math.abs(b[0] - p.x) + Math.abs(b[1] - p.y)));
      if (spots.length) {
        const from = [p.x, p.y]; p.x = spots[0][0]; p.y = spots[0][1]; ev.push({ type: 'pulled', enemy: e, from, to: spots[0] });
        for (const k of L.pickups.filter(k => k.x === p.x && k.y === p.y)) { L.pickups.splice(L.pickups.indexOf(k), 1); ev.push(takePickup(run, k)); }
        reveal(run);
      }
      break;
    }
    case 'shroud': {
      e.shroud = 3;                // ticks down at the end of this phase: two full turns
      ev.push({ type: 'shroud', enemy: e, text: 'The Widow folds herself into paper.' });
      break;
    }
    case 'move': {
      if (D.slow && e.tick % 2 === 0) break;
      if (it.retreat && it.tiles) { const [x, y] = it.tiles[0]; if (free(L, x, y)) { e.x = x; e.y = y; } break; }
      if (e.shroud > 0) { teleport(L, e, ev); break; }
      if (guardMove(L, e)) break;
      if (musters(L, e)) break;
      walk(L, e, speedOf(e) + (D.range <= 1 && !D.slow && !D.boss && reach(e, p) > 3 ? 1 : 0), true, ev);   // melee rushes while far off, so a pack arrives together
      break;
    }
    default: break;
  }
  if (e.chargeCd > 0) e.chargeCd--;
  if (e.shroudCd > 0) e.shroudCd--;
  if (e.graspCd > 0 && it.kind !== 'grasp') e.graspCd--;
}

/** Up to n steps toward the hunter; stops when next to the hunter (ranged: when it has a shot). */
function walk(L, e, n, careful, ev) {
  const D = ENEMIES[e.type];
  for (let s = 0; s < n; s++) {
    if (adjacent(L, e)) break;
    if (careful && D.range > 1 && reach(e, L.player) <= D.range && clearShot(L, e)) break;
    const nxt = pathStep(L, e); if (!nxt) break;
    if (nxt.door) { L.doors[nxt.y * L.w + nxt.x] = 1; if (ev) ev.push({ type: 'door', x: nxt.x, y: nxt.y, enemy: e }); break; }   // opening takes the turn
    e.x = nxt.x; e.y = nxt.y;
  }
}

/** Out of the hunter's sight a pack waits (3 turns at most) for its stragglers, then rounds the corner together. */
function musters(L, e) {
  const p = L.player;
  if (e.minion || ENEMIES[e.type].boss || (e.held || 0) >= 3 || lineOfSight(L, e.x, e.y, p.x, p.y)) return false;
  const { dist } = bfs(L, p.x, p.y, (x, y, t) => (t === T.LOCK_BRASS || t === T.LOCK_BONE) && !doorOpen(L, x, y));
  const own = dist[e.y * L.w + e.x];
  if (own < 0 || own > 6) return false;
  const behind = L.enemies.some(o => !o.dead && o.awake && o !== e && !o.stun && sameGroup(L, o, e) && dist[o.y * L.w + o.x] > own + 2 && dist[o.y * L.w + o.x] < own + 9);
  if (behind) e.held = (e.held || 0) + 1;
  return behind;
}

/** A servant steps into the line between the hunter and a ranged pack-mate, if it can do so in one step. */
function guardMove(L, e) {
  if (!ENEMIES[e.type].guard || adjacent(L, e)) return false;
  const p = L.player;
  for (const o of L.enemies) {
    if (o.dead || o === e || !o.awake || ENEMIES[o.type].range <= 1 || reach(o, e) > 4) continue;
    if (!lineOfSight(L, o.x, o.y, p.x, p.y)) continue;
    const line = lineTiles(o.x, o.y, p.x, p.y);
    if (line.some(([x, y]) => x === e.x && y === e.y)) return true;     // already shielding: hold
    const spot = line.find(([x, y]) => Math.abs(x - e.x) + Math.abs(y - e.y) === 1 && free(L, x, y));
    if (spot) { e.x = spot[0]; e.y = spot[1]; return true; }
  }
  return false;
}

function teleport(L, e, ev) {
  const p = L.player;
  let best = null, bd = -1;
  for (let y = Math.max(0, p.y - 6); y <= Math.min(L.h - 1, p.y + 6); y++) for (let x = Math.max(0, p.x - 6); x <= Math.min(L.w - 1, p.x + 6); x++) {
    if (!free(L, x, y) || (L.roomOf && L.roomOf[y * L.w + x] !== L.roomOf[e.y * L.w + e.x])) continue;
    const d = reach({ x, y }, p);
    if (d <= ENEMIES[e.type].range && d > bd && lineOfSight(L, x, y, p.x, p.y)) { bd = d; best = [x, y]; }
  }
  if (best && (best[0] !== e.x || best[1] !== e.y)) { const from = [e.x, e.y]; e.x = best[0]; e.y = best[1]; ev.push({ type: 'teleport', enemy: e, from, to: best }); }
}

function charge(run, e, it) {
  const L = run.level, p = L.player, from = [e.x, e.y], ev = [];
  let hit = false, stopped = false;
  for (const [x, y] of it.tiles) {
    if (x === p.x && y === p.y) { hit = true; break; }
    if (!free(L, x, y)) { stopped = true; break; }
    e.x = x; e.y = y;
  }
  if (!hit && !stopped) {   // ran to the end of its line: did it hit a wall or pillar?
    const [lx, ly] = it.tiles[it.tiles.length - 1], dx = Math.sign(lx - from[0]), dy = Math.sign(ly - from[1]);
    if (!passable(L, e.x + dx, e.y + dy)) stopped = true;
  }
  ev.push({ type: 'charge', enemy: e, from, to: [e.x, e.y] });
  if (hit) ev.push(...enemyAttack(run, e, it.dmg, { intent: 'windup', charge: true }));
  else ev.push({ type: 'enemyAtk', enemy: e, hit: false, dmg: 0, blocked: 0, warded: 0, ranged: false, intent: 'windup', charge: true });
  if (stopped && !hit) { e.stun = 1; ev.push({ type: 'stunned', enemy: e }); }
  e.chargeCd = 3;
  return ev;
}

function enemyAttack(run, e, n, opts = {}) {
  const L = run.level, ranged = reach(e, L.player) > 1;
  const t = takeDamage(run, n);
  const out = { type: 'enemyAtk', enemy: e, hit: true, dmg: t.dmg, blocked: t.blocked, warded: t.warded, ranged, ...opts };
  if (!ranged && run.riposte > 0 && !e.dead && run.hp > 0) {
    const r = run.riposte; run.riposte = 0;
    return [out, { type: 'riposte', enemy: e, n: r }, ...hurt(run, e, r, 'blade', 'riposte')];
  }
  return [out];
}

/**
 * One step toward the hunter. The free path comes first. When pack-mates fill it (a queue in a doorway), the pack
 * closes up behind them, and an enemy that cannot see the hunter sidesteps to a tile that can: packs fan out instead
 * of waiting out of sight. Plain doors are no obstacle; `door: true` marks a step onto a closed one, which opens it.
 */
function pathStep(L, e) {
  const p = L.player, D = ENEMIES[e.type], idx = (x, y) => y * L.w + x;
  const solid = (x, y, t) => ((t === T.LOCK_BRASS || t === T.LOCK_BONE) && !doorOpen(L, x, y)) || propAt(L, x, y) || !!chestAt(L, x, y);
  const route = through => bfs(L, p.x, p.y, (x, y, t) => !(x === e.x && y === e.y) && (solid(x, y, t) || (!through && !!enemyAt(L, x, y)))).dist;
  const steps = [];
  for (const [dx, dy] of DIRS) {
    const x = e.x + dx, y = e.y + dy, t = tileAt(L, x, y);
    if (t === T.WALL || t === T.EXIT || solid(x, y, t) || enemyAt(L, x, y) || (x === p.x && y === p.y)) continue;
    steps.push({ x, y, door: t === T.DOOR && !doorOpen(L, x, y) && D.role !== 'phase' });
  }
  if (!steps.length) return null;
  const sees = q => lineOfSight(L, q.x, q.y, p.x, p.y);
  for (const through of [false, true]) {
    const dist = route(through), here = dist[idx(e.x, e.y)];
    if (here < 0 || here > (through ? 14 : 20)) continue;
    const closer = steps.filter(q => dist[idx(q.x, q.y)] >= 0 && dist[idx(q.x, q.y)] < here);
    if (closer.length) return closer.find(sees) || closer[0];
    if (through && !sees(e)) return steps.find(q => dist[idx(q.x, q.y)] === here + 1 && sees(q)) || null;
  }
  return null;
}

export function nextRealm(run) {
  if (run.realm >= REALMS.length - 1) { run.won = true; run.over = true; return false; }
  run.realm++; enterRealm(run); return true;
}
