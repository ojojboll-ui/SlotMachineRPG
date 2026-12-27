# Level design spec: dense rooms, real choices

Level designer, for the generator in `src/world/maze.js`, data in `src/world/data.js`, wake rules in
`src/world/game.js`, checks in `test/world.test.mjs`. Goal: every encounter room shows several enemies with
different threats in view at once, with pillars, corners and doors to use, loot behind danger, a clear main path and
optional risk. Reference feel: Doom RPG. The layouts are original.

## 1. What is wrong today (measured, 200 seeds per realm)

| realm | rooms/lvl | mean area | enemies/lvl | enemies per occupied room | empty rooms | mixed-role rooms | chests with >=2 foes within 4 |
|---|---|---|---|---|---|---|---|
| forest | 14.6 | 17.9 | 15.7 | 1.34 (71% hold exactly 1) | 20% | 21% | 76% |
| mansion | 17.7 | 17.8 | 20.9 | 1.40 | 16% | 25% | 84% |
| crypt | 19.3 | 19.9 | 26.7 | 1.60 | 13% | 32% | 84% |

There are enough enemies in total. The problem is fragmentation. BSP cuts 15 to 19 rooms of about 18 tiles each,
enemies are sprinkled one at a time (`rng.weighted` per enemy, a random tile per enemy), and `wake()` wakes one room,
so most fights are one or two enemies. Composition is pure chance, so most groups share a single answer (two ghouls:
sabre). Nothing places ranged enemies at the back, healers near allies, or loot behind enemies. Pillars appear only in
rooms of 35 tiles or more, which are about 2% of rooms. `tools/bot.mjs` wins 98% of runs: no tension.

Scratch tools used for these numbers (not in the repo): `/tmp/claude-0/s/918677141010/scratchpad/level/dump.mjs`
(ASCII), `stats.mjs` (metrics), `proto.js` (the BSP change in 3.1).

## 2. Targets per realm

| | forest | mansion | crypt |
|---|---|---|---|
| map size (tiles) | 21 | 23 | 23 (down from 25) |
| roomMax (interior long side) | 9 | 9 | 10 |
| rooms per level | 8-10 | 9-12 | 9-11 |
| median room area | >=28 | >=28 | >=30 |
| encounter rooms (>=2 enemies) | 5-6 | 6-7 | 6-8 |
| enemies per level, boss excluded | 18-22 | 22-26 | 26-30 |
| mean enemies per encounter room | >=3.2 | >=3.4 | >=3.6 |
| largest group | 5 | 6 | 6 |
| pickups per level | 22-26 | 24-28 | 26-30 |
| chests (with key chests) | 5 | 6 | 6 |

Prototype result (`proto.js`, change 3.1 only): forest 9.0 rooms, median area 30, p10 20, p90 48; mansion 10.7
rooms; crypt at size 23: 9.9 rooms, median 32. In 90-98% of levels one room reaches 42 tiles or more.

## 3. Generator changes (`generate()` in maze.js, in pipeline order)

### 3.1 Fewer, bigger rooms (`split`)
- Stop rule: `stop = big <= realm.roomMax && (iw*ih <= 30 || rng.int(100) < 30 + depth*10)`.
- Always stop when `iw < 9 && ih < 9`. Never split a side shorter than 9. Cut: `cut = 5 + rng.int(len - 9 + 1)`, so
  each side keeps at least 4 interior tiles.
- Data: `REALMS[].roomMax` 9/9/10, crypt `size` 23.

### 3.2 Halls: merge pass (new `mergeHalls(rooms, rng, realm)`, after BSP, before links)
- For adjacent rooms sharing an edge of 4 tiles or more, with combined area <= 72: merge with probability forest 35%,
  crypt 30%, mansion 10%. At most 2 merges per level.
- Open the shared wall in a realm pattern. Crypt: open alternate tiles, which leaves a colonnade of pillars. Forest:
  open everything except 1-2 random tiles, which leaves trees. Mansion: open the middle, keep 1 tile at each end, so it
  reads as a wide arch.
- The merged rooms get one room id (`roomOf`), keep the list of rectangles in `room.rects` and get a recomputed
  `area`, `cx`, `cy`. Everything later works on these halls, so L- and T-shaped halls appear and give corners to fight
  around.

### 3.3 Graph and zones
Keep steps 2-6 (spanning tree, spine, two locks on the spine, loops only inside a zone). New requirements, otherwise
retry (cap 40 tries):
- the spine has >= 4 rooms;
- the boss room's area is >= 36 (forest) or >= 42 (manor, crypt);
- each zone holds >= 2 rooms other than start and boss.

