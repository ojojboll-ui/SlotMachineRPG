# Production plan

Production lead's merge of the five specs (art-direction.md, graphics.md, gameplay.md, levels.md, audio.md).
Where specs disagree, this file decides.

## Decisions

- Virtual width stays 240 px. View height `VH = clamp(H - 253, 150, 224)` (art direction).
- Levels: fewer, bigger rooms (9-11 per realm, median area >= 28) holding packs of 3-5 mixed enemies placed by role
  (levels.md P1.1-P1.5). Rooms and packs wake together.
- Combat: telegraphed fixed intents replace hit chance (gameplay.md). Strike window after a base attack spin:
  TAKE / RESPIN / GAMBLE. Respin and gamble call only `S.playRespin` / `S.playGamble`.
- Gamble rule: a win doubles every line effect of the pending strike (x2, x4, x8); a loss wipes the line effects but
  the middle row and Eye hits stay. Respin: the new outcome replaces the pending strike, no extra ammo.
- Balance targets: smart bot 60-80%, target-blind bot <= 40%, random <= 20%. Enemies in view per attack turn >= 2.5.
- Art: 96x96 enemy sprites (bosses 144) from a part rig with ramps, rim light, role-coloured eyes, 13 frames.
  Per-realm coloured fog, brighter ambient, lantern radius 7. Particles. Bigger first-person weapons.
- Audio: RMS-normalised categories, distinct weapon sounds, weak/resist hit sounds, layered music per realm by
  threat level, mixer with ducking that works.
- Save version goes up (levels change).

## Ownership in round 2a (parallel, separate worktrees)

| Agent | Owns (may edit) | Must not edit |
|---|---|---|
| Levels | `src/world/maze.js`, new `src/world/levels-data.js`, new `test/levels.test.mjs` | game.js, data.js, ui, gfx |
| Gameplay | `src/world/game.js`, `src/world/data.js`, `tools/bot.mjs`, `test/world.test.mjs`, new `src/world/strike.js` | maze.js, ui, gfx |
| Graphics | `src/gfx/*` (new files allowed), minimal sprite/particle wiring in `src/ui/app.js` | world, slot, audio |
| Audio | `src/audio/*`, new `tools/audio-check.mjs`, new `test/audio.test.mjs` | everything else |

Round 2b (after merge): **UI / art direction** owns `src/ui/*` and wires everything: layout, type, HUD, target
plate, intent markers, strike window with respin and gamble, effects, music layers, title and chapter screens.

## Contracts between agents

- Enemy objects from `generate()` keep their current fields and add `group` (int, pack id, -1 if alone),
  `zone` (0-2), `post` ('front' | 'back' | 'flank' | 'guard' | 'boss'). Gameplay may add fields in `enterRealm`
  (for example `elite`, `intent`). `makeEnemy` stays in maze.js; gameplay must not rely on fields it does not set.
- Level objects keep: `w, h, tiles, zone, rooms, roomOf, start, exit, locks, chests, enemies, pickups, decos`.
  Levels may add `props` (solid set dressing: blocks movement, not sight: `{x, y, kind}`) and room `type`
  (archetype). Gameplay must treat a tile with a prop as blocked for movement (like a chest) and see-through.
- Enemy intent (gameplay, read by UI): `e.intent = { kind: 'strike'|'aim'|'windup'|'lunge'|'heal'|'summon'|'move'|'idle', dmg, tiles?, target? }`,
  updated at the end of every enemy turn and after the player moves.
- Strike window (gameplay, read by UI): pure functions in `src/world/strike.js`:
  `previewStrike(run, res, target)` -> fx without applying; `applyStrike(run, pending)` -> events (and the enemy turn);
  `respinReels(run, pending)` -> per reel `{ reel, price (from S.respinPriceFor), killChance }`;
  `gambleStrike(pending, won)` -> new pending. The UI calls the session functions and passes results in.
- Sprites (graphics, read by UI): `SPR[look]` gains `frames: { idle: [img], walk: [...], attack, hurt, death }`
  while keeping `img` and `h` for compatibility. Particles: `src/gfx/particles.js` with
  `spawn(kind, wx, wy, opts)`, `update(dt)`, and a render pass the raycaster runs against its depth buffer.
- Sounds (audio, read by UI): every current SFX name keeps working. New names and the music API
  (`audio.setThreat(0-3)`, `audio.realm(id)`, `audio.stinger(name)`) are listed in `docs/design/audio-api.md`.

## Gates for every agent

`npm test` passes, `npm run build` succeeds, no change under `src/slot/`, and the agent's own metrics from its spec
are reported with numbers.
