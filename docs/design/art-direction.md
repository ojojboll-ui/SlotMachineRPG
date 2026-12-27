# One-Armed Hunter: art direction

Written by the art director. It sets the visual target and gives an ordered list of work. Every item names files
and has a check you can do from a screenshot (390×760 viewport, Playwright, SwiftShader, as in the brief).
Everything stays generated in code. `src/slot/` is not touched.

## 0. Where we are (screenshots of build at time of writing)

- **Title:** the top half is the sky panorama stretched 2×. The orange cloud bands and the moon-face blob read as
  smudges. The bottom half is flat black with thin 1× text. The logo is the 5×7 font at 3× in a flat colour, with
  no outline, bevel or gradient. The screen has no motion and no sense of menace.
- **Chapter card:** a paragraph of text over the dimmed game. No picture, no transition.
- **Play:** the view is 206 px of a 467-px canvas (44%). The control pad takes about 150 px of large flat purple
  slabs, which spends the most screen on the least interesting thing. Forest walls up close are a mush of grey and
  violet. The forest sky has a scribbled orange band. Enemies sit in murk: the stag at range is a dark violet shape
  on a dark violet ground. The first-person hand and revolver are small (about 50 px), pale, and half hidden.
- **Target info** is three lines of dim 1× text in the top-left corner and runs under the minimap ("SUM|ONER").
  Messages sit bottom-left on top of the weapon.
- **Cabinet:** the reel symbols are good and should stay. The frame is two hairlines. The bet and RTP rails are
  cramped. The win label covers the bottom row.
- **Best asset today:** the crypt guardian (big face, emissive eyes, clear silhouette). Every enemy should reach
  that standard.

## 1. The look in one paragraph

A late arcade board under a cabinet lamp. Every screen pairs **one cold ambient colour with one hot accent**, so
silhouettes jump out. Pixels stay chunky at 240 px wide. Gradients are **ordered-dithered ramps**, never smooth.
Everything that matters, such as enemy eyes, pickups, the attack row and damage numbers, is **emissive** and
blooms through the CRT. Type is big, outlined and confident. Every action answers within 2 frames with a flash, a
shake, a number or particles. The dark is coloured (indigo, oxblood, verdigris), never black mud. Target: in a
greyscale screenshot, the brightest 10% of pixels should be enemies, pickups, the weapon and the HUD numbers.

## 2. Canvas, resolution and layout

**Keep the 240-px virtual width.** At 390 CSS px that is 1.625 CSS px per pixel (3-5 device px on phones): chunky,
and close to the 256/320-wide boards of the period. Height stays derived from the aspect ratio (400-520, 467 on
the test phone).

New vertical budget at H=467 (other heights: the controls absorb the difference, with a minimum of 96):

| Band | y (H=467) | Height | Content |
|---|---|---|---|
| View | 0-214 | `VH = clamp(H-253, 150, 224)` | Raycast view, target plate, minimap, edge arrows, message ticker |
| Status strip | 214-230 | 16 | Hunter HP bar, ward, weapon and ammo, keys, spells |
| Cabinet | 230-338 | 108 | 3 px brass frame, reels 5×(34×30) as now, LED row (credit, bet, win) |
| Controls | 340-463 | H-344 | Two rows of buttons, each ≥ 44 px tall (≥ 70 CSS px) |

- Bet up/down **moves into the LED row**: `◀ BET 100 ▶` in the centre, CREDIT on the left, WIN on the right. This
  frees the side rails. The rails become 22-px brass **pillars** holding `?` (top) and `MAP` (bottom), with lamp
  studs that light in sequence during spins.
