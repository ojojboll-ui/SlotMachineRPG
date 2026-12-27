# One-Armed Hunter: graphics spec

Graphics designer / technical artist. Target: the richest 1993-1997 pixel craft (hand-made-looking sprites with
strong silhouettes, several frames, rim light, ramped dither; walls with variety and set dressing; moody but always
readable light) inside the current rules: one HTML file, everything procedural, WebGL 1 phones, 240-px-wide view.

## 0. What the screen shows today (screenshots, 390×760, build of this commit)

Screenshots are in `/tmp/claude-0/s/918677141010/scratchpad/gfx/` (`r*_d*.png` realm views, `e*_*.png` enemies at 2 tiles).

| Problem | Seen in | Cause |
|---|---|---|
| Enemies look like blurry flat cut-outs: 64-px art is magnified 1.2× at 2 tiles and 2.4× at 1 tile, and a Bayer checker covers every gradient | e0_0 priest, e2_2 ghoul | `sculpt()` posterises RGB to 12 levels with full dither; Canvas gradients, no form shading |
| The shade can hardly be seen: a dark shape on a dark wall, only two red dots | e1_0 | no rim light, alpha 0.75, sprite light floor too low |
| No animation: idle bob, a white tint on hurt, sink-and-fade on death | all | one image for each enemy |
| The forest walls are a dark mush of purple trunks; the sky shows one orange blob | r0_d1 | `trees()` has a 4-step ramp near black; `skyPanorama()` cloud threshold makes one shape |
| Decor takes over the view (the grandfather clock's lit face at 1 tile is larger than the servant behind it) | e1_2 | decor h 0.95 and emissive face, placed on floor tiles next to the enemies |
| The weapon is small, floats with no arm, gets no light from the scene | all | 128×96 art drawn at 1:1, `drawImage` without scene light |
| Flat floors: one floor texture for a whole realm, nothing on the floor but sprites | r2_d2 | `tex.floor` is a single image |

Frame cost: `view.render` at 240×190 measured **2.6–2.9 ms/frame** in Node on a desktop CPU (`bench.mjs` in the
scratchpad; 200 frames, all enemies as sprites). Assume a mid phone is 4–5× slower: **~12–14 ms. We are already near
the budget**, so §9 performance work ships with or before the new effects.

Budgets for everything below: `view.render` + particles ≤ 4.0 ms desktop / ~16 ms mid phone; start-up art
generation ≤ 600 ms on desktop (measure with `performance.now()` around `buildSprites/realmTextures`); bundle growth
≤ +70 kB (index.html is 201 kB now); sprite memory ≤ 8 MB.

## 1. P0 — The sprite pipeline: material ramps, form shading, selective outline, rim light (`src/gfx/paint.js`, new `src/gfx/rig.js`)

Replace "paint RGB with gradients then posterise" with "paint **material IDs and form**, then shade with ramps".
This one change makes every sprite look hand-made instead of filtered.

1. **ID paint.** Parts are drawn with Canvas 2D into an offscreen canvas with a flat colour per part: `R = material
   index (0..31)`, `G = 128` (base tone; parts may paint G 60..200 for painted-in creases, cheeks, folds), `B = part
   depth 0..255` (higher = nearer the viewer). No gradients, no anti-aliasing (round coordinates; set
   `imageSmoothingEnabled=false`; any alpha < 128 is cut).
2. **Height field.** Per part mask, compute a chamfer distance transform to the part edge (2 passes, 3-4 weights),
   `h = sqrt(min(d, 6) / 6)` (pillow shape) + `B/255 * 2`. Normals from central differences of `h`.
3. **Light.** Key light from top-left-front `L = normalize(-0.5, -0.7, 0.5)`: `v = 0.25 + 0.75*max(0, N·L)`,
   `v += (G-128)/255`. Ambient occlusion: where a nearer part's edge lies within 2 px above or beside, `v -= 0.18`
   (this gives the arm-on-torso and chin-on-neck shadows that 90s artists hand-painted).
4. **Ramp quantise with limited dither.** Each material has a 4–6 step ramp (hex below). `idx = v*(n-1)`; dither
   **only** when `frac(idx)` is in 0.35..0.65 (a 1–2 px band), using a 2×2 checker, not 4×4 Bayer. Flat areas stay
   flat; this is the single biggest "hand-pixelled" cue. Ramps hue-shift: shadows go cooler/more purple, highlights
   warmer/yellower (already built into the ramps below).
5. **Specular.** Materials with `spec` (metal, wet skin, bone, eyes): pixels with `N·H > 0.93` get the ramp's top
   colour plus one 1-px pure highlight (`#fff6d8`) at the local maximum only.
6. **Selective outline (sel-out).** Outside pixels next to the sprite get an outline: the **darkest ramp step of the
   neighbouring material** on top/left edges, `#07040b` on bottom/right and against the floor. Interior part
   boundaries where depth jumps > 24 get a 1-px line in the darker of the two materials' step 1. No outline inside
   emissive areas.
7. **Rim light, baked as a marker.** Pixels on the silhouette's right and top edges (1 px; 2 px on large parts),
   facing away from the key light, are written with **alpha 253** and their ramp's step n-2. The renderer (§4)
   lights alpha-253 pixels with `max(lit, rimColour × rimK)` where `rimColour` is per realm. Result: every enemy has
   a coloured rim at any distance, and is never lost against the wall.
8. **Emissive** stays alpha 254 (eyes, flames, runes). New: **alpha 252 = flickering emissive**, its brightness ×
   the global flicker value `0.8 + 0.2·noise(t)` in the renderer (torches, candle flames, the priest's staff).

`sculpt()` stays for small props; add `bake(w, h, parts, mats, opt)` returning `{w,h,data}` in the same format.
Est. +250 lines in `paint.js`/`rig.js`, ~6 kB minified. **Accept:** a screenshot of the ghoul at 2 tiles shows
flat colour areas with dither only at tone edges, a light rim along its right side, a dark outline at the bottom, and
no 4×4 checker over the whole body.

### Material ramps (dark → light; hex)

| Material | Ramp | spec |
|---|---|---|
| ghoul skin | `#141a16 #26332a #3e5240 #5e7a58 #8aa278 #bccb98` | – |
| bone / teeth / claws | `#2a2018 #5a4c38 #9a8a68 #cfc29c #f2ead0` | ✓ |
| hound fur | `#0c0a12 #1c1626 #2e2440 #463860 #66548a` | – |
| robe (cult purple) | `#0e0814 #1e1030 #34204e #4e3272 #6e4a96` | – |
| crimson trim / gore | `#2a0408 #5a0a14 #8e1a22 #c43a32 #ee7a5a` | ✓ (wet) |
| shade void | `#020104 #0a0614 #160e26` + rim/emissive `#4a2e8a #8a62e0 #d2b8ff` | – |
| servant cloth | `#08070c #15131c #24202e #3a3448` | – |
| porcelain mask | `#3a3438 #6e6460 #a89c92 #ddd2c4 #fbf3e6` | ✓ |
| drowned skin | `#081618 #12282a #1e4440 #326858 #54907a #8ac0a0` | ✓ (wet) |
| mass flesh | `#1e0612 #3e0c26 #66183e #92305a #c25c7c #ec98a8` | ✓ |
| gold / brass | `#2e1c06 #6a4410 #a87420 #e0b040 #fff0a0` | ✓ |
| iron / gun metal | `#0e1016 #22262e #3e4450 #66707e #a4aebc` | ✓ |
| wood (stocks, chests) | `#1a0c06 #36190c #5a2e14 #84481e #b06e32` | – |
| ichor (drowned, mass) | `#06140e #0e3a24 #1e6a3a #46a050 #9ae070` | ✓ |

Realm rim colours (renderer): wood `#ffa060` (moonlight, matches the sky moon), manor `#c89cff` (cold window light),
crypt `#ff7a3a` (brazier). `rimK` = 0.55, raised to 1.0 for the chosen target (a free "aim" highlight).

## 2. P0 — Enemy sprites: sizes, rigs, frames (`src/gfx/sprites.js` → rigs in `src/gfx/rig.js`)

**Sizes.** Regular enemies **96×96** (hounds 112×72, the mass 112×80), bosses **144×144**. At the common fighting
distance of 2 tiles a 0.9-high sprite is ~82 px tall on screen, so 96 px source is ~1:1; at 1 tile it is 1.7×, not
2.4×. Pickups 32×32, keys 24×24, chests 56×48, decor 48×64.

**Rig.** Each enemy is a list of parts `{ id, mat, z, draw(ctx, pose) }` where `draw` paints polygons/ellipses about a
pivot, and a pose is a small object of angles/offsets: `{ lean, headY, jaw, armL, armR, legL, legR, squash }`. Frames
are poses; all frames bake through §1, so lighting and outline are consistent between frames.

**Frames (each enemy).** 13 images: `idle0 idle1` (breath: squash 0/0.03, head ±1 px; flip at 520 ms with a per-enemy
phase), `walk0..3` (shown while the enemy's tile tween runs; 90 ms each), `atk0` (wind-up: lean back, arms up),
`atk1` (strike: lean in, arms forward, smear pixels; ranged enemies: a 254-alpha muzzle flash at the barrel),
`hurt` (head snaps back, recoil 3 px, eyes shut; shown for 120 ms, preceded by 1 frame of all-`#fff6e8` silhouette),
`die0..3` (buckle, fall, collapse, remains). `die3` stays as a **corpse billboard** on its tile for the rest of the
realm (h ×0.35, no hit box): the rooms fill with evidence of the fight. Bosses add `atk2` and `summon` (arms raised,
emissive runes). 13 × 96² × 4 B × 8 kinds + bosses ≈ 4.5 MB, fine. The `tint` closures in `app.js` remain only for the
heal (green) flash.

**Silhouettes and readable roles** (one look per role; must read as a black shape alone):

| Enemy | Silhouette rule | Palette | Notes |
|---|---|---|---|
| ghoul (melee) | wide hunched triangle, arms to the floor, head below shoulders | ghoul skin, bone | 5 visible rib creases (G channel); jaw opens in atk1 |
| hound (fast) | long low bar with a spine saw-line; reads as horizontal | hound fur, crimson mouth | walk cycle 4 frames with legs scissoring; eyes 254 |
| cultist (ranged) | tall narrow robe, pointed hood, **gun arm sticking out** | robe, crimson trim, iron | atk1 = flash + gun up 4 px; hood interior pure `#020104` with 254 eyes |
| shade (phase) | tattered tall flame shape, claws out | shade void + **emissive edge** | outline is 254 `#8a62e0`, interior alpha-dither 0.8, edge pixels wobble ±1 px per idle frame |
| servant (shot-weak brute) | square shoulders, narrow legs, white mask, tray | servant cloth, porcelain, iron tray | mask is the brightest thing on it, so it reads in the dark manor |
| drowned (heavy) | pear-shaped, arms hanging, weed strands | drowned skin, ichor | drips: 2-px 254 teal highlights on the wet skin; drips in walk frames |
| mass (tank) | very wide low dome, many eyes | mass flesh, bone teeth | 7 eyes blink out of step across idle frames |
| priest (healer) | mitre spike + staff taller than the body | crimson robe, gold stole, 252 staff gem | heal frame: staff raised, green 254 ring |
| bosses | each fills 1.3 tiles; one unmistakable feature (antlers / veil and long arms / maw) | as now, through ramps | 2 extra frames; idle sway 3 frames |

**Readability rule:** every enemy keeps a light floor in the renderer (`sp.minLight = 0.55` ambient-equivalent) and
a rim; the chosen target's rim is at full `rimK`. Size: ≤ +600 lines total across rigs (≈14 kB). **Accept:**
(a) In e1_0 (shade at 2 tiles, manor) the shade's full outline is visible as a violet edge; (b) a 4-up strip of
frames idle/atk1/hurt/die3 for each enemy, rendered with `toCanvas` into a debug sheet, shows 4 clearly different
poses with the same palette; (c) after a kill the corpse stays on the floor in the next screenshot.

## 3. P1 — Walls, floors, ceilings: variety and set dressing (`src/gfx/textures.js`, `src/gfx/raycast.js`)

Keep 64×64 textures. Each realm gets **6–9 wall images** (base ×2 tones, 2 props, 1 damaged, 1 animated light, door
jambs), **3 floor and 2 ceiling images**, plus decals. Reduce `ramp()` dither to 0.6 and give every ramp ≥ 5 steps
with the lightest step ≥ 45 % luminance, so lit walls are readable (forest today tops out at `#3c3044`).

- **Variant choice per face, not per tile:** `wallVariant(mx, my, side, n)`, weights: base 55 %, base-2 20 %, props
  share the rest; props never on two neighbouring faces. A wall face beside a door tile uses `tex.jamb` (stone or
  timber frame, 8-px posts) so doors look set in the wall.
- **Animated wall lights:** `tex.walls` entries may be `{ frames: [img×4] }`; the renderer picks `frames[(t/120|0)&3]`.
  Flame pixels are alpha 252. Each animated face is also added as a light source in `buildLightMap` (r 4, colour of
  the flame).
- **Floors per room:** `tex.floors[]`; choose by `L.roomOf` (cosmetic hash): manor rooms get a rug (a 4-tile-wide
  pattern clipped to the room rectangle), crypt rooms flagstones or bone-strewn soil, wood rooms path/grass/leaf litter.
  Decals on the floor (blood stains, drain grates, puddles, roots) come from a per-tile decal id baked into a
  `Uint8Array` at `setupRealm`, sampled in the floor loop (one extra lookup per row × column).
- **The Black Wood** — trunks with a moon-rim (`#ffa060` 1-px edge on the right side of each trunk), 3 depth layers
  (near trunks `#2c2232..#8a7aa0`, mid `#1a1626..#463c5a`, far silhouettes `#0c0a14`), hanging moss, bracket fungus
  glowing teal (254 `#5ae0c8`), a rotten fence variant, a standing-stone variant with carved spiral (254 red), a
  hanging-lantern variant (252). Floor: dirt path ramp `#1a1410 #2e241a #4a3a28 #6a5638`, leaf litter flecks
  `#6a3a1a #8a5a24`, grass tufts. Sky (`skyPanorama`): three cloud layers stretched 4:1 horizontally with lit
  undersides `#a0482a`, 140 stars of 3 brightnesses with 6 twinkling, moon with craters and a soft dithered halo.
  Ground mist: floor rows within 1.2 tiles of the horizon mix 25 % toward `#3a3456` with a slow-scrolling noise.
- **Ashcombe Manor** — damask (keep) in two colourways (`#3a1c40` plum, `#1c2a3a` blue-green), wainscot with brass
  rail; props: portrait with 254 eyes (keep), tall window with **rain streaks** (4 frames) and lightning flash every
  ~9 s (raise rim+ambient for 80 ms), bookshelf (spines in 6 hues), fireplace (animated, light source r 5 `#ffa040`),
  torn paper showing brick, bloody handprint decal, sconce (252). Floor: herringbone parquet `#2a160c..#7a4a26` and
  rugs (crimson `#4a0e18 #7a1a26 #a83a30` border with gold `#c8902a` pattern). Ceiling: coffered plaster with
  ribs; chandelier decor sprite (ceiling-anchored, `lift` = 1 − h).
- **The Crypt Beneath** — bricks (keep the lit-edge bevel) in 2 stones; props: ossuary niche of skulls, sarcophagus
  lid in relief, chained iron grate with an ichor drip (4 frames), carved Elder-Sign relief, wall torch (252, light
  source). Floor: flagstones + puddles (texels lerp 50 % to the fog colour + 1-px 254 glint that moves with camera
  angle), drain grates, scattered bones. Ceiling: vault ribs every 32 px.
- **Set-dressing billboards** (cosmetic, not blocking, placed with an **art RNG seeded from the level seed**, never
  the game RNG, so `tools/bot.mjs` and `npm test` results do not change): grass/fern tufts, roots and mushrooms (wood),
  dropped books, broken vase, candle stubs (manor), skull piles, chains hanging from the ceiling, cobweb corners
  (crypt). 0.15–0.35 high, 4–10 per room, drawn with `fogK` 1 and never on tiles that hold an enemy, chest or pickup.
  Tall decor (clock, lamp) only against walls and never inside the 3×3 ring around an enemy spawn; clock h 0.95 → 0.8
  and no emissive face.

Est. textures.js +350 lines (~10 kB), raycast.js +40. **Accept:** in each realm's 4 start-direction screenshots
at least 3 different wall images are visible, at least one lit animated wall light, and floor detail other than the
base pattern; brightest wall pixels near the lantern reach ≥ 45 % luminance.

## 4. P1 — Lighting and fog (`src/gfx/raycast.js`, `src/ui/app.js` setupRealm/drawView)

- **Distance curve:** replace the lantern `(1 − d/5.6)²` with a smooth plateau: `k = 1` for d < 1.2, then
  `smoothstep(6.5, 1.2, d)`; final light = `max(floor, amb + lantern·k + lm)`, `floor` per realm = 0.16. Quantise
  light to **8** steps (now 6) with the 4×4 Bayer: the visible banding rings on the floor are a deliberate 90s look,
  8 steps keep them from looking like a bug.
- **Sprite light:** `light(sp)` sampled at the sprite's feet and 0.6 high (average), `+ sp.bright`, clamped to
  `sp.minLight`; rim pixels (alpha 253) use the realm rim colour (§1).
- **Flicker:** the light map is split into `lmStatic` and `lmFlicker` (torches, candles, fireplaces); total =
  `static + flicker × f(t)`, `f = 0.85 + 0.1 sin(7.1t) + 0.05 sin(13.3t + 1)`. One scalar per frame, no rebuild.
- **Dynamic lights** (new `s.dyn = [{x,y,r,c:[r,g,b]}]`, max 6): splatted each frame into a small scratch copy of
  the light map, only the cells within `r` (≈ 4 × (2r·lmS)² ops; no occlusion test), and cleared after. Sources:
  muzzle flash (`#fff0c0`, r 4, 70 ms, ×2.2), sabre spark (`#ffd080`, r 1.5), Black Flame (`#a050ff`, r 5 per
  burning enemy, 600 ms), Leech (`#ff2040`), Banish (`#a0ff90`, r 6), the priest's heal (`#60ff80`), boss summon.
  This replaces the global `s.flash` multiplier, which brightens the whole map evenly.
- **Fog:** keep `fogAt`, but tie the fog colour to a 3-colour vertical gradient (sky-side lighter at the horizon,
  darker at top and bottom) so the far end of a hall is a soft shape, not a flat purple slab. Wood: `#3a2c56` →
  `#1a1430`; manor `#2a1430` → `#120814`; crypt `#1a0c0c` → `#08040a`. Distant sprites get fog × 0.55 (now) and
  their emissive eyes stay visible to 10 tiles (Doom RPG's eyes in the dark).
- **Blob shadows:** before sprites, darken the floor under each billboard with a dithered ellipse (radius 0.3 tile,
  ×0.55) — grounds every enemy and pickup. Cost: one small loop per sprite.
- **Mood per realm:** ambient (now wood 0.36/0.34/0.52, manor 0.27/0.19/0.28, crypt 0.19/0.14/0.18) is fine; raise
  crypt to 0.22/0.16/0.20 and add more torches (one per room minimum) rather than raising ambient further. Rule:
  "darkness lives in the corners and in the distance, never on the thing you must choose to shoot."

**Accept:** firing the revolver in a crypt room shows the walls and floor around the camera brighten warm for one
screenshot frame and back the next; a torch-lit wall shows ≥ 2 different brightness levels between two screenshots
200 ms apart; enemy at 5 tiles still shows its rim and eyes.

## 5. P1 — Particles and effects in the view (new `src/gfx/fx3d.js`, called from `raycast.js`)

Pool of 384 world-space particles `{x,y,z,vx,vy,vz,life,kind,col}` updated in `app.js` tick, drawn by `view.render`
after sprites as 1–3 px squares (size `ceil(2.4/ty)`, max 4) against a **per-pixel depth buffer** (`Float32Array
VW×VH`, written by walls/floor-as-∞/sprites; +180 kB, cheap). Kinds:

| Kind | Look | Behaviour |
|---|---|---|
| blood | `#8e1a22`, `#c43a32`, a few `#5a0a14` | 12–20 per hit, from the hit point at 0.5 h, gravity 9, stick to the floor and write a **floor stain decal** (stays for the realm) |
| ichor | ichor ramp (drowned, mass), violet `#6e4a96` for shades | same, stains green/violet |
| bone chips | bone ramp | 4–6 on blade hits on ghouls/bosses, bounce once |
| sparks | 252 `#ffd080` → `#ff7020` | 6–10 on a resisted hit or on a wall miss; bounce, life 250 ms |
| muzzle smoke | dithered grey `#6a6470` with alpha-dither 0.5 → 0 | 3 puffs in front of the camera, rise 0.4/s, 700 ms |
| black flame | 254 core `#e0b0ff`, body `#8a40e0`, smoke `#1a0a24` | 30 per enemy hit, rise and shrink; 600 ms |
| leech | 254 `#ff3050` beads | stream from each enemy to the camera along a curve, 500 ms |
| banish | 254 `#a0ff90` | an expanding ring of 48 particles at floor level + Elder-Sign flash on the screen centre |
| ambient | wood fireflies `#c8ff60` (12, wandering), manor dust motes `#8a7a6a` in light only, crypt drips `#6a8aa0` falling from the ceiling | always on, low count |

Plus **screen-space** (in `app.js`, over the view): hit-stop 50 ms on a kill (freeze tweens, not input), damage
number pop with 2-px outline and scale-in 1.5→1, a red directional damage arc on the edge the hit came from,
kill burst of 6 radial 254 streaks. **Accept:** a screenshot 80 ms after a revolver hit on a ghoul shows red
particles near the enemy and a stain on the floor in a later screenshot; frame cost with 384 particles live ≤ +0.4 ms
desktop.

## 6. P1 — First-person weapons (`src/gfx/icons.js` fp*, `src/ui/app.js` weapon draw)

- **Size and framing:** 176×128 source, drawn 1:1 at the bottom, gun barrels pointing to the view centre (the
  crosshair point at x 120), the hunter's **forearm and gloved hand** coming from the bottom-right edge (sleeve
  `#1a1220 #2e2236 #46344e`, leather glove `#2a160c #4a2a14 #6e4222`). Two-handed long arms: left hand on the fore-end
  from the bottom-left. Baked with §1 (iron, wood, gold materials, rim colour set from the realm at draw time by
  palette swap of the alpha-253 pixels).
- **Lit by the scene:** multiply the weapon by the light at the camera (`light(cam.x, cam.y, 0.3)`) with a floor of
  0.55, so it darkens in black rooms and flares orange on muzzle flash. Apply through a cached tinted canvas (re-tint
  only when the light changes by > 4 %).
- **Frames:** revolver `idle, fire (flash + kick up 10 px), recover, cock (hammer back)`; coach gun `idle, fire (both
  barrels, big flash 64×48), break-open, close`; rifle `idle, fire, bolt back, bolt forward`; sabre `idle (blade up
  right), wind-up, slash (a 3-px-wide smear arc 254 `#f0f4ff` → `#8a90b0` across the view), follow-through`. 70–90
  ms per frame. Muzzle flash: 3 random-rotated variants so repeated shots differ. Spent casing particle on rifle bolt.
- **Sway:** lag the weapon 6 px against turns and 3 px vertical bob while walking (exists), plus a 1-px idle breath.

Est. +220 lines (~7 kB). **Accept:** with the revolver held, the gun and hand fill ≥ 22 % of the view width and
touch the bottom edge; in a dark crypt corner the gun is visibly darker than in a torch-lit room screenshot.

## 7. P1 — Reel symbols (`src/gfx/icons.js` buildSymbols; art only, `src/slot/` untouched)

The reels sit below the view at 34×30 cells; the symbols are what the player stares at most. Re-bake all ten at
**32×28** through §1 with a shared key light, 1-px sel-out, gold `#e0b040` accents, and one strong silhouette each:
sabre (diagonal blade, gold guard), revolver (side view, cylinder with 3 chambers lit), lantern (glass 254), laudanum
(brown bottle, cream label), tome (closed book, gold eye 254), Elder Sign (green disc, 5-point star 254, the **wild**:
gets a 1-px gold frame), eye (red 254 iris, the **scatter**), silver bullet (white-silver ramp, gold casing), blood
moon (254 red disc with craters, dark halo), skull (bone ramp, dark sockets; the low symbol reads by being the
simplest). Each symbol gets 4 extra **win frames**: a diagonal glint sweep (3 px wide, `#fff6d8`, 254) across the
art, and the wild/scatter pulse their emissive parts. Low symbols stay matte (no 254) so high-value symbols glow by
contrast. Reel cell background: a vertical ramp `#120c1a → #1e1628 → #120c1a` with a 1-px inner bevel.
**Accept:** in a reel screenshot, each of the ten symbols can be named from its silhouette alone (fill the symbol
black in a debug render: all ten still distinct); wins show a moving glint.

## 8. P2 — CRT and post (`src/gfx/crt.js`)

Current: curve 0.03, scan 0.3, mask 0.14, bloom 0.75 with threshold smoothstep(0.5, 0.95), gain ×1.18.
- **Tone curve uniform** `uLift = vec3(0.035,0.028,0.05)` and a mild S-curve: `col = lift + (1-lift)·smoothstep(0,1,col)`
  blended 40 %: deep shadows become purple-black instead of pure black, mids gain contrast — kills the "muddy" look.
- **Saturation** +12 % (`mix(luma, col, 1.12)`).
- **Bloom:** threshold smoothstep(0.62, 0.95) so only emissive (254/252) pixels and highlights bloom; amount 0.6, plus
  a per-frame `uBloomBoost` (muzzle flash, spells → 1.2 for 100 ms).
- **Scanlines** 0.22 on phones (`k.y < 3`), 0.3 on desktop; mask 0.10 on phones (the 3-px grille moirés at dpr 3).
- **Hit chroma:** `uAberr` uniform: 0.6 now; 2.5 for 80 ms on taking damage.
- A settings toggle "CRT: on / soft / off" in the rules overlay (presenter already has `P.crt`).
**Accept:** in the dark crypt screenshot the darkest pixels read RGB ≈ (9, 7, 13), not (0, 0, 0); emissive eyes bloom,
plain walls do not.

## 9. P0 (enabling) — Performance (`src/gfx/raycast.js`, `src/ui/app.js`)

Do these before §3–5 land, keep a `?perf` URL flag that draws ms for `view.render` in the corner.
1. **Render only when needed:** the game is turn-based. When nothing animates (no tween, no particles, no animated
   texture on screen) render the view at 20 fps and reuse the buffer; full 60 fps during tweens/effects. Halves battery.
2. **Floor/ceiling:** the lantern term depends only on the row distance — compute once per row; sample the light map
   by stepping its index like the texture coordinate (no `Math.floor/min/max` per pixel); drop the closure `light()`
   in the inner loop.
3. **Shade LUT:** precompute `fogQ` bands per row (they depend on row distance only) and use integer light levels
   (0..8 × 3 channels); `px()` becomes 3 multiplies and a table lookup.
4. **Sprites:** clip to the sprite's bounding rect first, precompute `v` per row and `u` per column into small
   Int16 tables (no per-pixel `Math.floor` division).
5. Fallback quality: if the median `view.render` over 60 frames exceeds 9 ms, disable particles' depth test, ground
   mist, and blob shadows (a `quality` flag passed in `s`).
**Accept:** `node bench.mjs`-style benchmark (createView 240×190 on `newRun(12345)`, 200 frames) ≤ 2.0 ms/frame before
new features, ≤ 4.0 ms with all of §3–5 enabled.

## 10. Order of work and checks

| # | Item | Files | Size | Screenshot check |
|---|---|---|---|---|
| 1 | Perf pass + `?perf` | raycast.js, app.js | ~80 lines | ms overlay; bench ≤ 2.0 ms |
| 2 | Sprite bake pipeline (ramps, sel-out, rim 253, flicker 252) | paint.js, new rig.js | ~250 lines | §1 accept |
| 3 | Enemy rigs + 13 frames + corpses | rig.js, sprites.js, app.js (frame pick) | ~600 lines | §2 accept |
| 4 | Lighting curve, flicker, dynamic lights, blob shadows, rim colour | raycast.js, app.js | ~120 lines | §4 accept |
| 5 | Realm textures, per-face variants, animated lights, floors, set dressing | textures.js, raycast.js, app.js | ~400 lines | §3 accept |
| 6 | Particles + screen juice | new fx3d.js, raycast.js, app.js | ~220 lines | §5 accept |
| 7 | FP weapons | icons.js, app.js | ~220 lines | §6 accept |
| 8 | Reel symbols + win glint | icons.js, app.js (draw frame) | ~150 lines | §7 accept |
| 9 | CRT tone curve, bloom, settings | crt.js, ui | ~40 lines | §8 accept |

Global checks for every step: `npm test` passes unchanged (no gameplay RNG used by art; set dressing uses an art RNG
from the level seed), `npm run build` stays one file, start-up art ≤ 600 ms, and a fresh screenshot set (3 realms ×
4 directions + 3 enemies at 2 tiles, the script in the scratchpad `shot.js`/`shot2.js`) is reviewed for: no
pure-black blobs larger than 20 % of the view, every enemy visible with outline and rim, and the target readable at a
glance.
