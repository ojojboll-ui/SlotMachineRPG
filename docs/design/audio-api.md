# Audio API (for the UI)

Audio designer, round 2a. Everything is synthesized in `src/audio/` at 22050 Hz; the UI only calls the functions below.
`createAudio()` (engine.js) returns the object `audio` that `src/ui/app.js` already holds. Specs: `audio.md`.

## Conventions

- `audio.play(name, { vol, rate, delay, force, transpose })` plays one SFX and returns `{ stop(fade) }` or `null`.
  - **Every buffer is loudness-levelled by category** (table below), so **omit `vol`** (default 1). Use `vol` only for
    deliberate exceptions (distance, a crowd). Round-1 calls with `vol` still work: they are just quieter.
  - `rate` shifts pitch and length (crowd jitter: `1 + (id % 5) * 0.03`), `delay` is in seconds, `transpose` in semitones.
  - Voice limit 14, per-name cap 2 (`reelStop` 5, `holdLand` 4, `count` 1, newest wins), same name within 30 ms is
    dropped unless `force: true`. When all 14 voices matter more than a new sound, the new one is dropped: player
    weapons (priority 1) are never stolen by anything else.
- `audio.loop(name, { vol, rate })` -> `{ stop(fade), rate(x), gain(x) }` for `spinLoop`, `nearMiss`, `gambleLoop`.
- `audio.apply()` pushes `muted`, `musicVol`, `sfxVol`; cheap, may be called every frame. It never touches ducking.
- Ducking is automatic: player weapons, `crit`, `hitWeak` and wins from `winMed` up duck the music 6 dB; stingers and
  `dread` duck it to 0.15 for their length; `stDeath` / `heroDie` stop it dead.
- Realm-aware names: `step` and `door` play the current realm's variant once `audio.realm(id)` (or the legacy
  `audio.music`) has named the realm.

