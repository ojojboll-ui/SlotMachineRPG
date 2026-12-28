// A play-testing bot. It plays whole runs with the real rules and the real slot session (respin and gamble included)
// and reports the gameplay metrics of docs/design/gameplay.md section 10.
//
//   node tools/bot.mjs [runs=200] [mode]        mode: smart | blind | random | norespin | all   (or BOT=..., BLIND=1)
//
//   smart     reads intents: heals low, steps out of smash tiles, ducks out of crossfire, weighs every target by
//             threat x kill chance / spins to kill with weaknesses, uses black magic on crowds, respins and gambles
//             in the strike window when that turns a non-kill into a kill
//   norespin  smart, but always takes the strike as it lands
//   blind     nearest target, the weapon in hand (switches only when empty), never ducks, never respins
//   random    a random target with a random loaded weapon

import * as S from '../src/slot/session.js';
import * as M from '../src/slot/machine.js';
import { seededRng } from '../src/rng.js';
import * as G from '../src/world/game.js';
import * as St from '../src/world/strike.js';
import { bfs, T, DIRS } from '../src/world/maze.js';
import { ENEMIES, REALMS, WEAPONS, SPELLS } from '../src/world/data.js';

// The spread of raw strike damage for each weapon, sampled once from the real reels (hone 0, no steady).
const DIST = (() => {
  const r = seededRng(12345), run = G.newRun(1), out = {};
  const samples = [];
  for (let i = 0; i < 3000; i++) samples.push({ kind: 'spin', outcome: M.spin(r), hold: null });
  for (const wk of Object.keys(WEAPONS)) out[wk] = samples.map(res => G.strikeOf(run, res, wk).raw).sort((a, b) => a - b);
  return out;
})();

/** Chance a spin kills e, and the mean damage it does, for a weapon (sabre hone and steady included). */
function odds(run, e, wk) {
  const kind = WEAPONS[wk].kind, d = DIST[wk], hone = wk === 'sabre' ? run.hone : 0;
  let k = 0, sum = 0;
  for (let i = 0; i < d.length; i += 3) {
    const raw = d[i] > 0 ? d[i] + hone * 1.2 + (run.steady || 0) : 0;
    const n = raw > 0 ? G.damageOn(e, raw, kind).n : 0;
    if (n >= e.hp) k++; sum += Math.min(n, e.hp);
  }
  const m = Math.ceil(d.length / 3);
  return { kill: k / m, mean: sum / m };
}

/** What e will do to the hunter if it is left alone, per turn. */
function threatOf(run, e) {
  const D = ENEMIES[e.type], it = e.intent, p = run.level.player;
  if (!e.awake) return D.atk * 0.25;
  let t = 0;
  if (it && it.threat) {
    if (it.kind === 'windup') t = it.tiles.some(([x, y]) => x === p.x && y === p.y) ? it.dmg : it.dmg * 0.3;
    else t = it.dmg || 4;
  } else if (it && it.kind === 'heal') t = it.dmg * 0.9 + 2;
  else if (it && it.kind === 'summon') t = 6;
  else t = D.atk * (D.range > 1 ? 0.6 : 0.45);
  if (D.heal) t += 3;
  if (e.elite === 'shepherd' || e.elite === 'herald') t += 2;
  if (e.elite === 'vengeful' && G.reach(e, p) === 1) t -= 4;
  return Math.max(0.5, t);
}

