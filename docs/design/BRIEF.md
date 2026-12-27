# One-Armed Hunter: team brief

Written by the production lead for the art, graphics, gameplay, level and audio roles.

## The game today

A Lovecraftian first-person dungeon crawler played on a five-reel slot machine. Portrait, touch first, one HTML file
built with esbuild (`npm run build` writes `index.html` and `dist/artifact.html`). Everything on screen and every
sound is generated in code at start-up: no image or audio files.

- `src/slot/` is the One-Armed Hero slot machine (5×3, 10 lines, expanding wild, scatter free spins, Hold & Spin,
  single-reel respin priced at its expected value, 50/50 gamble). RTP 96.00%. **It must not change.** Credits move only
  in `src/slot/session.js`. Respin (`playRespin`) and gamble (`playGamble`) exist there but the dungeon UI does not
  offer them yet.
- `src/world/` holds the crawl: `data.js` (weapons, spells, enemies with roles and weak/resist kinds, realms),
  `maze.js` (BSP rooms, spanning-tree doorways, two locks with keys in chests, guardian before the exit), `game.js`
  (Doom RPG style turns: walking, turning, medkits, spells are free turns; attacking and opening chests are paid
  spins; the reels' middle row strikes with the drawn weapon's symbol, winning lines fire symbol powers).
- `src/gfx/` draws it: `raycast.js` (240-px-wide grid raycaster, sliding doors, textured floor and ceiling, sky,
  coloured light map, fog, billboards), `textures.js` and `sprites.js` (procedural 64×64 textures and sculpted Canvas
  sprites crushed to pixel art), `icons.js` (reel symbols, first-person weapons), `crt.js` (WebGL CRT presenter with
  bloom), `paint.js` (pixel toolkit).
- `src/ui/app.js` is the whole screen: view on top, status bar, slot cabinet, controls; targeting by tap or T; magic
  menu; edge chevrons for off-screen enemies; minimap.
- `src/audio/` is FM synthesis and a step sequencer from One-Armed Hero plus a few dungeon sounds.
- `tools/bot.mjs` plays whole runs with the real rules for balance; `npm test` checks the slot maths, level
  solvability and that the dungeon never moves credits.

## What the owner wants now

1. **Respin and gamble** in the dungeon.
2. **AAA graphics and gameplay with a distinct retro 90s arcade look.** Think the best of 1993-1997 arcade and
   console craft: bold readable silhouettes, rich dithered palettes, chunky pixels, juicy feedback, big confident
   type, attract-mode polish. Not a muddy dark screen.
3. **Gameplay like Doom RPG at its best:** the screen is constantly full of choices. "It was always a trade-off which
   enemy to attack or avoid." Today it feels too sparse: enemies are spread out, fights are one at a time, there is
   too little to weigh.

## Hard constraints

- Never change `src/slot/` maths or let the dungeon change credits, reels, paytable or RTP. The bet must change
  nothing in the dungeon.
- One self-contained HTML file. No external assets. Runs on phones (WebGL 1, a 2D fallback exists).
- Original work only: inspired by Doom RPG, Eye of the Beholder and 90s arcade boards, never a recreation of a
  specific game's characters, art, levels or music.
- All text in the game in English.