Loudness categories (dB, loudest 100 ms after the master's 90 Hz highpass; bus gain; priority):

| Category | dB | Bus (gain) | Prio | Names |
|---|---|---|---|---|
| weapon | -9 | weapon (1.0) | 1 | `sabre` `revolver` `coachgun` `rifle` `slash`; aliases `gun`=revolver, `shotgun`=coachgun |
| hurt | -10 | weapon | 2 | `hurt` (the player is hit) |
| stinger | -11 | stinger (0.8) | 3 | `stWake` `stBoss` `stClear` `stRealm` `stVictory` `stDeath` `stKey` `stEnterForest` `stEnterManor` `stEnterCrypt` `freeSpins` `scatter` `wild`; aliases `heroDie`=stDeath, `special`=stRealm |
| win | -11 | stinger | 3 | `winSmall` `winMed` `winBig` `jackpot` `crit` `gambleWin` `gambleLose` |
| hit | -10 | weapon | 4 | `hit` `hitWeak` `hitResist` `heavy` `block` `stun` |
| spell | -12 | weapon | 5 | `banish` `flame` `leech` `dread` `medkit` `ward` `curse` `fire` `heal` `charge` |
| enemy | -14 | enemy (0.75) | 6 | `v_<type>_attack`, `v_<boss>_summon`, `enemyAtk` `growl` `enemyHeal` `summon` `intentAim` `intentWindup` |
| voice | -14 | enemy | 7 | `v_<type>_wake` `v_<type>_hurt` `v_<type>_death`, `die` |
| reels | -17 | reels (0.6) | 8 | `tick` `reelStop` `coin` `count` `holdLand` `holdReset` `holdTick` `spinLoop` `nearMiss` `respinOffer` `respinBuy` `gambleLoop` `collect` `buy` |
| ui | -18 | ui (0.5) | 9 | `click` `click2` `select` `error` `power` `menuOpen` `outOfRange`; `dryfire` (weapon bus, prio 1) |
| miss | -19 | weapon | 9 | `miss` |
| world | -16 | world (0.5) | 10 | `door` `doorForest` `doorManor` `doorCrypt` `unlock` `locked` `chest` `keyGet` `sparkle` `ammo` `shells` `pageGet` `bump` |
| step | -22 | world | 10 | `step` (realm-aware) `stepForest` `stepManor` `stepManorCreak` `stepCrypt` `stepCryptSplash` `turn` |
| ambShot | -22 | amb (0.5) | 11 | `ambCrow` `ambOwl` `ambBranch` `ambCreak` `ambMusicbox` `ambDrip` `ambChain` (the engine plays these itself) |

`<type>` is the `ENEMIES` key: `ghoul hound cultist shade servant drowned mass priest stag widow waiter`.
Bosses add `v_stag_summon`, `v_widow_summon`, `v_waiter_summon`.

## SFX: when the UI should play what

Player actions
| Event | Call |
|---|---|
| Weapon fires (strike committed) | `sabre` / `revolver` / `coachgun` / `rifle` by `run.weapon` (`shotgun` key works too) |
| Attack with no ammo | `dryfire` instead of the shot |
| Target out of reach / blocked aim | `outOfRange` (keep `error` for real errors) |
| Step / sidestep | `audio.step()` or `sfx('step')` (realm variant, alternating, manor creaks 1 in 5, crypt splashes every 3rd) |
| Turn | `turn` |
| Bump into wall | `bump` |
| Medkit | `medkit` |
| Spell cast | `banish` / `flame` / `leech` / `dread` by spell key (`ward` for the Lantern Ward line); play `flame` once, then `hit` ticks staggered 40 ms per enemy |
| Player hit | `hurt`; warded/blocked: `block` or `ward` |
| Player death | `audio.stinger('death')` (or `heroDie`): stops the music dead |

Hit confirms (on `hit` events, by `e.mod`)
| `e.mod` | Call |
|---|---|
| normal | `hit` (`crit` on top for crown lines) |
| `'weak'` | `hitWeak` (heavy thud + bright ping; ducks music). Never `heavy` for a resisted hit |
| `'resist'` | `hitResist` (dull thunk) |
| whiff / no damage | `miss` |

Enemies (add `rate: 1 + (e.id % 5) * 0.03` for crowds)
| Event | Call |
|---|---|
| Room wakes (once per room, not per enemy) | `audio.stinger('wake')` + `v_<type>_wake` of the loudest/front enemy (max 2 wake voices) |
| Boss wakes | `audio.boss(true)` (plays `stBoss`, boss song starts 2 s later) + `v_<boss>_wake` |
| Enemy attacks | `v_<type>_attack` (cultist's includes its gunshot; for other ranged fire add `revolver` at `rate: 0.8, vol: 0.6`) |
| Enemy hurt | `v_<type>_hurt` alongside the hit confirm |
| Enemy killed | `v_<type>_death` |
| Intent shown: aim | `intentAim` (hammer cock) once when an enemy starts aiming at you |
| Intent shown: windup | `intentWindup` |
| Healer mends | `enemyHeal` |
| Summon (portal shown / minion appears) | `v_<boss>_summon` then `summon` |
| Enemy misses | `miss` |

Reels, strike window, gamble (presentation only; never changes outcomes)
| Event | Call |
|---|---|
| Spin starts | `h = audio.loop('spinLoop')`; each reel stop: `h.gain(1 - 0.2 * stopped)`, last stop `h.stop()` |
| Reel stops | `reelStop` with `rate: 1 + reelIndex * 0.06` |
| Near miss (2 moons or 3+ bullets shown while reels 4-5 still spin) | `n = audio.loop('nearMiss')`, `n.stop()` on the stop |
| Win by win/bet: <= 1, 1-3, 3-10, 10-25, > 25 | `coin` (vol 0.6), `winSmall`, `winMed`, `winBig`, `jackpot` |
| Count-up | `count` every 60 ms with rate ramping 1 -> 1.5, end on `coin` |
| Respin button appears | `respinOffer` (once) |
| Respin bought | `respinBuy`, then `audio.loop('spinLoop', { rate: 1.2 })` for the single reel |
| Gamble choosing | `g = audio.loop('gambleLoop')` + `audio.duck(0.3, 30)` while choosing; on pick `g.stop(); audio.unduck()` |
| Gamble won / lost | `gambleWin` / `gambleLose` |
| Take / collect | `collect` |
| Free spins awarded | `freeSpins` + `audio.freeSpins(true)` |
| Hold & Spin starts | `audio.hold(true)`; each bullet landed: `audio.holdBullet(bulletsOnGrid)` (plays `holdLand` itself); counter back to 3: `audio.holdReset(resetsSoFar)` (plays `holdReset`); empty respin: `holdTick` with rate `1 - 0.08 * (3 - left)`; full grid: `jackpot`; end: `audio.hold(false)` |

World and UI
| Event | Call |
|---|---|
| Door opens | `door` (realm variant) or `doorForest`/`doorManor`/`doorCrypt`; then `unlock` if it was locked |
| Locked door bumped | `locked` |
| Key picked up | `keyGet` + `audio.stinger('key')` |
| Chest opens | `chest` during the spin; good loot: `sparkle` |
| Pickups | bullets / cartridges: `ammo`; shells: `shells`; black-magic page: `pageGet`; medkit: `heal`; new weapon: `winBig` + that weapon's sound at vol 0.5 |
| Menus | `menuOpen`, `click`, `click2`, `select`; bet buttons `click` at `rate: 0.9 + 0.05 * level` |
| Title tap | `power` |

## Music

| Call | What it does | When the UI calls it |
|---|---|---|
| `audio.title()` | Title/attract piece (A minor, leitmotif); stops ambience | Title screen shown |
| `audio.realm(id, { stinger: 'enter' })` | Realm suite (`'forest'` Black Wood, `'mansion'` Ashcombe Manor waltz, `'crypt'` Crypt Beneath) on the next bar line, resuming where it left off; starts that realm's ambience bed. `stinger: 'enter'` plays the realm motif on the downbeat | Intro -> play, after loading a run, after `nextRealm` |
| `audio.setThreat(n)` | 0 explore, 1 alert, 2 combat, 3 desperate: layers fade over a bar on the same song. Up at the next beat; down only after 2 bars of a lower value (hysteresis is in the engine, so call it every frame) | Every frame: `3` if combat and HP < 30 %, `2` if an awake enemy is within 3 or >= 3 are awake, `1` if an awake enemy is within 9, else `0` |
| `audio.boss(on)` | Boss song of the realm. `on` plays `stBoss` and starts the song 2 s later (`{ stinger: false }` to skip); `off` returns to the suite | Boss wakes / boss dies |
| `audio.freeSpins(on)` | Blood Moon piece, back to the suite (or boss) at the bar it left | Free spins start / end |
| `audio.hold(on)`, `audio.holdReset(resets)`, `audio.holdBullet(count)` | Hold & Spin piece: tempo 120 + 12 per reset (max 168), a music-box note up the scale per bullet | See reels table |
| `audio.stinger(name)` | `'wake'` (lands on the next 8th), `'boss'`, `'clear'`, `'realm'`, `'victory'`, `'death'`, `'key'`, `'enter'`; transposed to the realm key, music ducked to 0.15 for its length | Room wakes, boss, room cleared (last enemy of a room dies), realm exit (replaces `special`), run won (replaces `jackpot` there), death, key, realm entry |
| `audio.stopMusic(fade)` | Stop (0 = dead stop) | Rarely: death does it itself |
| `audio.duck(level, hold)`, `audio.unduck()` | Manual duck (overlapping ducks keep the deepest level and the latest end) and its release. Legacy `audio.duck(sec)` = to 0.15, back over `sec` | Gamble choice: `duck(0.3, 30)` then `unduck()` |
| `audio.ambNear(x)` | 0..1 closeness to the crypt guardian: the breathing speeds up to 2x | Every frame in the crypt (e.g. `1 - dist / 12`) |
| `audio.state()` | `{ song, step, bpm, threat, threatReq, realm, boss, overlay, pending }` for debugging | |
| `audio.music(kind, seed)` | **Legacy, still works**: `kind` `'calm'`/`'map'`/`'title'` = the realm's suite at threat 0 (the realm comes from `seed = hashStr(realm.id) % 97 + 1`), `'fight'` = threat 2, `'boss'` = boss song (turns off 4 s after the last `'boss'` call), `'free'` = Blood Moon, `null` = stop. A realm change plays the realm-entry stinger | What app.js does today; replace with the calls above in round 2b |

Song switches are quantized to the next bar (or next beat when the bar is more than 1.2 s away): scheduled tails ring
out, the music dips 30 % for 150 ms at the seam, the new song starts on its downbeat.

### Pieces

| Song | Key, metre, bpm | Layers |
|---|---|---|
| title | A aeolian -> harmonic, 4/4, 96, 16 bars | organ, bell arp, brass leitmotif from bar 3, kit from bar 5 |
| forest | D phrygian, 4/4, 112, 8 bars | bed drone + organ; pulse pluck ostinato + bass; perc toms + woodblock; drive kit, bass octaves, brass doubling; lead flute; dread heartbeat + tritone strings |
| mansion | C harmonic minor, 3/4 waltz, 138, 8 bars of 12 steps | bed organ; pulse harpsichord oom-pah-pah + detuned music box; perc clock tick-tock; drive kit + bass; lead strings in thirds; dread heartbeat + minor-second organ |
| crypt | B-flat phrygian dominant, 4/4, 84, 8 bars | bed choir; pulse heartbeat + root/tritone bass; perc chains + drips; drive kit + distorted bass; lead low brass leitmotif; dread high cluster + racing heart |
| boss:<realm> | realm key, +24 bpm (manor in 4/4), 8 + 4 bars | inverted leitmotif on brass, orchestra hit every downbeat, choir stabs on 2 and 4, fast kit; 4-bar break (crypt adds a gong) |
| free | D Hungarian minor, 150, 8 bars | four on the floor, offbeat open hat, 16th pluck arps, leitmotif on lead |
| hold:<realm> | realm root, 120-168, 2 bars | bass ostinato, hats, heartbeat; music-box notes added live |

Layer gains by threat (realm suites; bosses play all layers and add dread at threat 3):

| Threat | bed | pulse | perc | drive | lead | dread |
|---|---|---|---|---|---|---|
| 0 | 1 | 0.7 | 0 | 0 | 0.5 | 0 |
| 1 | 0.8 | 1 | 1 | 0 | 0 | 0 |
| 2 | 0.5 | 1 | 1 | 1 | 1 | 0 |
| 3 | 0.3 | 1 | 1 | 1 | 0.6 | 1 |

## Mix (measured, `node tools/audio-check.mjs`)

Levels at the master input, loudest 100 ms after the 90 Hz highpass, default settings (music 0.5):
weapons -10.9 dBFS, hits -11.9, spells -13.9, stingers and wins -14.9, enemies -18.4, world -24, reels -23.4,
UI -26, steps -30, ambience beds -34 (RMS); music explore -25 to -27, alert -23 to -25, combat -18.5 to -19.5,
boss and Blood Moon about -20, title -21, Hold & Spin -22. Graph: music layers -> music bus (0.42 x setting) -> duck ->
master (0.8) -> highpass 90 Hz -> compressor (-16 dB, 4:1) -> +3 dB -> limiter (-2 dB, 20:1).

## Tools

- `node tools/audio-check.mjs [--quiet] [--wav DIR]`: table of every SFX (length, peak, loudness, crest), category
  and music levels, limits from audio.md section 7; `--wav` writes 16-bit WAVs of every SFX, bed and song per threat.
- `test/audio.test.mjs` runs in `npm test` (and runs the check tool).