- Minimap: 44×44 at (192,4). 1-px brass frame (#c8862a outer, #3a2410 inner), background #07040b at 75%.
- **Target plate:** top-left, x 4-184, y 4-26. Line 1: name in GOLD with the role badge (§5) on its right. Line 2:
  a 56×4 HP bar, then attack-kind icons: weak ones in #ffb020 with "×2", resisted ones in #6a6a88 with "½". It
  never crosses x=186, so it never overlaps the minimap. Background #07040b at 70%, 1-px left accent bar in the
  role colour.
- **Message ticker:** one line centred at y = VH-11 on a 9-px band (#07040b at 60%). The newest message only, held
  1.6 s. The weapon is drawn after the band so it is never covered.
- Banners (FREE SPIN, BLOOD MOON, ROOM CLEAR, BIG WIN) are centred in the view at y = VH/2-12 using display type
  (§4).

## 3. Palettes

### 3.1 UI palette (constants at the top of `src/ui/app.js`)

| Name | Hex | Use |
|---|---|---|
| INK | #07040b | Outlines, panel shadows |
| PANEL | #150e20 | Cabinet body, control plate |
| PANEL_HI | #2c2044 | Button face |
| PANEL_LO | #0d0814 | Button bottom-right bevel |
| BRASS 0-4 | #3a2410 #7a4a1a #c8862a #ffc23a #fff0a0 | Frames, bevels, GOLD = BRASS3 |
| TEXT | #f3e6c9 | Body text |
| DIM | #9a8cc0 | Labels |
| BLOOD | #e8242e / dark #6a0c14 | HP, danger, ATTACK button |
| WARD | #5ab0ff | Ward overlay, lantern line |
| ARCANE | #b45aff | Magic, tome |
| ACID | #9cff5a | Heals, laudanum |
| LED | #ff3a1a on #1a0604 | Credit and win digits (7-seg look made with the font plus a 1-px #ff3a1a glow) |

### 3.2 Realm palettes (`src/world/data.js` fog, `src/ui/app.js` ambient, `src/gfx/textures.js` ramps)

The fog colour is a **saturated mid-dark**, so depth reads as coloured haze. Ambient goes up about 25%. Every realm
names a **rim colour**, used for the enemy rim light (§5).

**The Black Wood: moonlit indigo, amber lanterns, acid wisps**
- Sky ramp (top→horizon): #0e0a24 #1b1440 #2e2260 #4a2e72 #7a3a6a. The moon is #f2e8c8 with a dithered halo of
  2 rings (#9a8ab8, #4a3a78). Cloud bands are #2e2260 and #4a3a7a only: **remove the orange bands and the face
  blob.** Two layers of tree silhouettes in #0c0a1c and #161232 against the horizon.
- Ground ramp: #101a1e #1a2e2a #2a4634 #3e6040 #5a7e4a. Path stones #4a4a5a, #6e6a7a.
- Trunk walls: bark #1a1420 #2e2234 #4a3a4a #6e5a5e, with moss #2e5a3a. Each 64-px texture is **2-3 distinct
  trunks with 1-px highlight edges** on the moon side, not noise.
- Fog (34,28,74) #221c4a, fogDist 9. Ambient [0.46, 0.46, 0.66]. Accent: lamp amber #ffb547. Rim: #8ab0ff.

**Ashcombe Manor: oxblood, gilt, candle**
- Wallpaper #3a0e1c #5a1628 #82263a #a8404a with a damask repeat in #6e2236. Wainscot (bottom 22 rows of the
  texture) in wood #2a160e #4a2a18 #7a4a26 #a86a34, with a gilt rail of #d8a040 and a highlight of #ffd27a.
- Floor: parquet #3a2014 #5a3420 #7a4a2a, plus a carpet runner #5a1020 / #8a2030 with a gold border.
- Ceiling: coffered #20101a #34202a.
- Fog (46,16,32) #2e1020, fogDist 8. Ambient [0.40, 0.29, 0.34]. Accent: candle #ffcf6a. Rim: #6ae0ff (spectral).

**The Crypt Beneath: verdigris, bone, ember**
- Stone #161c20 #26323a #3e504e #5e7066 #829282. Verdigris streaks #2e6a5a and #4ac0a0. Bone niches #e8dcb8 and
  #b0a080.
- Floor: wet flags #1a2226 #2a3638 with 1-px specular #6a8a8a at the joints.
- Fog (16,34,36) #102224, fogDist 7. Ambient [0.30, 0.34, 0.34]. Accent: brazier #ff7a2a, core #ffd05a.
  Rim: #ffb060.

Lantern (`app.js` `lantern`): [1.1, 0.88, 0.62], radius 5.6 → **7.0** (`raycast.js` `light`). Light map
quantisation stays at 6 levels; that dither is part of the look.

## 4. Typography (`src/ui/text.js`, `src/gfx/font.js`)

Keep the 5×7 font and add three styles to `text()` through `o.style`:

1. **body** (default): 1× with a 1-px drop shadow in INK, as now.
2. **outline**: an 8-way 1-px INK outline, then the fill. Used for anything drawn over the 3D view (target
   plate, ticker, floats, HUD numbers). It ends the colour fringing over busy pixels.
3. **display**: 2×, 3× or 4×. A 1-px INK outline at the final scale, a **2-tone vertical fill** (top 3 glyph rows
   use the light colour, bottom 4 the base colour; one dither row between them), and a 2-px offset shadow in the
   style's dark colour. Presets, as [light, base, shadow]:
   - gold: #fff0a0 / #ffc23a / #7a4a1a
   - blood: #ff8a6a / #e8242e / #4a0810
   - bone: #ffffff / #e8dcb8 / #4a3a2a
   - arcane: #f0c8ff / #b45aff / #2a0a4a

   Cache each preset as a pre-tinted canvas, as `tinted()` does now.
- Never use 1× text below DIM brightness over the view. Letter-space `CHAPTER I` style captions with 1 extra px.
- Numbers that matter (HP, ammo, credit, win, damage) are always outline or display, never body.

## 5. Enemy readability (`src/gfx/sprites.js`, `src/gfx/raycast.js`, `src/ui/app.js`)

Rules for every enemy sprite:
- **Silhouette test:** filled solid black at 24 px tall, each enemy is still identifiable and distinct from the
  others: hound low and long, cultist a hooded triangle, priest a tall triangle with a staff, servant square
  shoulders, shade a tattered teardrop, drowned hunched with long arms, mass a wide blob, ghoul a lanky crouch.
- **Value:** the main body mid-tone has luminance ≥ 35%. Use 3-4 tone ramps with a **1-px light edge** on the top
  and left. Outline stays #07040b.
- **Eyes are emissive (alpha 254) and coloured by role**, so the whole room reads at a glance:
  plain #ffe8c0 · ranged #ffe14a · fast #ff3a2a · heal #7aff6a · tank #ff8a1a · phase #6ae0ff · summon/boss
  #ff3aff. Eyes are 2×2 px at 64-px sprite scale, minimum.
- **Rim light:** in `raycast.js` sprite shading, any opaque texel that borders transparency on its left or right
  edge gets +35% of the realm rim colour (precompute a per-sprite rim mask at build time; nothing extra per
  frame). Awake enemies use `fogK` 0.35 (now 0.55) and `bright` 0.5.
- **Scale:** a normal enemy at 2 tiles is ≥ 64 px tall in a 214-px view. Bosses are ≥ 1.4× a normal enemy.
- **Role badge:** a 7×7 icon in the role colour, drawn above the HP bar of every awake enemy in sight, not only
  the target: ranged = crosshair, fast = double chevron, heal = cross, tank = fist block, phase = wavy line,
  summon = eye. These let players weigh the room at a glance, which is the core of the game.
- HP bars: 2 px tall, BLOOD on #3a0a10, white 1-px tick at each 25%. Enemies out of reach get a bar at 50%
  brightness. The `×2`/`½` tag beside the bar uses the outline style.
- **Edge arrows** (`drawEdgeMarks`): 5×7 chevrons in the enemy's role colour, pulsing at 2 Hz between 60% and
  100%, stacked by distance (nearest is biggest, 7×9). Arrows for enemies in reach get an INK outline and a white
  core pixel. Behind you: bottom edge, centred.

## 6. First-person weapons (`src/gfx/icons.js` `fp*`, `src/ui/app.js` `drawView`)

- Weapons are **twice the current size**: revolver ~88 px wide, coach gun and rifle ~120 px wide entering from
  the lower right, sabre ~100 px from the lower right. Each has 3-tone metal (#2a2e3a #6a7088 #c8d0e8), a
  #ffffff glint pixel row, wood (#4a2410 #7a4220 #a8642e), and a gloved hand (#2a1a14 #4a3020 #6e4a30). Base sits
  at the view bottom with 8 px of bob.
- Fire: **frame 0** muzzle flash 48×48 emissive (#fff8d0 core, #ffb030 petals, #ff5a10 tips) plus view light
  flash +0.8. **Frames 1-2:** the flash shrinks to 32 px, the weapon kicks 12 px down and 4 px right. **Frames
  3-10:** it eases back. Two 2×1 brass casings pop out to the right with gravity (revolver: none; coach gun: 2
  shells on the "reload" after the spin).
- Sabre: a 4-frame swing. A smear arc (3 bands: #ffffff, #ffe0a0, #c8862a at 50% dither) sweeps right→left in
  frames 1-3, and the blade is hidden on the smear frames.

## 7. Juice: frame-by-frame (60 fps; implement in `src/ui/app.js`, small helpers in a new `src/ui/fx.js`)

**Hit on an enemy (per damage event)**
- f0: the sprite is drawn as a pure #ffffff silhouette (tint fn → white, keeping alpha). **Hitstop:** enemy bob and
  lunge freeze for 4 frames.
- f2-f6: tint #ff5a40 at 60% → 0. Knockback of 0.06 tiles away from the camera, easing back over 10 frames.
- f0: the damage number spawns at sprite top centre. Normal hits: outline style 2×, #fff0c0. Weak hits: display
  gold 2× followed by "×2". Resisted hits: outline 1×, #8890a8. Elder Sign crits: display arcane 3×, "CRIT 24".
  The number pops from 3× to 2× over 5 frames, then rises 20 px over 42 frames (ease-out), with a horizontal
  jitter of ±4 px per event so that stacked hits fan out. It fades over the last 12 frames.
- 6 spark pixels (2×2, #ffe0a0 → #ff5a10) fly out from the hit point and fall over 20 frames.
- Screen shake: resist 0, normal 1 px, weak 2 px, crit 4 px. Decay ×0.82 per frame. Always through the CRT
  uniform (already wired).

**Kill**
- f0-f1: white silhouette. Plus a 1-frame 12% white flash over the view if it was the last awake enemy in the room.
- f2-f20: the sprite **dither-dissolves** (alpha 1→0 through the existing Bayer test) while it sinks 0.2 tiles.
  At the same time 16-24 **pixel chunks** (3×3 px, colours taken from the sprite, 4 of them #ff3a1a blood or the
  realm's ichor: forest #6aff3a, manor #6ae0ff, crypt #ff9a3a) burst outward and upward with gravity, bounce
  once on the floor line, and fade by f36. Cap at 64 particles in total.
- The role-colour eyes linger for 12 frames after the body is gone, then wink out. This is our signature beat.
- Room cleared: a "ROOM CLEAR" banner in display gold 2×, sliding in from the left over 8 frames, held for 40,
  and leaving to the right.

**Hunter takes damage**
- A red **edge vignette**, not a full-screen tint: a 10-px band of #e8242e dithered from 70% at the edge to 0,
  on the side the blow came from (left, right, or full frame for a blow from in front), fading over 18 frames.
- The HP bar shakes ±1 px for 8 frames. The lost segment turns white and drains over 24 frames (a "ghost bar").
  Below 30% HP the bar border pulses BLOOD at 2 Hz and the edge vignette breathes at 15%.
- "-6" in outline style 2× BLOOD rises from the HP bar.

**Reels**
- Spin start: reels blur, every other frame offset by 2 px vertically with 70% alpha. The rail lamps chase
  (6 studs per pillar, 1 lit at a time, 40 ms step).
- Each reel stop: 3-px overshoot then settle (as now). The reel's frame segment flashes BRASS4 for 2 frames, and
  a stop thunk sound.
- **Tease:** with 2 Blood Moons showing, the remaining reels spin 1.6× longer and their frame pulses BLOOD.
- **Row strike link (most important):** when the middle row strikes, each striking cell flashes white for 2
  frames, then a 2-px **tracer** (head #ffffff, tail #ffc23a, 10 px long) flies from the cell up into the view to
  the target over 8 frames. The enemy hit reaction starts on the frame the tracer arrives. Tome strikes use an
  ARCANE tracer, ward cells send a WARD ripple to the HP bar, laudanum sends ACID to the HP bar. This makes the slot
  visibly fight.
- Win lines: the 2-px gold line now has a 1-px INK outline. Cells on the line brighten +40% on a 250 ms beat. The
  win label moves to the LED row (it no longer covers the bottom reel row) and counts up from 0 at 20 steps a
  second, with a tick sound.

**Win tiers (win ÷ bet)**
- < 5×: count-up only.
- 5-15×: "WIN!" in display gold 3× over the cabinet for 50 frames, rail lamps all lit, 12 coin pixels.
- 15-50×: "BIG WIN" in display gold 4× that drops in with squash (scale 4→5→4 over 6 frames). A 40-particle
  coin fountain (4×4 gold coins with a 1-px #fff0a0 glint, spinning by width 4→2→4) rises from the reels. Cabinet
  frame chaser lights run at 30 ms. Shake 2 px.
- ≥ 50×, Hold & Spin grand, Blood Moon award: "MONSTROUS WIN" or the feature name in display blood 3× on a
  black band across the view, a 3-frame screen-wide white flash, then the same fountain for twice as long.
  A tap skips to the final number.

## 8. Cabinet, respin and gamble (`src/ui/app.js` `drawSlot`)

- **Frame:** 3-px bevel (outer BRASS1, middle BRASS2, inner highlight BRASS4 on the top and left only), on PANEL.
  Reel window background #0c0912. The top 6 and bottom 6 px of each reel are shaded with a dither to INK at 70%,
  to suggest a drum.
- **Attack row:** brass pointer pins (5×7 triangles in BRASS3, emissive) at both ends of the middle row, plus a
  1-px gold line (#ffc23a at 25%) above and below. During a fight the pins glow in the drawn weapon's kind
  colour (blade #e8f0ff, shot #ffc23a, scatter #ff8a1a, heavy #ff3a1a).
- **Respin (gameplay owns the rules; this is the look):** after a resolved spin, a 9-px **tab under each reel**
  shows the respin price in LED digits ("R 140"). The cheapest tab gets a 1-px white border. Tapping a tab dims
  the other four reels to 45% under a dither veil, runs a chasing brass border round the chosen reel, and spins
  only that reel with blur. Tabs fade out over 8 frames when the player moves or attacks again. Respin results use
  the same strike tracers as a normal spin.
- **Gamble:** after a winning spin the ATTACK button turns into two half-buttons, `GAMBLE ×2` (ARCANE) and
  `COLLECT` (gold). On GAMBLE the reel window clears to INK and shows a 48-px **coin** (code-drawn: an Elder Sign
  face in gold, a skull face in bone), plus two choice buttons, `SIGN` and `SKULL`. The coin flips by scaling its
  width with |cos|, 14 frames per half-turn slowing to 30, over about 1.2 s. On a win: a gold burst (24
  particles), the amount doubling with a count-up, "×2" in display gold. On a loss: the coin cracks (2 frames of
  a white crack line), breaks into 12 ember chunks that fall, and the win amount drains to 0 in BLOOD. A ladder on
  the left pillar shows the current and next value.

## 9. Controls (`src/ui/app.js` `button`, `drawControls`)

- The control plate is PANEL with a 1-px BRASS1 top edge. The movement buttons sit on a recessed #0d0814 plate
  with 2-px padding.
- Buttons: face PANEL_HI, a 2-px bevel (top-left #4a3a6e, bottom-right PANEL_LO), 1-px INK outline. When pressed
  the face shifts down 1 px, the bevel inverts, and the face lightens 10% for 3 frames. Icons are 2× their current
  size, labels 1× DIM below the icon. Turning buttons show only the turn arrow icon (drop the TURN text).
- **ATTACK / OPEN CHEST:** a BLOOD button (#e8242e face, #ff8a6a top bevel, #6a0c14 shadow). The label is display
  bone 2×, "FIRE" (guns), "STRIKE" (sabre) or "OPEN", with a small LED price below it. It pulses (face lightens
  0→12% at 1.5 Hz) when a target is in reach. Disabled: PANEL, with the label at 40%.
- MEDKIT / MAGIC / ARMS: each has a 12×12 code-drawn icon (medkit cross on a tin, an open grimoire, the drawn
  weapon) and a count badge in the top-right corner in outline style.

## 10. Title, attract mode and chapter cards (`src/ui/app.js` `drawTitle`, `drawIntro`; `src/gfx/textures.js`)

**Title (attract loop, 4 pages × 6 s; a tap at any time starts the game)**
- Page A, the key art, fills the whole 240×H. A dedicated sky ramp from §3.2 (not the stretched panorama). A big
  moon at (170,120) r 34 with a 2-ring halo. Three parallax layers of tree silhouettes (#0c0a1c, #161232,
  #221c4a) drift at 0.05/0.1/0.2 px per frame. A fog band of 2 dithered rows of #4a3a78 at 30% scrolls across.
  In the foreground a hunter silhouette (code-drawn: long coat, hat, rifle, lantern glowing #ffb547 with a soft
  emissive light cone) stands on a rise at y≈H-150.
- Logo: "ONE-ARMED" in display gold 3× at y 28, "HUNTER" in display blood 4× at y 54, with 3-5 drip pixels of
  #e8242e growing below the letters, 1 px every 20 frames, reset every 6 s. A glint (a 3-px diagonal white bar)
  sweeps across the logo every 4 s.
- "TAP TO BEGIN" in display bone 2×, 32 frames on and 16 off, at y = H-84. Credit in LED style at H-56. The demo
  line and control hint stay 1× DIM at the bottom.
- Page B, How to play: three panels, each a 2× symbol plus one line ("WALKING IS FREE", "EVERY FIGHT IS A SPIN",
  "EVERY CHEST IS A SPIN").
- Page C, Bestiary: one enemy at 2× (the sprite on an INK oval with a rim glow), its name in display gold 2×, its
  role badge, and "WEAK: ×2 icons / RESISTS: ½ icons". Rotates through the enemies.
- Page D, the paytable highlight: 5 symbols with their dungeon meaning.
- Page changes use a **blinds wipe**: 8 horizontal strips close and open over 10 frames each.

**Chapter card**
- A full screen in the realm palette: a background gradient ramp of the realm's fog colour to INK, dithered. The
  realm's **guardian as a black silhouette at 2×** with emissive role eyes, centred at y≈H/2-30, breathing (scale
  1.00-1.02).
- "CHAPTER I" 1× DIM letter-spaced at y 40. The realm name in display 3× with realm presets (forest: bone, manor:
  gold, crypt: blood) at y 54. The flavour line 1× TEXT below it.
- Objectives as three icon rows at the bottom, not a paragraph: brass key icon "IN A CHEST", bone key icon "IN A
  CHEST", guardian skull "GUARDS THE WAY OUT".
- It enters with the blinds wipe and leaves with an iris-out to the view (a circle closing in on INK over 14
  frames, then opening on the dungeon).

**Death / victory:** "YOU DIED" in display blood 4× drops in with a 4-px shake. The background is the frozen view
desaturated (average with grey at 70%) under a #2a0006 veil. Stats appear row by row (6 frames apart) with a tick.
Victory: "THE SEAL HOLDS" in display gold 3× with the coin fountain.

## 11. CRT presenter (`src/gfx/crt.js`)

- Chromatic offset `ab` 0.6 → **0.35** (small text is fringing badly). Bloom threshold `smoothstep(.5,.95)` →
  `(.62,.95)` and `uBloomAmt` 0.75 → 0.6, so that only emissive things glow. Scanlines 0.3 → 0.24. Add a
  saturation lift: `col = mix(vec3(dot(col,vec3(.299,.587,.114))), col, 1.12)`.
- Add a `uFlash` uniform (white add, 0-1) for the 1-3 frame screen flashes, instead of drawing white rectangles.

## 12. Prioritised work list

Each item: files → what → **check** (screenshot at 390×760 unless stated otherwise).

1. **Layout rebalance** → `src/ui/app.js` (`layout`, `Lay`, `drawSlot`, `drawControls`) → VH formula,
   LED row with bet, pillars, shorter controls. **Check:** at 390×760 the view is ≥ 210 virtual px (≥ 340 CSS px)
   tall; the controls are ≤ 128 virtual px; no 1× text overlaps another element.
2. **Realm palettes and lighting** → `src/world/data.js` (fog, fogDist), `src/ui/app.js` (ambient, lantern),
   `src/gfx/raycast.js` (lantern radius), `src/gfx/textures.js` (ramps, sky without orange bands or face blob,
   trunk walls). **Check:** mean luminance of the view band is ≥ 22% in all three realms (sample in Playwright);
   the forest sky shows no orange pixels; a wall at 1 tile shows clear trunk shapes, not noise.
3. **Enemy readability** → `src/gfx/sprites.js` (value, role eyes, light edges, rim mask), `src/gfx/raycast.js`
   (rim pass), `src/ui/app.js` (fogK, bright, role badges, HP bar ticks). **Check:** in the 04/11/12 screenshots
   every enemy has coloured emissive eyes and a visible light edge; the greyscale silhouettes are distinct; badges
   show over every awake enemy in sight.
4. **Typography styles** → `src/ui/text.js` (outline, display presets). **Check:** the logo has a 2-tone fill
   with outline and shadow; text over the view has no colour fringing on a stripe background.
5. **Target plate, ticker, minimap frame** → `src/ui/app.js` (`drawView`, `drawMinimap`, `drawStatus`).
   **Check:** a boss name ("THE WIDOW IN THE PAPER" with badge) fits left of x=186 and does not touch the minimap;
   messages never cover the weapon.
6. **Hit, kill and hurt juice + damage numbers** → new `src/ui/fx.js` (particles, floats, hitstop), `src/ui/app.js`
   (`playEvent`). **Check:** a frame captured 16 ms after a hit shows a white enemy silhouette; one 200 ms after a
   kill shows ≥ 12 particles; a weak hit shows gold "×2" in display type.
7. **Row-strike tracers** → `src/ui/app.js` (`showSpin`, `drawSlot`, `drawView`). **Check:** a frame captured
   80 ms after the reels stop on a striking row shows a gold tracer between the cabinet and the target.
8. **Cabinet frame, drum shading, attack pins, win label in the LED row** → `src/ui/app.js` (`drawSlot`). **Check:**
   the frame is 3 px brass with a highlight; the bottom reel row is never covered by text.
9. **First-person weapons twice the size with a recoil sequence** → `src/gfx/icons.js`, `src/ui/app.js`. **Check:**
   the revolver spans ≥ 80 virtual px wide; the muzzle-flash frame shows emissive core and petals.
10. **Controls restyle and the ATTACK button** → `src/ui/app.js` (`button`, `drawControls`). **Check:** ATTACK is
    red with a bevel and the "FIRE / 100" label; icons are 2× size; buttons ≥ 44 virtual px tall.
11. **Respin tabs and the gamble coin** → `src/ui/app.js` (calls only the existing `playRespin`/`playGamble`
    in `src/slot/session.js`). **Check:** after a spin, 5 LED price tabs sit under the reels; the gamble screen
    shows the coin and SIGN/SKULL buttons.
12. **Win tiers and the coin fountain** → `src/ui/fx.js`, `src/ui/app.js`. **Check:** forcing a 20× win in
    Playwright shows "BIG WIN" at 4× and coin particles.
13. **Title attract loop and chapter card** → `src/ui/app.js` (`drawTitle`, `drawIntro`), `src/gfx/textures.js`
    (title sky), `src/gfx/sprites.js` (hunter silhouette). **Check:** the title has no flat black area larger than
    40×40 px; screenshots at t = 1 s and 7 s show different pages; the chapter card shows the guardian silhouette
    with glowing eyes.
14. **CRT tuning and `uFlash`** → `src/gfx/crt.js`. **Check:** 1× DIM text over the view is legible at 100%
    zoom; only emissive elements bloom.

## 13. Performance budget

- Everything above is 2D canvas work at 240×H, or precomputed at build time (rim masks, display-type canvases,
  coin frames). There are no new per-pixel passes in the raycaster beyond one mask lookup per sprite texel.
- Particles: at most 64 live at once, in one pooled array, drawn as `fillRect`. Floats: at most 12.
- Shake, flash and tint go through CRT uniforms. The WebGL1 shader stays a single pass plus the existing bloom.
- The 2D fallback must still show every effect except bloom and curvature.
