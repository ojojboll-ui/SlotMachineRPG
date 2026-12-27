# Gameplay spec: every turn a choice

Gameplay designer, for the production lead, level designer and programmers. Reference feel: Doom RPG at its best:
the screen always shows several threats that differ in what they will do next, and the turn is spent deciding which to
kill, which to dodge, where to stand and what scarce thing to burn. Hard rules unchanged: `src/slot/` maths never
change, the dungeon never moves credits, the bet changes nothing in the dungeon.

## 1. Where we are (measured, `node tools/bot.mjs 100` plus an instrumented copy)

| Metric | Now | Target |
|---|---|---|
| Smart bot win rate | 98% | 55-75% |
| Target-blind bot (`BLIND=1`) win rate | 92% | <= 35% (gap to smart >= 25 pp) |
| Enemies in view (reach 10) per attack turn | 1.37 | >= 2.5 |
| Enemies that can hit you this turn, per attack turn | 0.67 | >= 1.3 |
| HP fraction at attack turns | 0.76 | 0.50-0.65 |
| Enemies per realm / rooms per realm | 16-28 / 15-19 (about 1 per room) | 18-26 / 8-11 (packs of 3-5) |
| Strike damage per spin (mean, whiff) | sabre 6.3 (14%), revolver 6.5 (22%), rifle 8.4 (22%) | keep (slot-driven) |

Diagnosis: one enemy per room, wake-by-room, 1-tile approach and dice-based hits make fights a queue of duels with no
pressure. Kiting is free (shoot at range 2, step back, melee never connects). The choice the owner wants never comes up.

## 2. Turn loop (new)

```
PLAYER PHASE   free: turn, change arms, aim (tap/T), look at intents, open map
               costs the turn: step/sidestep, medkit, cast, ATTACK (spin), OPEN CHEST (spin)
STRIKE WINDOW  (only after an ATTACK/CHEST base spin) reels shown, strike previewed, NOT applied:
               [TAKE]  [RESPIN reel n — price, kill %]  [GAMBLE lines — red/black]
               any non-free input = TAKE first
COMMIT         damage, pushback, pierce, kills, loot applied
ENEMY PHASE    every awake enemy executes the intent it showed; then plans and shows its next intent
```
Free spins and Hold & Spin keep today's rule: the dark holds still; no strike window (the session offers none).

## 3. Telegraphed intents (Into the Breach clarity, Doom RPG speed)

Enemy actions become deterministic; the randomness lives in the reels. At the end of each enemy phase every awake
enemy sets `e.intent` and the UI draws it above the sprite and on the edge chevrons.

```js
e.intent = { kind: 'strike'|'aim'|'fire'|'lunge'|'windup'|'smash'|'heal'|'summon'|'move'|'special',
             dmg: 0, tiles: [[x,y]...] /* threatened tiles, for AoE/charges */, ally: id /* heal target */ }
```
Rules (`planIntent(L, e)` then `executeIntent(run, e)`, both in `game.js`, replacing the act block of `endTurn`):
- **strike** (melee adjacent now): hits for fixed `dmg` if still adjacent at execution. If you stepped out of reach
  it becomes a **pursuit**: moves 1 and strikes at half damage (rounded up) if adjacent after the move. Ends free kiting.
- **aim** (ranged with LOS, range <= R): next turn becomes **fire** for full `dmg`, only if LOS still holds. Breaking
  LOS (corner, closed door, pillar, another enemy in the line) wastes it and the enemy re-aims. Icon: red crosshair
  plus a thin red line on the minimap. This is the "duck around the corner" decision.
- **lunge** (fast, distance 2-3): moves up to 2 and strikes for `dmg` in the same turn.
- **windup -> smash** (tank): windup turn shows a big fist with `dmg`; next turn smashes adjacent tile(s). Step away
  (it is slow: moves every other turn) and the smash hits air. Stun cancels the windup.
- **heal** (healer): shows a green line to the ally it will mend (most hurt in LOS within 6); heal is certain.
- **summon** (boss/elite): shows a portal tile; minion appears there next phase. Killing the caster or standing on
  the tile cancels it.
- Hit chance is removed. Fixed damage = old mean x old hit %, rounded, ranged doubled because they fire every other turn.

| Enemy | hp | dmg (intent) | pattern | weak | resist |
|---|---|---|---|---|---|
| ghoul | 12 | strike 3 | approach, strike | blade | - |
| hound | 8 | lunge 3 | lunge from 2-3; packs of 2-3 | scatter, blade | heavy |
| cultist | 10 | aim -> fire 5, R5 | keeps distance 3-4, steps back if you close | blade, scatter | shot |
| shade | 14 | strike 3 | phases through doors; ignores pushback | magic | shot, heavy |
| servant | 18 | strike 4 | shield-walls: stands in front of an ally in LOS | shot | blade |
| drowned | 22 | strike 5 | pursuit at full damage (relentless) | heavy, magic | shot |
| mass | 32 | windup -> smash 10 (hits 3 tiles in an arc) | moves every other turn | heavy | blade, scatter |
| priest | 14 | heal 8 / aim -> fire 3, R5 | heals if anyone is hurt, else shoots | blade, scatter | magic |

