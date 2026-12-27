# One-Armed Hunter: audio spec

Audio designer. Target: a 1993-97 arcade board (YM2151/YM2612 FM + one 8-bit PCM channel) mixed loud, dry and
legible on a phone speaker, with a Lovecraftian mood. Everything stays synthesized in `src/audio/` at 22050 Hz.

## 1. What we have today (measured in Node, `SFX[k]()` before `normalize`)

- 42 SFX, 6 instruments × 6 octaves, 6 drums; whole build ≈ 0.5 s in Node (390 ms SFX + 106 ms instruments).
- **Every SFX is normalized to 0.85 peak** (`engine.js A.build`). Loudness then follows crest factor, not intent:
  `growl` (crest 5.0 dB) and `enemyAtk` (5.8) are the loudest things in the game, louder than `rifle` (8.0) and
  `gun` (8.8); `slash` (14.1) is quiet. A wake growl is the loudest sound in the game when it should be a cue.
- One `growl`/`enemyAtk`/`hurt`/`die` for all 12 enemies; every spell is `curse` (+`fire` for flame).
- **Coach gun has no sound**: `weaponFire` plays `rifle` at rate 1.25 (app.js:390).
- Realm music is a mood alias: forest=`calm`, manor=`map`, crypt=`title`. Music changes cut on the
  next 60 ms tick and restart at step 0. Fight/explore toggles flap whenever an enemy crosses distance 9.
- `A.apply()` runs every frame (app.js:436) and overwrites `musicBus.gain.value`, so `A.duck` can never work.
- Bass is built at midi 24-36 (32-65 Hz) and the kick ends at 44 Hz: a phone speaker drops everything under
  about 180 Hz, so the low end on phones comes only from drive harmonics. No reel-spin loop (one `tick`), no
  near-miss, no respin/gamble cues, one footstep, no ambience, no stingers, no voice limit.

## 2. Sound identity (rules every recipe follows)

1. **Phone-first low end:** no fundamental carries the weight alone. Every low sound gets a 100-250 Hz "body"
   layer and a 2-5 kHz transient (noise hp ≥ 0.4, decay ≥ 80). Bass voices use `fb ≥ 0.4` + `drive ≥ 1.6`.
2. **Crunch is the look:** `crush(b, 8, 2)` for bodies, `crush(b, 6-7, 1)` for transients and hats, `hold 3`
   only for monsters and magic (aliasing as grime). Music tails stay at 8 bit.
3. **Dry, near, short:** cabinets had no reverb. Space comes from a short slap echo (new `echo()`), max 2 taps.
4. **Every gameplay fact has a sound:** weak hit, resisted hit, miss, ward, out of range, enemy healed, summon,
   ammo empty. The player must be able to play the trade-off by ear.
5. **One leitmotif** (original, minor): scale degrees `1 5 b6 5 #4 5 . 1↑` ("The Hunter's Call"). It runs
   through title, realm clear, Blood Moon and victory; bosses play it inverted on brass.

## 3. New DSP helpers (`src/audio/dsp.js`, pure, all on Float32Array)

| Helper | Signature | Use |
|---|---|---|
| `lpf(b, c)` / `hpf(b, c)` | one-pole in place, c 0..1 | darken echoes, phone-safe highpass on beds |
| `am(b, hz, depth, shape='sin'\|'rnd')` | amplitude modulation; `rnd` = sample-and-hold random per period | flicker, chant syllables, bubbles, rattles |
| `echo(b, sec, g, taps=2, lp=0.4)` | delayed lowpassed copies appended | rifle across the wood, stone rooms |
| `reverse(b)` | copy reversed | shade swells, dread, leech |
| `env(b, pts)` | piecewise-linear gain `[[t,g],…]` | swells, gated stabs |
| `loopable(b, xf=0.4)` | crossfade tail onto head, returns seamless loop | spin loop, ambience beds |
| `formant(o)` = `fm({…o, car: o.vowel/o.f, ratio: 1, index: 0.8})` mixed with `fm({f})` | cheap vowel | choir, chant, moans |
| `rms(b)`, `peak(b)`, `levelTo(b, rmsDb, maxPeak=0.95)` | measurement and loudness targets | build and tests |