export function playRun(seed, opts = {}) {
  const mode = opts.mode || 'smart', smart = mode === 'smart' || mode === 'norespin', usesWindow = mode === 'smart';
  const rng = seededRng(seed * 7 + 1), brain = seededRng(seed * 13 + 5), run = G.newRun(seed), w = S.newWallet(1e12);
  if (opts.bet) S.setBet(w, opts.bet);
  G.enterRealm(run);
  const log = {
    mode, realm: 0, spins: 0, chestSpins: 0, attackSpins: 0, baseAttackSpins: 0, turns: 0, medkits: 0, spells: 0, stuck: false, perRealm: [],
    inView: 0, around: 0, crowd: 0, packTurns: 0, liveIntents: 0, attackTurns: 0, hpFrac: 0, notNearest: 0, dmgWeak: 0, dmgAll: 0, dodges: 0, dodgesPerRealm: [],
    respins: 0, respinKills: 0, gambleOffered: 0, gambles: 0, gambleWins: 0, sabreSpins: 0, bossSpins: [0, 0, 0], diedToBoss: false,
    bulletsAtExit: [], noAmmo: false, medkitsAtFinalBoss: null, elites: 0, eliteKills: 0, kills: 0,
  };
  let realmSpins = 0, realmDodges = 0, guard = 0, lastDuck = -99, calmUntil = -1;
  const recent = [];
  const L0 = () => run.level;
  const tally = ev => {
    for (const e of ev) if (e.type === 'hurt') { log.dmgAll += e.n; if (e.mod === 'weak') log.dmgWeak += e.n; }
    else if (e.type === 'kill' && e.enemy.elite) log.eliteKills++;
  };
  const snap = () => opts.onTurn && opts.onTurn(snapshot(run));

  const bossAwake = () => run.level.enemies.some(e => !e.dead && e.awake && ENEMIES[e.type].boss);
  const spin = (kind, target, chest) => {
    let first = true, tgt = target;
    do {
      if (kind === 'attack' && S.inFreeSpins(w)) tgt = G.freeSpinTarget(run, tgt);
      const res = S.playSpin(w, rng);
      log.spins++; realmSpins++;
      if (kind === 'attack') {
        log.attackSpins++; if (run.weapon === 'sabre') log.sabreSpins++;
        if (bossAwake()) log.bossSpins[run.realm]++;
        let pend = St.beginStrike(run, res, { mode: 'attack', target: tgt });
        if (res.kind === 'spin') {
          log.baseAttackSpins++;
          if (w.gamble) log.gambleOffered++;
          if (usesWindow && tgt) {
            let pv = St.previewStrike(run, pend);
            if (St.windowOffers(w, pend).respin && !pv.killsTarget) {
              const best = St.respinReels(run, pend, w).sort((a, b) => b.killChance - a.killChance)[0];
              if (best && best.killChance >= 0.3) {
                const r2 = S.playRespin(w, rng, best.reel);
                if (r2) { pend = St.respinStrike(pend, r2); log.respins++; pv = St.previewStrike(run, pend); if (pv.killsTarget) log.respinKills++; }
              }
            }
            if (St.windowOffers(w, pend).gamble && !pv.killsTarget && St.previewStrike(run, St.gambleStrike(pend, true)).killsTarget) {
              const g = S.playGamble(w, rng, brain.int(2) ? 'red' : 'black');
              if (g) { pend = St.gambleStrike(pend, g.won); log.gambles++; if (g.won) log.gambleWins++; S.collect(w); }
            }
          }
        }
        const out = St.applyStrike(run, pend); tally(out.ev);
      } else {
        log.chestSpins++;
        const out = St.applyStrike(run, St.beginStrike(run, res, { mode: 'chest', chest, first }));
        tally(out.ev);
      }
      S.collect(w);
      first = false;
    } while (S.inFreeSpins(w) && !run.over);
  };
  const face = d => { if (d >= 0) run.level.player.dir = d; };
  const blockFn = L => (x, y, tt) => (tt === T.LOCK_BRASS && !L.keys.brass) || (tt === T.LOCK_BONE && !L.keys.bone) || !!G.chestAt(L, x, y) || G.propAt(L, x, y);
  const moveTo = (d) => { face(d); const r = G.step(run, 0); tally(r.ev); return !r.blocked; };

  /** Smart: a step that gets the hunter off a smash tile or out of a crossfire, or -1. */
  function dodge() {
    const L = run.level, p = L.player, awake = L.enemies.filter(e => !e.dead && e.awake && e.intent);
    const danger = (x, y) => {
      let n = 0;
      const save = [p.x, p.y]; p.x = x; p.y = y;
      for (const e of awake) {
        const it = e.intent;
        if (it.kind === 'windup' && it.tiles.some(([tx, ty]) => tx === x && ty === y)) n += it.dmg;
        else if (it.kind === 'aim' && G.reach(e, p) <= ENEMIES[e.type].range && G.clearShot(L, e)) n += it.dmg;
        else if (it.kind === 'strike' && G.reach(e, p) <= 1) n += it.dmg;
        else if (it.kind === 'strike' && G.reach(e, p) === 2) n += ENEMIES[e.type].relentless ? it.dmg : Math.ceil(it.dmg / 2);
        else if (it.kind === 'lunge' && G.reach(e, p) <= 3) n += it.dmg;
        else if (it.kind === 'grasp' && G.lineOfSight(L, e.x, e.y, x, y)) n += 6;
      }
      p.x = save[0]; p.y = save[1];
      return n;
    };
    const here = danger(p.x, p.y);
    const smash = awake.some(e => e.intent.kind === 'windup' && e.intent.tiles.some(([x, y]) => x === p.x && y === p.y));
    const aims = awake.filter(e => e.intent.kind === 'aim' && e.intent.threat).length;
    const grasp = awake.some(e => e.intent.kind === 'grasp');
    if (!smash && !grasp && (aims < 2 || log.turns - lastDuck < 5)) return -1;
    let best = -1, bd = here;
    for (let d = 0; d < 4; d++) {
      const x = p.x + DIRS[d][0], y = p.y + DIRS[d][1];
      if (!G.passable(L, x, y) || G.enemyAt(L, x, y) || G.chestAt(L, x, y)) continue;
      const v = danger(x, y);
      if (v < bd - 1) { bd = v; best = d; }
    }
    return best;
  }

  /** Every (facing, weapon, target) the hunter could strike now, with a value. */
  function options() {
    const L = run.level, p = L.player, dir0 = p.dir, w0 = run.weapon, out = [];
    for (let d = 0; d < 4; d++) {
      p.dir = d;
      for (const wk of ['shotgun', 'rifle', 'revolver', 'sabre']) {
        if (!run.weapons[wk] || G.ammoOf(run, wk) <= 0) continue;
        run.weapon = wk;
        const list = G.targets(run).filter(e => e.awake || G.reach(p, e) <= 2);
        for (const t of list) out.push({ d, wk, t, near: list[0] === t || G.reach(p, t) === G.reach(p, list[0]) });
      }
    }
    p.dir = dir0; run.weapon = w0;
    return out;
  }
  function value(o) {
    const L = run.level, p = L.player, W = WEAPONS[o.wk], { kill, mean } = odds(run, o.t, o.wk);
    const toKill = o.t.hp / Math.max(0.5, mean);
    let v = threatOf(run, o.t) * (kill + 1 / Math.max(1, toKill)) * 2;
    if (W.spread) for (const e of L.enemies) if (!e.dead && e !== o.t && G.reach(e, o.t) === 1) v += threatOf(run, e) * Math.min(1, odds(run, e, o.wk).mean * 0.6 / e.hp);
    if (W.pierce) v += 0.5;
    if (W.ammo) { const a = G.ammoOf(run, o.wk); v -= a <= 2 ? 1.2 : a <= 5 ? 0.6 : 0.25; }
    if (W.noise && L.enemies.some(e => !e.dead && !e.awake && G.reach(e, p) <= 6)) v -= 0.4;
    if (o.t.elite === 'vengeful' && G.reach(o.t, p) === 1 && kill > 0.3) v -= 2;
    return v;
  }

  while (!run.over && guard++ < 9000) {
    const L = run.level, p = L.player;
    log.turns++; snap();
    if (run.hp < run.maxHp * 0.35 && run.medkits > 0) { tally(G.useMedkit(run).ev); log.medkits++; continue; }
    recent.push(p.y * L.w + p.x); if (recent.length > 10) recent.shift();
    if (recent.filter(i => i === p.y * L.w + p.x).length >= 4) calmUntil = log.turns + 4;
    if (smart && log.turns > calmUntil) {
      const d = dodge();
      if (d >= 0 && moveTo(d)) { log.dodges++; realmDodges++; lastDuck = log.turns; continue; }
    }

    // look around: what is worth hitting?
    const opts2 = options();
    let best = null;
    if (opts2.length) {
      if (smart) { for (const o of opts2) { o.v = value(o); if (!best || o.v > best.v) best = o; } }
      else if (mode === 'blind') {
        const held = opts2.filter(o => o.wk === run.weapon);
        const pool = held.length ? held : opts2.filter(o => o.wk === (G.ammoOf(run) > 0 ? run.weapon : G.cycleWeapon(run)));
        const use = pool.length ? pool : opts2;
        best = use.slice().sort((a, b) => G.reach(p, a.t) - G.reach(p, b.t) || a.t.id - b.t.id)[0];
      } else best = opts2[brain.int(opts2.length)];
    }
    if (best) {
      face(best.d); run.weapon = best.wk; G.setTarget(run, best.t);
      const seen = G.targets(run, 8).filter(e => e.awake).length;
      const cast = k => { const cr = G.castSpell(run, k); log.spells++; tally(cr.ev); return !cr.blocked; };
      if (mode !== 'random') {
        if (seen >= 3 && run.spells.dread && run.hp < run.maxHp * 0.6 && cast('dread')) continue;
        if (seen >= 3 && run.spells.flame && cast('flame')) continue;
        if (run.spells.leech && run.hp < run.maxHp * 0.5 && cast('leech')) continue;
        if (smart && run.spells.banish && (ENEMIES[best.t.type].role === 'heal' || best.t.elite || (ENEMIES[best.t.type].boss && best.t.hp <= 25)) && cast('banish')) continue;
      }
      // metrics at the attack turn
      log.attackTurns++; if (opts.onAttack) opts.onAttack(run, best);
      log.inView += L.enemies.filter(e => !e.dead && G.inView(L, e, 10)).length;
      if (!bossAwake()) {      // density: awake enemies in sight in any direction, boss fights left out
        const near = L.enemies.filter(e => !e.dead && e.awake && G.reach(p, e) <= 10 && G.lineOfSight(L, p.x, p.y, e.x, e.y)).length;
        log.packTurns++; log.around += near; if (near >= 3) log.crowd++;
      }
      log.liveIntents += L.enemies.filter(e => !e.dead && e.awake && e.intent && e.intent.threat).length;
      log.hpFrac += run.hp / run.maxHp;
      if (!best.near) log.notNearest++;
      if (run.bullets + run.shells + run.cartridges === 0) log.noAmmo = true;
      spin('attack', best.t); continue;
    }

    // where to go: chests, keys and pickups, else enemies, else the way out
    const r = bfs(L, p.x, p.y, blockFn(L));
    const goals = [];
    for (const c of L.chests) if (!c.open) goals.push({ x: c.x, y: c.y, chest: c });
    for (const k of L.pickups) if (k.x !== p.x || k.y !== p.y) goals.push({ x: k.x, y: k.y, onto: true });
    const bossAlive = L.enemies.some(e => !e.dead && ENEMIES[e.type].boss);
    if (!goals.length) for (const e of L.enemies) if (!e.dead) goals.push({ x: e.x, y: e.y, enemy: e });
    if (!bossAlive) goals.push({ x: L.exit.cx, y: L.exit.cy, onto: true, exit: true });
    let go = null, bd = 1e9;
    for (const g of goals) for (const [dx, dy] of g.onto ? [[0, 0]] : DIRS) {
      const x = g.x + dx, y = g.y + dy, d = r.dist[y * L.w + x];
      if (d >= 0 && d < bd) { bd = d; go = { x, y, g }; }
    }
    if (!go) {      // boxed in by enemies: wait a turn by turning to face one, else give up
      const near = L.enemies.find(e => !e.dead && G.reach(e, p) === 1);
      if (near) { near.awake = true; face(DIRS.findIndex(([dx, dy]) => p.x + dx === near.x && p.y + dy === near.y)); if (G.targets(run, 1).length) { spin('attack', near); continue; } }
      log.stuck = 'nogoal'; log.dbg = { p: { ...p }, keys: { ...L.keys }, chests: L.chests.filter(c => !c.open).map(c => [c.x, c.y, c.holds]), pickups: L.pickups.map(k => [k.x, k.y, k.kind]), enemies: L.enemies.filter(e => !e.dead).length, boss: bossAlive }; break;
    }
    if (go.x === p.x && go.y === p.y) {
      if (go.g.exit) {
        face(DIRS.findIndex(([dx, dy]) => p.x + dx === L.exit.x && p.y + dy === L.exit.y)); G.step(run, 0);
        log.perRealm.push(realmSpins); log.dodgesPerRealm.push(realmDodges); log.bulletsAtExit.push(run.bullets); realmSpins = 0; realmDodges = 0;
        if (!G.nextRealm(run)) break; log.realm = run.realm; continue;
      }
      face(DIRS.findIndex(([dx, dy]) => p.x + dx === go.g.x && p.y + dy === go.g.y));
      if (go.g.chest) { spin('chest', null, go.g.chest); continue; }
      if (go.g.enemy) {      // a sleeping enemy round a corner: wake it by waiting a turn
        go.g.enemy.awake = true; tally(G.useMedkit(run).blocked ? G.turn(run, 0).ev : []);
        run.turn++; continue;
      }
      continue;
    }
    const back = bfs(L, go.x, go.y, blockFn(L)), here = back.dist[p.y * L.w + p.x];
    const d = DIRS.findIndex(([dx, dy]) => { const j = (p.y + dy) * L.w + p.x + dx; return back.dist[j] >= 0 && back.dist[j] === here - 1 && !G.enemyAt(L, p.x + dx, p.y + dy); });
    const d2 = d >= 0 ? d : DIRS.findIndex(([dx, dy]) => { const j = (p.y + dy) * L.w + p.x + dx; return back.dist[j] >= 0 && back.dist[j] === here - 1; });
    if (d2 < 0) { log.stuck = 'nodir'; break; }
    face(d2);
    const blocker = G.enemyAt(L, p.x + DIRS[d2][0], p.y + DIRS[d2][1]);
    if (blocker) {
      blocker.awake = true; G.setTarget(run, blocker);
      if (!G.targets(run).includes(blocker)) { run.weapon = run.weapons.shotgun && run.shells > 0 ? 'shotgun' : run.bullets > 0 ? 'revolver' : 'sabre'; }
      spin('attack', blocker); continue;
    }
    tally(G.step(run, 0).ev);
    if (run.realm === 2 && log.medkitsAtFinalBoss === null && bossAwake()) log.medkitsAtFinalBoss = run.medkits;
  }
  if (run.realm === 2 && log.medkitsAtFinalBoss === null && bossAwake()) log.medkitsAtFinalBoss = run.medkits;
  log.realm = run.realm; log.won = run.won; log.dead = run.over && !run.won; log.hp = run.hp; log.stats = run.stats; log.kills = run.stats.kills;
  log.diedToBoss = log.dead && run.level.enemies.some(e => !e.dead && e.awake && ENEMIES[e.type].boss);
  if (guard >= 9000) log.stuck = 'guard';
  return log;
}

