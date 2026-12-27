// The strike window: after an attack or chest base spin the outcome is shown and previewed, but not applied. The
// hunter can TAKE it, RESPIN one reel (the new outcome replaces the pending one; no extra ammunition) or GAMBLE the
// line effects (won: every line effect doubles, x2 x4 x8; lost: line effects are gone, the middle row and the Eye
// stay). Everything here is pure except applyStrike. Credits never move here: the UI calls S.playRespin and
// S.playGamble and hands their results in. Nothing here reads the bet except the respin price it quotes from the
// session, which is credits, never dungeon.
//
// pending = { mode: 'attack'|'chest', target: id|null, weapon, chest: [x, y]|null, first, res, lineMult, spinKind,
//             respun, gambles }
//   res       the latest settled session result (the base spin, or the respin that replaced it)
//   spinKind  the kind of the spin that opened the window ('spin' spends one round of ammunition when applied)
//
// API
//   beginStrike(run, res, { mode, target, chest, first }) -> pending
//   windowOffers(wallet, pending) -> { respin, gamble }      what the session allows now
//   previewStrike(run, resOrPending, target?) -> attack: { fx, hits: [{ id, n, mod, kill }], kills: [id], killsTarget,
//                                                targetDmg, ev }   chest: { loot }
//   respinReels(run, pending, wallet?) -> [{ reel, price, killChance, meanDmg }]   (killChance null for chests)
//   respinStrike(pending, respinRes) -> new pending           after S.playRespin
//   gambleStrike(pending, won) -> new pending                 after S.playGamble
//   applyStrike(run, pending) -> { ev, fx|loot }              commits; attack spins then run the enemy turn

import * as M from '../slot/machine.js';
import * as S from '../slot/session.js';
import { WEAPONS } from './data.js';
import { strikeOf, commitStrike, afterSpin, resolveChest, lootOf, damageOn, chestAt } from './game.js';

export function beginStrike(run, res, { mode = 'attack', target = null, chest = null, first = true } = {}) {
  return {
    mode, target: target === null || target === undefined ? null : typeof target === 'object' ? target.id : target,
    weapon: run.weapon, chest: chest ? (Array.isArray(chest) ? chest.slice() : [chest.x, chest.y]) : null,
    first, res, lineMult: 1, spinKind: res.kind, respun: false, gambles: 0,
  };
}

export function windowOffers(wallet, pending) {
  return { respin: !!wallet.respin && !pending.respun && pending.gambles === 0 && pending.spinKind === 'spin', gamble: !!wallet.gamble };
}

/** A copy of the run deep enough that a strike can be committed on it without touching the real one. */
function cloneRun(run) {
  const L = run.level;
  const L2 = { ...L, enemies: L.enemies.map(e => ({ ...e })), pickups: L.pickups.map(k => ({ ...k })), chests: L.chests.map(c => ({ ...c })),
    doors: { ...L.doors }, keys: { ...L.keys }, player: { ...L.player } };
  return { ...run, stats: { ...run.stats }, spells: { ...run.spells }, weapons: { ...run.weapons }, level: L2 };
}

const asPending = (run, x, target) => (x && x.res ? x : beginStrike(run, x, { target }));

/** What taking the strike would do, without doing it. */
export function previewStrike(run, resOrPending, target) {
  const pend = asPending(run, resOrPending, target);
  if (pend.mode === 'chest') return { loot: lootOf(pend.res, run, pend.lineMult) };
  const c = cloneRun(run); c.weapon = pend.weapon;
  const before = new Map(c.level.enemies.map(e => [e.id, e.hp]));
  const t = pend.target === null ? null : c.level.enemies.find(e => e.id === pend.target && !e.dead) || null;
  const { ev, fx } = commitStrike(c, pend.res, t, pend.lineMult, pend.spinKind);
  const hits = [];
  for (const e of c.level.enemies) {
    const b = before.get(e.id);
    if (b !== undefined && e.hp !== b) hits.push({ id: e.id, n: b - Math.max(0, e.hp), mod: '', kill: e.dead });
  }
  for (const h of hits) { const ht = ev.find(x => x.type === 'hurt' && x.enemy.id === h.id); if (ht) h.mod = ht.mod; }
  const th = t && hits.find(h => h.id === t.id);
  return { fx, hits, kills: hits.filter(h => h.kill).map(h => h.id), killsTarget: !!(th && th.kill), targetDmg: th ? th.n : 0, ev };
}

/** For each reel: what a respin costs and how likely the strike then kills the target (over the reel's 30 stops). */
export function respinReels(run, pending, wallet) {
  const o = pending.res.outcome, out = [];
  const t = pending.target === null ? null : run.level.enemies.find(e => e.id === pending.target && !e.dead) || null;
  const kind = WEAPONS[pending.weapon].kind;
  for (let reel = 0; reel < M.REELS; reel++) {
    const price = wallet ? S.respinPriceFor(wallet, reel) : M.respinPrice(o.stops, reel, pending.res.bet);
    if (pending.mode !== 'attack' || !t) { out.push({ reel, price, killChance: null, meanDmg: null }); continue; }
    const s = o.stops.slice(), n = M.STRIPS[reel].length;
    let kills = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      s[reel] = i;
      const oc = M.evaluate(s), fx = strikeOf(run, { kind: 'respin', outcome: oc, hold: null, freeAward: oc.freeSpins }, pending.weapon, 1);
      const d = fx.dmg > 0 ? damageOn(t, fx.dmg, kind).n : 0;
      sum += Math.min(d, t.hp); if (d >= t.hp) kills++;
    }
    out.push({ reel, price, killChance: kills / n, meanDmg: sum / n });
  }
  return out;
}

export function respinStrike(pending, res) { return { ...pending, res, respun: true, lineMult: 1 }; }

export function gambleStrike(pending, won) {
  return { ...pending, lineMult: won ? Math.min(8, Math.max(1, pending.lineMult) * 2) : 0, gambles: pending.gambles + 1 };
}

/** Take the strike: commit it, then the enemies act (attack spins outside free spins and Hold & Spin). */
export function applyStrike(run, pending) {
  if (pending.mode === 'chest') {
    const L = run.level, chest = chestAt(L, pending.chest[0], pending.chest[1]);
    return resolveChest(run, pending.res, chest, pending.first, pending.lineMult);
  }
  run.weapon = pending.weapon;
  const t = pending.target === null ? null : run.level.enemies.find(e => e.id === pending.target && !e.dead) || null;
  const { ev, fx } = commitStrike(run, pending.res, t, pending.lineMult, pending.spinKind);
  if (!run.over) ev.push(...afterSpin(run, pending.res));
  return { ev, fx };
}