Start: keep a small room (area <= 20) where one exists. Otherwise carve a 3x3 start alcove: wall off a corner of a
medium room, with one doorway into the rest of it.

### 3.4 Room archetypes (new `assignArchetypes(L, spine, zoneOfRoom)` and `ARCHETYPES` in data.js)
Assign after zones are known, in this order. Set `room.kind`, `room.entry` (the door tile through which a BFS from the
start first reaches the room) and `room.depth` (the room's BFS order from the start).

| kind | shape rule | where | budget (z0) | enemies | cover | loot |
|---|---|---|---|---|---|---|
| `start` | area <= 20 | start | 0 | 0 | none | 1 ammo + 1 page in sight |
| `boss` | largest in zone 2, area >= 36/42 | spine end | boss + 4 | boss + 2 escorts | 4 symmetric pillars | none inside |
| `ante` | the spine room before `boss` | spine | 0-2 | 0-1 | 1 solid prop | medkit + ammo matching the boss's weakness |
| `arena` | area >= 36, short side >= 5 | largest on-spine room per zone | 10 | 4-6 | pillar grid, 2-4 pillars | 2-3 pickups in the back half |
| `gallery` | long side >= 7, long/short >= 1.8 | any | 8 | 3-4, ranged at the far end | pillar row or prop line across the room | 1 major item at the far end |
| `vault` | area 9-24, one doorway (dead end) | off-spine leaves | 6 | 2-3 guards | 0-1 | chest(s) + major pickup |
| `ambush` | area 16-35 | rooms with 2+ doorways | 7 | 3, flankers out of sight of the entry | corner pillars | 1 bait pickup in the middle |
| `skirmish` | area 16-35 | the first room after start, the rest | 5 | 2-3 | 0-1 pillar | 1-2 |
| `choke` | short side <= 2 or area <= 10 | between big rooms | 2 | 0-1 | none | 0-1 |

Selection: per zone, the largest on-spine room becomes `arena`. The deepest dead-end room becomes the zone's key
`vault` (zone 0: brass, zone 1: bone). Other dead ends become `vault` if their area is <= 24, else `ambush`. Shape
rules then decide `gallery` and `choke`. Rooms left over alternate `ambush` and `skirmish`, with `skirmish` first in
each zone. Minimum per level: 1 arena in each of zones 0 and 1, 1 gallery, 2 vaults, 1 ambush. When that cannot be
met, retry once, then relax.

Zone budget multiplier: z0 x1.0, z1 x1.35, z2 x1.7. Pacing below adjusts it per room.

### 3.5 Encounter composition (new `THREAT` and `ENCOUNTERS` in data.js, `composeEncounter()` in maze.js)
Threat costs: ghoul 2, hound 2, cultist 2, servant 3, shade 3, priest 3, drowned 4, mass 5. A room draws templates
for its realm until it reaches its budget (overshoot of up to 1 allowed), capped at 6 enemies. Each template slot has
a placement role: `front` (melee near the entry), `back` (ranged or healer at the far side), `flank` (out of sight of
the entry) or `guard` (beside loot).

| realm | template | slots | why it is a choice |
|---|---|---|---|
| forest | Pack | hound flank x2, ghoul front | fast pair arrives first: shotgun spread vs sabre |
| forest | Vigil | ghoul front x2, cultist back | rush through the melee to sabre the shooter, or shoot past it |
| forest | Rite | ghoul front, cultist back, priest back | kill the healer first or the fight never ends |
| forest | Hunt (z1+) | hound flank x2, cultist back x2 | |
| manor | Staff | servant front x2, cultist back | servants are weak to the pistol, cultists to the blade: switch weapons |
| manor | Seance | shade front x2, priest back, cultist back | shades are weak only to magic: spend a page or soak hits |
| manor | Haunt | shade flank x2, ghoul front | doors do not stop shades |
| manor | Choir | cultist back x3, servant front | gallery template |
| crypt | Tide | drowned front x2, priest back | rifle vs heal race |
| crypt | Wall | mass front, cultist back x2 | brute blocks the lane while the shooters fire |
| crypt | Feast | ghoul front x3, drowned front | flame bait: five in a cluster |
| crypt | Conclave (z2) | mass front, priest back x2, cultist back | |

Rules:
- A gallery uses only templates with 2 or more `back` slots. An ambush uses templates with `flank` slots. A vault
  forces one `guard` slot (the zone's highest-threat melee type).
- Mix: in a group of 3 or more, at least 2 roles (ROLE or melee), and no single attack kind may appear in every
  member's `weak` list.
- Zone 0 never draws `mass` or 2 healers. The first `skirmish` has budget 4 and no ranged enemy.

### 3.6 Placement (new `placeGroup(room, group)`; replaces the per-enemy loop in step 9)
Compute `dIn[i]`, the BFS distance from `room.entry` restricted to the room's tiles. Let `D` be its maximum.
- `front`: `dIn` in 2..3. Not in the doorway, not next to the entry door. Prefer tiles in sight of the entry (the
  player sees them on breach).
- `back`: `dIn >= max(4, 0.66*D)`, against the far wall or adjacent to a pillar or solid prop (cover). Ranged slots
  need line of sight to the tile one step inside the entry, so they shoot as you enter. Healers need line of sight to
  at least 1 ally within 5 tiles (game.js heals at reach <= 6 with line of sight).
- `flank`: no line of sight from the entry tile, `dIn <= 3`, beside the entry wall or behind the first pillar.
- `guard`: within 2 tiles of the chest or pickup it guards, between it and the entry (`dIn` smaller than the loot's).
- Keep groups compact: every member within 6 tiles of the group centroid, so a gunshot or Black Flame meets several.
- Each group gets `e.group = room.id` (halls and loops included). Boss escorts get the boss's group.
- Start safety: no enemy within BFS 5 of the start, none with line of sight to the start tile. The first group is
  visible within 4-7 steps (today: 6.3-6.8).

### 3.7 Wake by group (small change in `wake()` in game.js)
- Wake `o.group === e.group` instead of the same `roomOf`. This keeps today's behaviour, and merged halls wake as one.
- Optional (gameplay decision): gunshots (`shot`, `scatter`, `heavy`) also wake sleeping groups within BFS 6 of the
  hunter, through open doorways. The sabre and magic stay quiet, which gives silent kills a reason to exist.
- Patrols (P3): one `patrol` enemy per zone 1+ (hound in the forest, shade in the manor, ghoul in the crypt). It walks
  between two room centres while asleep, using today's `pathStep` toward a waypoint, and wakes by line of sight. It
  joins whatever fight it walks into, which breaks up the room-by-room rhythm.

### 3.8 Cover: pillars and solid props (`placeCover(room)`)
- Pillars are wall tiles. They block movement and sight, and they make corners to peek around. Patterns:
  - arena: 2x2 grid at 1/3 and 2/3 of each axis, or a 3x3 grid if the short side is >= 8;
  - gallery: a row across the room at 60% depth, every other tile (enemies at the back shoot through the gaps);
  - boss room: 4 pillars, symmetric;
  - crypt halls: colonnades, two rows 2 tiles in from the long walls;
  - forest: irregular trees, 2-5 per room, 55% chance on a 3-step lattice plus 1-tile jitter.
- A pillar is never next to a door or doorway, never on the entry-to-far-side path when that would make the room's
  floor disconnected, and keeps 1 free tile to the wall.
- Solid props (new): deco entries with `solid: true` block movement but not sight, like chests. A melee enemy has to
  path around one, so a prop line makes a firing line, and a prop is cover for `back` slots. Kinds, for art:
  forest `log`, `headstone`; manor `table`, `piano`, `sofa`; crypt `sarcophagus`, `altar`. 1-3 per arena or gallery,
  1 per vault. Reachability works exactly like chests (`safe()`). `blocked()` and `passable` in game.js, and the
  block function of `pathStep`, must treat them like chests: store them in `L.props`, or flag them in `L.decos` and
  index them.
- Half-walls (P3, needs the renderer): a `T.LOW` tile drawn at half height, which blocks movement and not sight. Same
  role as a solid prop. Only if graphics wants it.

### 3.9 Doors and sight lines
- Manor: every `arena`, `gallery` and `vault` entry gets a door (100%), other doorways 60%. Crypt: arena and vault
  entries 100%, others 25%. Forest: no doors; open edges get widened to 2 tiles 60% of the time (clearings).
- A closed door blocks sight, and non-phase enemies cannot path through it (see `pathStep`). So a door gives a
  breach: you open onto a whole tableau at once. Shades are the exception, which makes them the manor's threat.
- Breach rule: from the tile one step inside `room.entry`, facing in, `inView` sees >= 2 group members (arena,
  gallery, skirmish). An ambush shows <= 1 at breach, and its flankers wake on the next step.
- Overlooks (forest and crypt): when two encounter rooms join through a 2-wide arch, keep their groups within line of
  sight of each other's arch tiles, so the next fight is already on screen during the current one.

### 3.10 Loot behind risk (`placeLoot()`; replaces the per-room pickup loop)
- Classes. `minor`: bullets, shells. `major`: medkit, a spell page, cartridges, shotgun, rifle.
- About 30% of pickups are `minor` and free: in start, choke, ante and calm rooms, or on the near half of encounter
  rooms. The rest go in the back half of encounter rooms (`dIn > max dIn of the group's front slots`) or in vaults.
- Every `major` pickup and every chest: >= 2 living enemies within 4 tiles at generation, or inside a vault whose
  guard group has >= 2 members.
- Caches: in arenas, 2-3 pickups next to each other behind the back line. That is the "do I push for it" decision.
- Weapons: the shotgun goes in a zone-0 vault that is not the key vault (a real detour). The rifle goes in a zone-1
  gallery's back line.
- The ante room supplies ammunition for the boss's weakness: forest stag (blade) a medkit; manor widow (scatter)
  shells; crypt waiter (heavy) cartridges.
- Chest count per data (`realm.chests`, today +2 for keys): put at most 2 chests per room and at least 1 in every
  vault.

### 3.11 Keys and locks
- Brass key in zone 0's key vault, bone key in zone 1's. Both are guarded: guard group budget x1.3, including the
  zone's toughest melee.
- See-the-lock-first: within a zone, `bfsDist(start, lock) < bfsDist(start, key)` in >= 70% of levels. Pick, among
  the qualifying dead ends, the key vault farthest past the lock's doorway. The locked door then becomes a visible goal
  before the hunt for the key.
- Unchanged guarantees: the key is reachable before its lock, chests and props never cut the level, everything is
  reachable with both keys.

### 3.12 Pacing (start to boss)
1. Start (calm, 0 enemies) shows a doorway into a 2-3 enemy `skirmish` (budget 4).
2. Zone 0: skirmish, then a calm beat (choke or loot), then the zone-0 arena (budget 10, 4-5 enemies), then the brass
   vault. Optional side vault with the shotgun.
3. Zone 1 (x1.35): gallery, ambush, then the zone-1 arena (5-6 enemies) as the set piece, then the bone vault.
4. Zone 2 (x1.7): one big encounter (arena or gallery), then the calm `ante` with supplies, then the boss room (boss
   plus 2 sleeping escorts at the far side by the exit, 4 pillars).
- After every arena, the next room on the spine is calm (budget <= 2): a rest beat.
- Target: mean threat per encounter room in z2 >= 1.4x z0.

### 3.13 Realm identity and set dressing (`dressRoom(room)`)
- Forest (Black Wood): clearings, tree pillars in irregular rings near the walls; a `graveyard` variant (1 per level,
  an arena or skirmish) with headstones in rows of 3 at a 2-tile pitch. Graves, stumps and bones scattered at 12% on
  edge tiles and 4% inside. Lamps at clearing joins.
- Manor (Ashcombe): furniture against walls: armchair, clock, table (solid). Candles flank every doorway inside
  rooms of kind arena, gallery and vault. A gallery is a portrait hall (wall variant, see landmarks). 10% edge
  density, 2% inside, a straight centre lane kept clear.
- Crypt (Beneath): colonnades, sarcophagi in rows (solid), ossuary niches as a wall variant on vault walls, braziers
  flanking the boss arena and each lock door.
- A light in every room. Arenas get 2, at opposite ends, so the back line is lit and readable (as it is, fog would
  hide ranged enemies). Props never go in the doorway or on `dIn <= 1`.

### 3.14 Landmarks and minimap
- One landmark per arena and per vault: a unique set-piece prop (forest: standing stone, hanging tree; manor: grand
  clock, organ; crypt: idol, bone throne) near the room centre, so the minimap and the 3D view agree.
- `L.wallSkin` (Uint8Array per tile, new): a wall texture variant per room kind (gallery portraits, vault ossuary or
  gilt). `raycast.js` `wallVariant()` reads it when present. Graphics owns this.
- Minimap (app.js `drawMinimap`): show lock doors in key colour (brass, bone) once seen; key chests with a distinct
  icon; vault doorways ticked once seen; room names (`room.label`, e.g. "Chapel", "Portrait Gallery", "Ossuary")
  shown in the status line on entering a room. Reveal radius 9 is fine for 21-23 maps.

## 4. Data fields to add (data.js)

- `THREAT = { ghoul:2, hound:2, cultist:2, servant:3, shade:3, priest:3, drowned:4, mass:5 }`.
- `ARCHETYPES = { arena:{budget:10, maxN:6, pillars:'grid', lights:2}, gallery:{budget:8, ...}, ... }` (table 3.4).
- `ENCOUNTERS[realmId] = [{ id, kinds:['arena','skirmish',...], minZone, weight, slots:[{type, role}] }]` (table 3.5).
- `REALMS[]`: `size`, `roomMax` (2); `merge` (0.35/0.10/0.30); `doorChance {entry, other}`; `props:[solid kinds]`;
  `landmarks:[...]`; `labels:{arena:[...], gallery:[...], vault:[...]}`; drop `density` (budgets replace it).
- Level output: `room.kind`, `room.entry`, `room.label`, `room.rects`; `enemy.group`; `L.props` (solid), `L.wallSkin`.
  `app.js` restores saves by regenerating from the seed, so bump `SAVE_VERSION` when the generator changes.

## 5. Prioritised work list with a test metric for each

Metrics go into `test/world.test.mjs` over seeds 1-200 per realm, unless noted. "Encounter room" means a room with 2
or more enemies.

| # | change | file / function | metric |
|---|---|---|---|
| P1.1 | bigger rooms, 3.1 | maze.js `split`, data.js sizes | rooms per level in the table 2 range; median area >= 28; boss area >= 36/42 in 100% |
| P1.2 | archetypes, 3.4 | maze.js `assignArchetypes`, data.js `ARCHETYPES` | every level has start, boss, ante, >= 2 arenas, >= 2 vaults; key chests in `vault` or `arena` 100% |
| P1.3 | budgets and templates, 3.5 | data.js `THREAT`, `ENCOUNTERS`; maze.js `composeEncounter` | mean enemies per encounter room >= 3.2/3.4/3.6; rooms with 0 enemies other than start/ante/choke <= 1 per level; groups of 3+ with no common weakness >= 90%; mixed role >= 85% (today 21-32%) |
| P1.4 | placement roles, 3.6 | maze.js `placeGroup` | in >= 85% of groups every ranged or healer member is farther (`dIn`) than every melee member; healers see an ally within 5 in 100%; no enemy within BFS 5 of, or in sight of, the start |
| P1.5 | wake by group, 3.7 | game.js `wake` | simulated spine walk (helper `walkSpine(L)`: BFS path start, brass, lock, bone, lock, exit): mean enemies awake and in line of sight at the moment a group wakes >= 3 (today about 1.4) |
| P2.1 | loot behind risk, 3.10 | maze.js `placeLoot` | every chest and every major pickup has >= 2 enemies within 4 tiles, or sits in a vault with >= 2 guards: 100% (chests today 76-84%); >= 65% of pickups in encounter rooms or vaults |
| P2.2 | cover, 3.8 | maze.js `placeCover`; game.js `blocked`, `pathStep` | every arena has >= 2 pillars; >= 70% of `back` enemies are next to a pillar or solid prop; the existing reachability tests are extended to solid props |
| P2.3 | breach and doors, 3.9 | maze.js door pass | breach view (`inView` from entry+1) sees >= 2 group members in >= 75% of arena, gallery and skirmish rooms; ambush rooms <= 1 |
| P2.4 | keys, 3.11 | maze.js `placeKey` | key guard group >= 3 enemies in 100%; lock seen first (BFS) >= 70% |
| P2.5 | pacing, 3.12 | maze.js budgets | z2 mean threat per encounter room >= 1.4x z0; first group sighted within 4-7 steps on the spine walk |
| P3.1 | set dressing and landmarks, 3.13-14 | maze.js `dressRoom`; data.js | every arena and vault has a landmark; deco density per realm within +-3 points of target |
| P3.2 | patrols, noise wake | game.js `endTurn` | patrols join 1 fight they did not start in >= 40% of bot runs |
| P3.3 | minimap labels, wallSkin | app.js, raycast.js | by eye (screenshots) |
| P3.4 | balance check | tools/bot.mjs | bot win rate 75-90% (today 98%); crypt deaths >= forest deaths; spins per realm reported before and after |

Keep the four existing tests passing unchanged. They are the solvability guarantee.