The weakness triangle the owner asked for, said plainly in the rules and on the target card:
**long range is weak up close** (blade, scatter), **the big and slow are weak to heavy rounds from afar**, **the swift
and swarming are weak to spread**, **the dead and the unseen are weak to magic**. Keep x2 / x0.5. The reticle shows
`x2` (gold) or `x½` (grey) for the drawn weapon before you spin; holding the weapon button previews all four.

## 4. Encounters: packs, not scatter (`data.js PACKS`, placement in `maze.js generate` step 9)

Fewer, bigger rooms (8-11 per realm, level designer owns the shape) each hold one pack. A pack is a template with
roles placed by formation: **front** (melee) within 2 tiles of the room's entry door side, **back** (ranged/heal) in
the far third, behind front-liners or pillars.

```js
export const PACKS = {   // [type, count] ; zone >= n adds the bracketed extra ; weight
  forest:  [ { id:'hunt',      units:[['hound',2],['cultist',1]],             plus:[1,'hound'], w:3 },
             { id:'graveside', units:[['ghoul',2],['cultist',1]],             plus:[1,'ghoul'], w:3 },
             { id:'vigil',     units:[['priest',1],['ghoul',2]],              plus:[2,'hound'], w:2 },
             { id:'ambush',    units:[['cultist',2],['hound',2]], minZone:1,  w:2 } ],
  mansion: [ { id:'staff',     units:[['servant',2],['cultist',1]],           plus:[1,'priest'], w:3 },
             { id:'seance',    units:[['priest',1],['shade',2],['cultist',1]], w:2 },
             { id:'gallery',   units:[['cultist',2],['servant',1],['ghoul',1]], w:2 },
             { id:'haunting',  units:[['shade',3]], minZone:1, w:1 } ],
  crypt:   [ { id:'tide',      units:[['drowned',2],['mass',1]],              w:2 },
             { id:'ossuary',   units:[['ghoul',3],['priest',1]],              plus:[2,'cultist'], w:3 },
             { id:'rite',      units:[['priest',2],['cultist',1],['drowned',1]], w:2 },
             { id:'heap',      units:[['mass',1],['ghoul',2],['cultist',1]],  w:2 } ],
};
```
Composition rules (enforced in placement, unit-tested): every pack mixes at least two roles so no single weapon is
right for all of it; max 2 ranged-type per pack; a healer always has >= 2 escorts; small rooms (area <= 16) hold
pickups, a chest or a lone sentry (1 unit), never a pack; zone 2 packs get one elite (section 7); start room and its
neighbours stay empty (no first-turn ambush). Target totals: forest 18-22, mansion 20-24, crypt 22-26 enemies.

**Noise wakes neighbours.** Wake stays per room, plus gunfire wakes every pack within BFS distance: revolver 6,
coach gun 8, rifle 10, sabre 0, black magic 4. Reinforcements walk in through doors over the next turns: the second
wave you chose to risk. Data: `WEAPONS[k].noise`, `SPELLS[k].noise`. This makes the quiet sabre a real choice.

## 5. Position verbs: arms that move the board

- **Coach gun knockback:** strike >= 8 pushes the target 1 tile straight away from you if free; into a wall or enemy:
  +3 damage to it instead (and to the enemy it hit). Spread (60%) unchanged. Breaks melee adjacency, cancels a smash.
- **Rifle pierce:** damage beyond the target's remaining hp continues to the next enemy on the same line (Bresenham
  from you through the target), at full kind multiplier for that enemy. Lining up a queue is worth a cartridge.
- **Sabre riposte:** each Lantern on the middle row while the sabre is drawn blocks 3 (not 2), and if any lantern lands
  the first melee strike against you this enemy phase is returned for 3. Silent (noise 0). Sabre stays ammo-free.
- **Revolver** stays plain: the reliable all-rounder (range 5), the cheap ranged answer.
- **Cover:** pillars and door frames block LOS for aim intents both ways. Standing in a doorway limits adjacent tiles
  to 2 (front/back): the classic choke. Bot must learn both (section 10).

## 6. Respin and gamble in the dungeon

The slot features already exist; the dungeon only reads them. The strike window holds the turn so they mean something.

**State:** `run.pending = { mode:'attack'|'chest', target:id, weapon, chest:[x,y]|null, first, res, lineMult:1 }`
saved with the run (resume = auto TAKE). `res` is the latest settled session result.