/** Everything about a run that the dungeon decides, as a string, for the bet-invariance test. */
export function snapshot(run) {
  const L = run.level;
  return JSON.stringify({ ...run, level: undefined, L: { player: L.player, enemies: L.enemies.map(e => ({ ...e, fx: undefined })), chests: L.chests, pickups: L.pickups, doors: L.doors, keys: L.keys, rng: L.rng } });
}

export function summarize(res) {
  const N = res.length, sum = f => res.reduce((a, r) => a + f(r), 0), avg = f => sum(f) / Math.max(1, N);
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  const at = sum(r => r.attackTurns), aspins = sum(r => r.attackSpins), base = sum(r => r.baseAttackSpins);
  const deaths = res.filter(r => r.dead);
  return {
    N, win: res.filter(r => r.won).length / N, stuck: res.filter(r => r.stuck).length,
    diedIn: REALMS.map((R, i) => res.filter(r => r.dead && r.realm === i).length),
    inView: sum(r => r.inView) / at, around: sum(r => r.around) / Math.max(1, sum(r => r.packTurns)), crowd: sum(r => r.crowd) / Math.max(1, sum(r => r.packTurns)), liveIntents: sum(r => r.liveIntents) / at, notNearest: sum(r => r.notNearest) / at,
    weakShare: sum(r => r.dmgWeak) / Math.max(1, sum(r => r.dmgAll)), hpFrac: sum(r => r.hpFrac) / at,
    dodgesPerRealm: sum(r => r.dodgesPerRealm.reduce((a, b) => a + b, 0) + (r.won ? 0 : 0)) / Math.max(1, sum(r => r.dodgesPerRealm.length)),
    respinRate: sum(r => r.respins) / Math.max(1, aspins), respinKill: sum(r => r.respinKills) / Math.max(1, sum(r => r.respins)),
    gambleOffered: sum(r => r.gambleOffered) / Math.max(1, base), gambleTaken: sum(r => r.gambles) / Math.max(1, aspins),
    realmSpins: [0, 1, 2].map(i => avg(r => r.perRealm[i] || 0) && sum(r => r.perRealm[i] || 0) / Math.max(1, res.filter(r => r.perRealm[i] !== undefined).length)),
    bossSpins: [0, 1, 2].map(i => sum(r => r.bossSpins[i]) / Math.max(1, res.filter(r => r.bossSpins[i] > 0).length)),
    sabreShare: sum(r => r.sabreSpins) / Math.max(1, aspins), runSpins: avg(r => r.spins), medkits: avg(r => r.medkits),
    bossDeathShare: deaths.length ? deaths.filter(r => r.diedToBoss).length / deaths.length : 0,
    bulletsAtExit: med(res.flatMap(r => r.bulletsAtExit)), noAmmo: res.filter(r => r.noAmmo).length / N,
    noMedkitAtFinalBoss: res.filter(r => r.medkitsAtFinalBoss === 0).length / Math.max(1, res.filter(r => r.medkitsAtFinalBoss !== null).length),
    spells: avg(r => r.spells), kills: avg(r => r.kills), eliteKills: avg(r => r.eliteKills), dodgesTotal: avg(r => r.dodges),
  };
}