## 4. Music

### 4.1 Sequencer changes (`makeSong` → `makeSuite`, `engine.js`)

- Events become `[step, voice, midi, gain, layer]`. Layers: `bed` (pad/drone), `pulse` (bass ostinato + arp),
  `perc` (light percussion), `drive` (full kit + driving bass octaves), `lead` (melody/brass), `dread`
  (heartbeat + dissonant tone for low HP). Each layer gets its own `GainNode` → `musicBus`.
- One **suite per realm**: same root, mode, tempo and 8-bar progression for explore and fight, so combat is
  *layers fading in on the same song*, never a restart. `A.threat(n)` ramps layer gains over one bar
  (`linearRampToValueAtTime`, 0.6-1.5 s):

| Threat | When (computed in app.js, replacing line 435) | bed | pulse | perc | drive | lead | dread |
|---|---|---|---|---|---|---|---|
| 0 explore | nothing awake | 1 | 0.7 | 0 | 0 | 0.5 | 0 |
| 1 alert | awake enemy within 9, none within 3 | 0.8 | 1 | 1 | 0 | 0 | 0 |
| 2 combat | awake within 3, or ≥ 3 awake | 0.5 | 1 | 1 | 1 | 1 | 0 |
| 3 desperate | combat and HP < 30 % | 0.3 | 1 | 1 | 1 | 0.6 | 1 |

  Hysteresis: go up immediately (quantized to the next beat), come down only after 2 bars with no awake enemy,
  and then fire the `clear` stinger.
- **Song switches** (realm ↔ boss ↔ Blood Moon ↔ Hold & Spin ↔ title) are quantized to the next bar line
  (≤ 1 bar wait, or next beat if the bar is > 1.2 s away): stop scheduling the old song, let its scheduled
  tails ring (natural 0.3-1 s crossfade), drop `musicBus` 30 % for 150 ms, fire the transition stinger on the
  downbeat, start the new song at step 0. Returning from Blood Moon/Hold resumes the realm suite at the bar
  where it left off (store `nextStep` per suite).
- Bars can be 12 or 16 steps (`K.barSteps`), for the manor waltz.
- `A.apply()` only on settings change; ducking uses a separate `duckGain` node between `musicBus` and master.

### 4.2 Pieces (all original; tempos are quarter-note bpm, 16th-note steps)