**Respin = steady your aim.** Offered when `wallet.respin` is true and the UI holds a pending strike from the spin that
created it (session already limits it to base spins with no free spins/Hold & Spin, one per spin). The player taps a
reel; the UI shows per reel its price (`S.respinPriceFor`) and, computed by the dungeon from the 30 possible stops of
that reel (`G.respinOdds(run, pending, reel)`: pure, 30 calls of `M.evaluate` + `strikeOf`), the chance the strike then
kills the target and the mean damage. `S.playRespin` returns a full new outcome: it **replaces** `pending.res` (four
reels stay, so only one middle-row cell and the lines through that reel change). No ammo is spent for a respin. Enemies
have not acted. A respin can be gambled if it won. Chests: same, the loot preview is re-rolled; the key or fixed
content the chest holds is never re-rolled (`first` stays true on the pending).

**Gamble = press your luck on the lines.** Offered when `wallet.gamble` is set (base win > 0, which in base play
means at least one winning line). The dungeon reads `won` from `S.playGamble`:
- won: `pending.lineMult *= 2` (x2, x4, x8 max, the session ends at 3 rounds)
- lost: `pending.lineMult = 0`: every line effect is lost (line damage, line wards, line heals, tome stuns, the Elder
  Sign crit). The **middle-row strike and Eye hits always stay**: that is the floor you keep.
`strikeOf(run, res, weapon, lineMult)` gains the 4th argument and exposes `rowDmg`, `lineDmg`, `lineBlock`,
`lineHeal` so the UI can show "LINES 14 -> 28 / 0". Crit applies only if `lineMult > 0` and is not itself doubled.
Chest gamble doubles line loot (bullet/shell/ward/hp/page/hone lines), keeps row loot.

**Overkill spill (gives the gamble a reason when the target is nearly dead):** line damage beyond the target's hp
spills to the nearest other awake enemy in view, at x0.5, once. Rifle pierce takes precedence on its line.

**Window UI:** reels stay lit, the target shows a skull if the current strike kills, buttons TAKE (Space/Enter),
RESPIN (1-5, then confirm), GAMBLE (G then R/B). No timer: it is a turn-based game. Stepping, turning-and-attacking,
medkit or cast all TAKE first. The bet is never consulted by the dungeon; respin price and gamble stake scale with the
bet in credits only.

## 7. Elites (zone 2 of every realm, 1 per pack; forest from zone 1 at 50%)

Gold outline and name prefix, +50% hp, one affix, guaranteed drop (2 shells / 1 page / 1 medkit by weight 3/2/1).

| Affix | Effect |
|---|---|
| Frenzied | +1 speed, lunges like a hound |
| Warded | the first hit each turn is halved (show a sigil that breaks) |
| Vengeful | on death, 6 damage to every tile adjacent to it (always shown as a red ring around it, so kill it from range) |
| Shepherd | heals every pack-mate in LOS for 2 at the end of each enemy phase |
| Herald | summons one pack-mate of its pack's front type every 4 turns (max 2) |

## 8. Bosses: patterns with phases and tiles to dodge

Each boss room has pillars for cover and the summoned help is capped at 3 alive. Phase 2 at 50% hp.
- **Antlered Shepherd** (70): P1 strike 6, summons a hound every 4 turns. P2 **Antler Charge**: windup shows a 4-tile
  line; next turn charges along it for 12, stops at walls/pillars (stunned 1 turn if it hits one). Sidestep = dodge.
- **Widow in the Paper** (95): P1 aim -> fire 5 at R4, summons a shade every 4. P2 **Paper Shroud** (telegraphed 1 turn):
  for 2 turns resists everything but blade and scatter, and teleports to the farthest tile with LOS each turn.
- **That Which Waits Below** (140, immobile): **Sweep** windup marks 3 tiles in an arc (range 2), 8 dmg; summons a
  drowned every 3. P2 **Grasp**: marks you; next turn pulls you adjacent unless you break LOS. Weak heavy, resist blade.
Boss fights: 8-15 attack spins for the smart bot; >= 35% of smart-bot deaths happen in boss rooms.

## 9. Economy and pacing

- **Ammo:** revolver start 18 -> 12. Pickups: bullets 6 (weight 5), shells 4 (3), cartridges 2 (2). Target: smart bot
  sabre share of attack spins 25-40%, revolver rounds at realm exit median 4-14, at least one "no ammo" moment per run
  in >= 50% of runs.
- **Medkits:** 25 heal, start 2. Target used 4-7 per run; zero left at the crypt boss in >= 40% of smart runs.
- **Black magic** (no spin, takes a turn): keep values, add noise 4. Flame 9 to all in view is now strong against packs
  (that is good: it is the "screen full" answer); make Flame pickups weight 1 everywhere, Dread stuns also cancel
  windups/aims.