const pct = x => (x * 100).toFixed(0) + '%', f1 = x => (+x).toFixed(1), f2 = x => (+x).toFixed(2);
export function report(mode, s) {
  return [
    `[${mode}] runs ${s.N}: won ${pct(s.win)}, stuck ${s.stuck}, died in ${REALMS.map((R, i) => R.id + ' ' + s.diedIn[i]).join(', ')}`,
    `  density: ${f2(s.around)} awake enemies in sight outside boss fights, 3 or more in ${pct(s.crowd)} of turns`,
    `  M2 in view per attack turn ${f2(s.liveIntents >= 0 ? s.inView : 0)}, live intents on you ${f2(s.liveIntents)}   M3 not nearest ${pct(s.notNearest)}   M4 damage at x2 ${pct(s.weakShare)}`,
    `  M5 dodges per realm ${f1(s.dodgesPerRealm)}   M6 respins ${pct(s.respinRate)} of attack spins, turned into kills ${pct(s.respinKill)}   M7 gamble offered ${pct(s.gambleOffered)}, taken ${pct(s.gambleTaken)}`,
    `  M8 hp at attack turns ${f2(s.hpFrac)}   M9 spins per realm ${s.realmSpins.map(f1).join(' / ')}, run ${f1(s.runSpins)}, boss spins ${s.bossSpins.map(f1).join(' / ')}, sabre ${pct(s.sabreShare)}`,
    `  boss share of deaths ${pct(s.bossDeathShare)}, rounds at exit (median) ${s.bulletsAtExit}, no-ammo runs ${pct(s.noAmmo)}, medkits used ${f1(s.medkits)}, none left at crypt boss ${pct(s.noMedkitAtFinalBoss)}, spells ${f1(s.spells)}, kills ${f1(s.kills)}, elite kills ${f1(s.eliteKills)}`,
  ].join('\n');
}

export function simulate(mode, N, from = 1) {
  const res = [];
  for (let s = from; s < from + N; s++) res.push(playRun(s, { mode }));
  return summarize(res);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const N = +(process.argv[2] || 200);
  let mode = process.argv[3] || process.env.BOT || (process.env.BLIND ? 'blind' : 'smart');
  const modes = mode === 'all' ? ['smart', 'norespin', 'blind', 'random'] : [mode];
  for (const m of modes) console.log(report(m, simulate(m, N)));
}