| Piece | Key / mode | bpm | Character and voices |
|---|---|---|---|
| **Title / attract** | A aeolian → A harmonic (bar 5) | 96 | Organ pad + bell arp; leitmotif on `brass` from bar 3; kit enters bar 5 with crash; loops 16 bars. `power` sting on first tap. |
| **The Black Wood** | D phrygian | 112 | Bed: low `drone` (fm f, ratio 0.5, index 1.2, fb 0.3, a 0.4, s 0.9) on D+A. Pulse: `pluck` ostinato `1 . b2 . 1 . 5 .` + `flute` (fm ratio 1, index 0.6, vib 0.012 + noise hp 0.3 breath at 0.15). Perc: `woodblock` (fm 600 ratio 1.5 index 3 decay 30) and tom `x..x..x.` tribal. Drive: kick `x..x..x.x.....x.`, snare 5/13, bass octaves. Lead: `flute` → `brass` at threat 2. |
| **Ashcombe Manor** | C harmonic minor, 3/4 | 138 (12-step bars) | Bed: `organ`. Pulse: `harpsi` (fm ratio 1, index 6, indexDecay 14, fb 0.6, dur 0.4) oom-pah-pah + `musicbox` (fm ratio 7, index 1.5, indexDecay 6, d 0.8) melody detuned ×1.004 (wrong-sounding nursery tune). Perc: clock-tick `woodblock` on every beat. Drive: kick on 1, snare on 2+3, 8th hats; bass in octaves. Lead: `strings` (fm ratio 1, index 2, a 0.08, s 0.8, vib 0.01) in thirds. |
| **The Crypt Beneath** | B♭ phrygian dominant (b2, 3, b6) | 84 | Bed: `choir` (formant f, vowel 700 Hz 'ah', a 0.3, s 0.85, vib 0.015, two voices ×1.003). Pulse: heartbeat kick "lub-dub" (steps 0 and 3, gains 0.9/0.6) + bass on tritone pedal. Perc: `clank` (fm 180 ratio 1.41 index 8 fb 0.7 decay 18 + noise hp 0.5) on 7 and 15, drips. Drive: 16th kicks ×2 bars of 8, distorted bass (drive 2.4). Lead: `brass` low. |
| **Boss** (one per realm) | realm key | realm bpm + 24 (manor in 4/4) | Separate 8-bar song + 4-bar break: brass leitmotif inverted, `crit` orchestra hit on every bar downbeat at 0.5, choir stabs on beats 2/4, kit `fast`. Waiter adds a gong (fm 55 ratio 1.41 index 4 indexDecay 1.2 d 2.5) every 2 bars. |
| **Blood Moon free spins** | D Hungarian minor (#4) | 150 | The only "reward" piece: four-on-floor kick, offbeat open hat, `pluck` 16th arps two octaves up, leitmotif on `lead` with vib, crash every 4 bars. Brighter = higher register, not major. |
| **Hold & Spin** | realm root | 120 → +12 per respin reset, max 168 | No melody: bass ostinato `x.x.x.x.` + hats + heartbeat; `musicbox` adds one note per bullet landed (pitch = bullets count up the scale). Full grid → `jackpot`. |

### 4.3 Stingers (SFX bus, duck music to 0.15 for their length)

| Name | Length | Recipe |
|---|---|---|
| `stWake` (room wakes, non-boss) | 0.6 s | `chord('brass', [root, root+1, root+7])` (minor-2nd cluster) gated at 0.25 s + `crash` 0.4 + kick. Quantize to next 8th. Once per room, not per enemy. |
| `stBoss` (boss wakes) | 2.2 s | organ cluster `[r, r+1, r+6, r+12]` swelling (`env` 0→1 over 0.8 s), `gong`, reversed crash into downbeat; boss song starts after. |
| `stClear` (room cleared) | 1.0 s | leitmotif first 4 notes on `bell`, 0.1 s steps, + `coin`. |
| `stRealm` (realm clear / exit) | 3.0 s | leitmotif full on `brass` over organ `[r, r+3, r+7]`, crash ×2. Replaces `special` at app.js:285. |
| `stVictory` (run won) | 6.0 s | `stRealm` → modulate up a 4th, held major-third ending (the only major chord in the game). Replaces `jackpot` at app.js:286. |
| `stDeath` | 3.5 s | music stops dead; `heroDie` = organ `[57,53,50,45]` phrygian descent at 0.32 s + bell toll (fm 110 ratio 3.5 index 3 d 3) ×3 at 1 s intervals + low `die`. |
| `stKey` | 0.9 s | key jingle (§5) + bell `[r+12, r+19, r+24]` arp. |
| `stRealmEnter` | 1.6 s | realm motif: forest = flute fall, manor = music-box 3 notes, crypt = choir swell + drip. On intro → play. |

## 5. SFX recipes (names are the `SFX` keys; RMS targets in §7)

**Player weapons** (each must read in its first 20 ms):

- `sabre` 0.30 s: swish `noise({dur:.16, lp:.9, hp:.5, decay:26, a:.03})` with `am(…, 40, .3)` + ring
  `fm({f:1850, ratio:3.71, index:3, indexDecay:12, d:.25, s:0})` at 0.25, `crush 7,1`. Metallic "shing", no low end.
- `revolver` 0.45 s: crack `noise({dur:.03, lp:1, hp:.45, decay:120})` 1.0 + body `sweep(240→70, curve 35,
  decay 22)` 0.9 + room `noise({dur:.35, lp:.35, decay:10})` 0.5, `drive 2.5`, `crush 8,2`; hammer click
  (`click2`, rate 0.8) 0.32 s later at 0.3. Bright and short.
- `coachgun` 0.9 s: two barrels 25 ms apart: each `noise({lp:.8, decay:25})` + `noise({lp:.25, decay:6})` +
  `sweep(140→38, curve 14, decay 8)` at 1.3, `drive 3.5`, `crush 7,3`; break-action clack `fm({f:900,
  ratio:2.7, index:2})` + noise at 0.6 s. Widest, dirtiest, most mid-range.
- `rifle` 1.2 s: crack `noise({hp:.5, decay:140})` + `sweep(110→28, curve 10, decay 9)` at 1.2 + current
  rifle tail, then `echo(…, .18, .35, 2, .3)` (rolling across the wood/halls); bolt: two clicks at 0.7/0.85 s.
- `dryfire` 0.08 s: `click2` at rate 0.7 + `error` at 0.3. Played when out of ammo instead of the shot.
- Hit confirms (play on `hit` events by `e.mod`): `hit` (normal, keep); `hitWeak` = `heavy` + bell
  `fm({f:1568, ratio:3.5, index:2, d:.3})` at 0.5, 60 ms late (a bright "it works" ping); `hitResist` =
  `lpf(block, .2)` dull thunk + `hit` at 0.4, rate 0.8. Never play `heavy` for resisted hits. `miss` = `slash`
  at rate 1.3, vol 0.3.

**Enemy voices:** one generator `creature(p, kind)` with `kind ∈ wake|attack|hurt|death`; per family params `p`
`{f, ratio, index, fb, vib, noiseLp, extra}`; register as `v_<type>_<kind>` (12 × 4 = 48 buffers, ≈ 0.25 s
build). Envelopes: wake 0.6 s rising (`bend:-0.3`, a 0.12), attack 0.25 s bark (a 0.005, indexDecay 6),
hurt 0.18 s yelp (`bend:+0.8`, f×1.5), death 0.9 s falling (`bend:+1.2`, d 0.8) + `noise lp .3`.

| Enemy | p | Signature layer |
|---|---|---|
| ghoul | f 90, ratio 0.5, index 6, fb 0.9, vib 0.12 | wet rasp `noise lp .2` with `am rnd 22` |
| hound | f 170, ratio 1, index 4, fb 0.7 | wake = two barks 0.18 s apart; attack = snap `noise hp .5 decay 90` |
| cultist | formant f 130 vowel 560, low index | whispered chant `noise lp .5 hp .2` `am rnd 6` (syllables); attack = chant + their `revolver` at rate 0.8 |
| priest | formant f 110 vowel 700, + 4th above | intoned two-note chant; `enemyHeal` = reversed `heal` at rate 0.7 |
| shade | f 220, ratio 1.41, vib 0.2 | `reverse()` swell; hurt = glass `fm ratio 7.1 index 5 decay 30` |
| servant | f 60, ratio 3.3, fb 0.95 | bone clicks: 4 × `noise hp .6 decay 200` jittered |
| drowned | f 70, ratio 0.5, fb 0.8 | gurgle: `noise lp .1` + 6 random `sweep(300→600, dur .03)` bubbles |
| mass | f 45 (+ 135 body), ratio 0.5, index 8 | squelch `noise lp .05` `am 3 .8`, death 1.4 s |
| stag (boss) | f 75, ratio 0.5, index 8, fb 0.9 | bellow + `brass` 98 Hz horn; summon = hunting horn 2 notes |
| widow (boss) | f 700, ratio 1.01, vib 0.08, bend 0.3 | paper rustle `noise hp .6 am rnd 30`; scream on wake |
| waiter (boss) | f 110, ratio 0.5, fb 0.95 | `gong` + breathing bed; attack = deep `sweep(90→30)` + tentacle whip `noise hp .4 a .05` |

Keep `growl` and `enemyAtk` as fallbacks. Rate jitter ±6 % per enemy id (as app.js:257 does) for crowds.

**Spells and items:**
- `banish` 0.8 s: bell cluster `[84, 90, 96]` (tritones) at 0.03 s steps + `reverse(sweep 200→1200)` into `hit`.
- `flame` 1.1 s: `noise({lp:.35, a:.05, decay:3})` + `am rnd 18` flicker + drone `fm 73 fb .9` + 10 crackles
  (`noise hp .6 dur .01`), `crush 7,3`. One sound for all targets, `hit` ticks staggered 40 ms per enemy.
- `leech` 0.9 s: `sweep(900→150, curve 4)` `am 12 .6` (sucking) + two heartbeat kicks + reversed `heal`.
- `dread` 1.4 s: detuned `fm` 147/156/208 Hz, `vib .05`, a 0.3, + reversed crash; music `duck` 1.5 s.
- `medkit` 0.6 s: bandage rip `noise hp .5 am rnd 40 dur .15` + `heal`. `stun` (enemy loses turn): keep.

**Reels, respin, gamble** (presentation only; outcomes come from `src/slot/`, untouched):
- `spinLoop` 0.5 s `loopable`: motor `fm({f:55, ratio:2, index:1})` at 0.3 + ratchet ticks at 24 Hz
  (`noise hp .6 decay 300`), played with `loop=true` from spin start; each `reelStop` lowers it 20 %, last stops it.
- `reelStop` per reel at rate `1 + c × 0.06` (rising semitone-ish ladder). Keep recipe.
- `nearMiss`: if 2 moons or 3+ bullets are visible when reels 4-5 are still spinning (known only from the drawn
  outcome being displayed, never altering it): rising `sweep(200→800, a .3)` loop + heartbeat, cut on the stop.
- Win tiers by `win/bet`: ≤ 1 `coin` (vol 0.4); 1-3 `winSmall`; 3-10 `winMed` (new: brass `[67, 72, 76]` +
  bell); 10-25 `winBig`; > 25 `jackpot`. Count-up: `count` every 60 ms, rate ramps 1 → 1.5, ending `coin`.
- Hold & Spin: `holdLand` keep (rate +0.03 per bullet); `holdReset` (counter back to 3) = bell `[79, 79, 84]`
  0.06 s; `holdTick` (empty respin) = `bump` at rate 0.7 + falling pitch per remaining (3, 2, 1).
- `respinOffer` 0.25 s (once when the button appears): two-tone `lead` [76, 83]; `respinBuy` = `buy` +
  `clamp` (held reels lock: `fm 300 ratio 2.76 index 4 indexDecay 20` + `noise lp .5`) ×4 at 50 ms, then
  single-reel `spinLoop` at rate 1.2.
- Gamble: `gambleLoop` 0.2 s loop alternating 523/659 Hz square-ish `fm(ratio 1, index 1.6, fb .9)` every
  100 ms (the 90s double-up flicker), music ducked to 0.3 while choosing; `gambleWin` keep + coin shower
  (`coin` ×5 at 50 ms, rate 1..1.4); `gambleLose` keep + crumble `noise lp .3 decay 6`; `collect` = `coin`
  ×3 + `count` run.

**World and UI:**
- Steps per realm, alternate rate 0.95/1.05, vol 0.3: `stepForest` leaves/mud `noise({dur:.09, lp:.3, hp:.05})`
  + 3 crunchy `noise hp .6 dur .004` ticks; `stepManor` boards `sweep(180→120, decay 40)` + `noise lp .5 decay 80`,
  1 in 5 adds creak `fm 240 ratio 1.01 vib .1`; `stepCrypt` stone `noise lp .6 hp .3 decay 90`, every 3rd a
  splash `noise lp .4 am rnd 30 dur .12`. `turn` = cloth `noise hp .3 decay 25 dur .12` at vol 0.15.
- Doors per realm: forest iron gate creak `fm 410 ratio 1.003 vib .2 bend -0.2 dur .7`; manor wood + latch
  (current `door` + `click2`); crypt stone grind `noise lp .05 am rnd 30 dur .9` + `sweep(70→50)`.
  `locked` = 3 rattles `noise lp .5 decay 60` 60 ms apart + `error` at 0.4. `unlock` keep.
- `keyGet` = 3 jittered `fm({f:2200/2900, ratio:3.7, index:2, d:.15})` hits → `stKey`. `chest`: lid creak
  (keep) during spin; on result `sparkle` = bell `[88, 91, 96]` 0.04 s (only when loot is good).
- Pickups: `ammo` brass clink `fm 2600 ratio 2.76` ×2 at 40 ms; `shells` heavier `fm 1300` ×2 + thud;
  `pageGet` paper `noise hp .4 am rnd 25` + whispered `formant` chord; weapon pickup = `winBig` + that
  weapon's cock/clack tail. `bump` keep. UI: `click`, `click2`, `error`, `select` keep; `menuOpen` =
  `noise hp .5 decay 40 dur .06` + `click`; bet buttons: `click` at rate 0.9 + 0.05 × level index.

**Ambience beds** (new `amb` bus, `loopable` 6 s, `hpf .05` to save phone headroom, one-shots random 8-20 s):
- Forest: wind `noise lp .03 am .15 .6`; one-shots: crow `fm 900 ratio 1 index 3 bend .4 ×2`, owl `fm 380 ×2`,
  branch crack `noise hp .3 decay 60`.
- Manor: rain on glass `noise hp .4 am rnd 50 .3`; grandfather clock tick every 1.0 s (`woodblock` rate 0.6);
  one-shots: distant creak, muffled music-box note far away (`lpf .15`).
- Crypt: rumble `noise lp .02` + breathing `noise lp .1 am .2 .9` ("something vast is breathing"); one-shots:
  drips `sweep(1200→2400, dur .04)`, chain clank. Breathing rate doubles near the guardian room.

## 6. Mix

- **Graph:** `stem gains → musicBus → duckGain ─┐`, `ambBus ─┤`, `sfx category buses (weapon, enemy, reels,
  ui, world) ─┤ → master (0.8) → highpass 90 Hz (Q 0.7) → comp → limiter → destination`.
- **Comp:** threshold −16 dB, knee 6, ratio 4, attack 3 ms, release 150 ms. **Limiter:** second
  `DynamicsCompressor` threshold −2, knee 0, ratio 20, attack 1 ms, release 80 ms, after +3 dB makeup gain.
- **Bus levels (linear):** music 0.32 × setting, amb 0.16, weapon 1.0, enemy 0.75, reels 0.6, world 0.5, ui 0.5.
- **Ducking:** weapon fire, `crit`, `hitWeak`, wins ≥ winMed: duck music −6 dB (0.5) in 10 ms, release 300 ms.
  Stingers: music to 0.15 for their length. Gamble choice: 0.3. Death: music stopped.
- **Priority** (steal lowest, oldest): 1 player weapon/dryfire, 2 player hurt/death, 3 crit/wins/stingers,
  4 hit confirms, 5 spells, 6 enemy attack, 7 enemy voices, 8 reels, 9 UI, 10 steps/pickups, 11 amb one-shots.
- **Voice limits:** 14 SFX voices total; per name max 2 (`reelStop` 5, `holdLand` 4, `count` 1, `v_*_wake` 2
  per room wake, newest wins); same name retrigger ≥ 30 ms. Music voices are not limited (≤ 12 per step today).
- **Loudness targets** replace `normalize(…, .85)`: `LEVEL = {weapon: −9, hit: −10, stinger/win: −11,
  enemy: −14, spell: −12, reels: −17, ui: −18, step: −22, amb: −26}` dB RMS, peak clamp 0.95, via `levelTo`.

## 7. Prioritized work list (file → change → verification)

| # | Where | Change | Verify |
|---|---|---|---|
| 1 | `dsp.js` | Add §3 helpers. | `test/audio.test.mjs`: each helper pure, `loopable` seam diff < 0.02, no NaN. |
| 2 | `engine.js A.build`, new `LEVEL` map | Per-category `levelTo` instead of peak normalize. | Node: every SFX RMS within ±1.5 dB of its category target, peak ≤ 0.95; `growl` now ≥ 6 dB under `rifle`. |
| 3 | `extra.js`, app.js:390 | `sabre`, `revolver`, `coachgun`, `rifle`, `dryfire`; `weaponFire` maps by weapon. | Lengths ≤ 0.35/0.5/0.95/1.25 s; spectral check: sabre energy > 1.5 kHz ≥ 70 %, coach gun 150-800 Hz share > revolver's. |
| 4 | app.js:265 | `hitWeak` / `hitResist` / `miss` by `e.mod`. | Grep test: every `sfx('x')` name in `src/ui/app.js` and `type:'sfx'` in `src/world` exists in `SFX`. |
| 5 | `engine.js` | Category buses, voice limit + priority, retrigger guard, `duckGain`; `apply()` only on settings change; `A.loop(name)` → `{stop(fade)}`. | Stub-AudioContext Node test: 30 rapid `play` calls → ≤ 14 live sources, weapon never stolen. |
| 6 | `dsp.js makeSuite`, `engine.js A.threat` | Layered realm suites (§4.1), real forest/manor/crypt pieces, bar-quantized switches with tails. | Node: each realm suite has events on all 6 layers, ≤ 12 voices per step, manor uses 12-step bars; same seed → identical events. |
| 7 | app.js:435 | Threat 0-3 with hysteresis; boss/free/hold songs; stingers at wake/boss/clear/realm/victory/death. | Bot-driven trace (`tools/bot.mjs` hook): no more than 1 song switch per 2 bars, `stWake` ≤ 1 per room. |
| 8 | `extra.js` | `creature()` + 48 enemy voices; app.js wake/attack/hurt/kill use `v_<type>_*`. | Build time for all audio ≤ 1.0 s in Node (today 0.5 s); each voice ≤ 1.6 s. |
| 9 | `extra.js`, app.js showSpin/showHold | `spinLoop`, stop ladder, `nearMiss`, `winMed`, Hold cues, respin/gamble set. | Test: these never read or write `wallet`; `npm test` slot tests unchanged; RTP still 96.00 % (`npm run par`). |
| 10 | `extra.js`, app.js step/door | Steps, doors, locked rattle, keys, pickups, ambience beds per `realm.id`. | Amb loops: RMS −26 ± 2 dB, seam click < 0.02; each bed ≤ 6.5 s (0.57 MB); build only the current realm's bed, lazily on realm entry. |
| 11 | spells | `banish`, `flame`, `leech`, `dread`, `medkit` replace `curse` (app.js:259). | Lengths per §5 ± 0.1 s; `dread` triggers `duck`. |
| 12 | `tools/audio-check.mjs` (new) | Renders all SFX/songs, prints length/peak/RMS/crest table, `--wav DIR` dumps 16-bit WAVs for listening. | Exit 1 if any limit above fails; run in `npm test`. |

Memory budget: raw Float32 data ≤ 9 MB (measured today: 5.2 MB; AudioBuffers copy it again on first play, so
drop `raw` entries once they are converted). No `AudioWorklet`, no files, works on iOS Safari
after the existing unlock gesture.