- **Whiff pity:** an attack spin dealing 0 gives **Steady** +3 flat damage to the next attack strike (stacks to +9,
  resets on any hit). Purely dungeon-side, shown as a small hand icon. Target: 3+ whiffs in a row matters <= 1% of fights.
- **Realm pacing** (attack + chest spins): forest 40-60, mansion 55-75, crypt 70-95; run 180-240 spins, 25-40 min.
- **Pickups per realm:** 14-18 (fewer than now, 26-31, but denser in pack rooms: loot sits behind the pack).

## 10. Bot (`tools/bot.mjs`) and metrics: build this first

Modes via `BOT=smart|blind|random|norespin` (keep `BLIND=1` as alias). Smart bot rules, in order: medkit < 35% hp;
duck out of LOS if >= 2 aim intents target it and a free tile breaks LOS without entering a strike tile; step out of a
windup/charge/sweep tile; Flame if >= 3 in view; target by `value = threat_next_turn x kill_chance / spins_to_kill`
using weakness; in the strike window respin the reel with the best kill-chance gain if gain >= 0.3, gamble once if
doubled lines turn a non-kill into a kill. Blind: nearest target, current weapon, never ducks, never respins.

Print and assert in `test/world.test.mjs` (sim of 200 seeds, CI tolerance +-5 pp):

| ID | Metric | Target |
|---|---|---|
| M1 | smart win / blind win / random win | 55-75% / <= 35% / <= 20% |
| M2 | enemies in view per attack turn / with a live intent on you | >= 2.5 / >= 1.3 |
| M3 | smart bot picks a target other than the nearest | >= 35% of attack turns |
| M4 | share of smart-bot damage dealt at x2 | >= 45% |
| M5 | duck/step-out moves per realm (smart) | >= 4 |
| M6 | respin used / respin turned non-kill into kill | 8-20% of attack spins / >= 40% of respins |
| M7 | gamble offered / taken by smart bot | ~24% / 5-12% of attack spins |
| M8 | HP fraction at attack turns | 0.50-0.65 |
| M9 | spins per realm, boss spins, sabre share | section 9, section 8 |
| M10 | bet invariance: same seed, bet 100 vs 2000, identical `run` after every turn | exact |
| M11 | dungeon never moves credits: wallet balance changes only inside `S.play*` calls | exact (exists, extend to respin/gamble) |

## 11. Prioritized change list

| # | Change | Files / functions | Verify |
|---|---|---|---|
| 0 | Bot modes + metric printout + assertions | `tools/bot.mjs`, `test/world.test.mjs` | M1-M11 printed; baseline recorded |
| 1 | Packs, formations, fewer bigger rooms, empty start neighbourhood | `data.js PACKS`, `maze.js generate` (step 9), level designer's room sizes | M2 in view >= 2.5; composition unit test |
| 2 | Deterministic intents (plan/execute), pursuit, aim/fire LOS, windup/smash, lunge; new damage table | `game.js endTurn` -> `planIntents`, `executeIntent`; `data.js ENEMIES` (`dmg` number, `pattern`) | M2 live intents >= 1.3; M5; blind win drops |
| 3 | Strike window: pending strike, respin (replace), gamble (lineMult), overkill spill, resume | `game.js previewStrike`, `respinOdds`, `applyRespin`, `applyGamble`, `commitStrike`; `strikeOf(.., lineMult)`; `ui/app.js spinRound/applyRound` + window buttons | M6, M7, M10, M11; test: preview pure (deep-equal run before/after) |
| 4 | Intent icons, threat lines, x2/x½ on reticle, kill skull, edge chevrons colour by intent | `ui/app.js` (draw targets, chevrons), `gfx/icons.js` | Manual: every awake enemy shows an icon; screenshot review with art director |
| 5 | Knockback, pierce, riposte, noise wake | `game.js resolve/commit`, `data.js WEAPONS.noise` | M3, M4; unit: pierce hits 2nd in line, knockback into wall +3 |
| 6 | Elites with affixes | `data.js ELITES`, `maze.js` placement, `game.js hurt/endTurn` | 1 per zone-2 pack; drops logged |
| 7 | Boss phases and tile telegraphs | `data.js` boss `phases`, `game.js planIntent` | M9 boss spins 8-15; boss death share >= 35% |
| 8 | Economy + Steady pity + pickup counts | `data.js HERO/REALMS.loot`, `game.js resolveAttack` | M8, M9, ammo exit median |
| 9 | Retune to M1 band | numbers only in `data.js` | M1 |

Order rationale: 0 makes every later change measurable; 1 and 2 are the owner's "too sparse" complaint and the bulk of
the decision space; 3 is the owner's explicit request and depends on the commit split that 2 already forces.
