// The information overlay (plain HTML over the game): how the crawl works, paytable, rules, RTP, history, settings.

import * as M from '../slot/machine.js';
import { WEAK_RULES, ELITES, THEME, WEAPONS, LINE_HIT, LINE_WARD, LINE_HEAL, LINE_TOME, TOME_STUN, ROW_TOME, ROW_WARD, EYE_HIT, SILVER_HIT, SILVER_GRAND, CHEST, SPELLS, ENEMIES, ROLE_TAGS, KINDS } from '../world/data.js';
import { VERSION, DEMO, DEMO_BALANCE } from '../config.js';

const pct = (x, d = 2) => (x * 100).toFixed(d) + '%';
const fmt = n => Math.round(n).toLocaleString('en-US');
const s345 = t => `${t[3]} / ${t[4]} / ${t[5]}`;

export function openInfo({ SYM, wallet: w, settings: s, onSettings }) {
  const el = document.getElementById('info'), body = document.getElementById('infoBody');
  const urls = {}; for (const k in SYM) urls[k] = SYM[k].toDataURL();
  const ico = k => `<img class="sym" src="${urls[k]}" alt="${THEME[k].name}">`;
  const bet = w.bet;
  const lines = M.LINES.map((ln, i) => `<div class="line"><b>${i + 1}</b>${[0, 1, 2].map(r => `<span>${ln.map(x => (x === r ? '■' : '□')).join('')}</span>`).join('')}</div>`).join('');
  body.innerHTML = `
<h2>One-Armed Hunter <small>v${VERSION}${DEMO ? ' · demo play' : ''}</small></h2>
<p class="note">${DEMO ? 'A demonstration with play credits. No real money can be staked or won.' : ''} For adults only (18+). Gambling can be addictive: play responsibly.</p>

<h3>The crawl</h3>
<p>Turning, aiming, changing arms and looking at the map are free. Stepping, a medkit or black magic take your turn, and then everything awake in the dark acts. <b>Only two things spin the reels:</b> attacking, and opening a chest. Each such spin is an ordinary paid spin at your bet.</p>
<p>Each realm hides two locked doors. The <b>brass key</b> and the <b>bone key</b> lie in chests. A guardian stands before the way out.</p>

<h3>Reading the dark: intents</h3>
<p>Every awake enemy shows, above its head, exactly what it will do on its next turn, and the number is the damage it will deal. A red box means it will hurt you if nothing changes. Nothing is left to chance on their side: the luck lives in the reels.</p>
<table>
<tr><td>Claw</td><td style="text-align:left"><b>Strike</b>: a blow next turn. Step away and it follows one tile and strikes for half (the Drowned at full).</td></tr>
<tr><td>Crosshair</td><td style="text-align:left"><b>Aim</b>: fires next turn, along the red dashed line, if its line to you still holds. Break it: a corner, a closed door, a pillar or another enemy.</td></tr>
<tr><td>Fist</td><td style="text-align:left"><b>Wind-up</b>: smashes, sweeps or charges next turn over the tiles marked red on the floor. Stand elsewhere.</td></tr>
<tr><td>Chevrons</td><td style="text-align:left"><b>Lunge</b>: bounds up to two tiles and strikes in the same turn.</td></tr>
<tr><td>Cross</td><td style="text-align:left"><b>Heal</b>: mends the ally the green line points to.</td></tr>
<tr><td>Eye</td><td style="text-align:left"><b>Summon</b>: a minion appears on the purple tile. Stand on it or kill the caster.</td></tr>
<tr><td>Hand</td><td style="text-align:left"><b>Grasp</b>: drags you next to it unless you break its line of sight.</td></tr>
<tr><td>Paper</td><td style="text-align:left"><b>Shroud</b>: the Widow hides in paper; only blade and scatter bite, and she moves each turn.</td></tr>
</table>
<p>The small coloured badge beside each health bar says what kind of thing it is (ranged, fast, healer, brute, phasing, summoner). Arrows at the left, right and bottom edges point at enemies out of view; red arrows with a number are about to hurt you. When the screen is crowded, only your target and the things that threaten you get full markings.</p>

<h3>Choosing what to kill</h3>
<p>Tap an enemy in the view (or press T) to aim at it; red brackets mark your target and the plate at the top left shows its health, what your arms do to it, what it will do next and how it fights. Anything within your arms' reach and in front of you can be hit.</p>
<p><b>Weak and resistant.</b> Every attack has a kind: the sabre is Blade, the revolver Pistol, the coach gun Scatter, the rifle Heavy, and black magic is Magic. An enemy takes double damage (×2) from the kinds it is weak to and half (½) from those it resists.</p>
<ul>${WEAK_RULES.map(r => `<li>${r}</li>`).join('')}</ul>
<div style="overflow-x:auto"><table><tr><th>Enemy</th><th>Health</th><th>Blow</th><th>Reach</th><th>Trait</th><th>Weak</th><th>Resists</th></tr>
${Object.values(ENEMIES).map(E => `<tr><td>${E.name}</td><td>${E.hp}</td><td>${E.atk ?? E.dmg[0]}</td><td>${E.range}</td><td>${E.role ? ROLE_TAGS[E.role] : ''}</td><td>${(E.weak || []).map(k => KINDS[k]).join(', ')}</td><td>${(E.resist || []).map(k => KINDS[k]).join(', ')}</td></tr>`).join('')}</table></div>
<p><b>Arms that move the board.</b> A strong coach-gun blast knocks its target back a tile (into a wall or another enemy: extra damage to both). A rifle round that kills goes on through the next enemy on the line. Lanterns on the row with the sabre drawn block more and return the first blow. Gunfire is loud and wakes packs nearby; the sabre is silent. A spin that misses steadies your hand: the next strike that lands gets extra damage.</p>
<p><b>Elites</b> wear a gold crown and gold brackets, have half again the health and drop something when they fall:</p>
<table>${Object.values(ELITES).map(x => `<tr><td>${x.name}</td><td style="text-align:left">${x.desc}</td></tr>`).join('')}</table>
<p>Guardians change when wounded below half: watch their intents.</p>
<p><b>Controls.</b> Arrows or W/S to walk, A/D to sidestep, Q/E or left/right to turn, Space to attack or open (and to take a strike), T next target, H medkit, F black magic (1–4 to cast), R change arms, M map. In the strike window: 1–5 respin a reel, G gamble, then S (sign) or K (skull), C collect.</p>

<h3>The strike window: take, respin or gamble</h3>
<p>After an attack or chest spin the reels stay lit and the view shows what the strike would do (a skull marks what it kills), but nothing has happened yet and the enemies wait.</p>
<p><b>Take</b> commits the strike, then the dark acts. Any other action (a step, a medkit, a spell) takes the strike first.</p>
<p><b>Respin</b>: tap one reel to spin it again for the price on its tab; the other four stay. Each reel shows the chance that its respin kills your target, worked out over all its stops. The new result replaces the old one, costs no ammunition and can itself be gambled. One respin per paid spin, never during free spins or Hold &amp; Spin.</p>
<p><b>Gamble</b>: after a win, stake it on the coin, Elder Sign or skull. Called right, the win doubles and so does every winning line's effect on the strike (×2, ×4, ×8). Called wrong, the win is lost and so are the line effects, but the middle row and the Eye still strike. At most ${M.GAMBLE_MAX_ROUNDS} rounds. Line damage beyond what kills the target spills onto the nearest other enemy at half.</p>
<h3>How the reels fight</h3>
<p><b>The middle row</b> always strikes, win or not, depending on the arms you hold:</p>
<table><tr><th>Arms</th><th>Strikes with</th><th>Per symbol</th><th>Reach</th><th>Ammunition</th></tr>
${Object.values(WEAPONS).map(W => `<tr><td>${W.name}</td><td>${ico(W.key)}</td><td>${W.row}</td><td>${W.range} tile${W.range > 1 ? 's' : ''}</td><td>${W.ammo ? '1 per paid spin' : 'none'}</td></tr>`).join('')}</table>
<p>The coach gun's spread also hits every enemy standing next to your target for ${Math.round(WEAPONS.shotgun.spread * 100)}% of the damage. Both the coach gun and the rifle lie somewhere in the wood.</p>
<p>Whatever you hold: each ${ico('tome')} on the row whispers for ${ROW_TOME}, each ${ico('shield')} blocks ${ROW_WARD}, each reel the ${ico('eye')} covers hits for ${EYE_HIT}.</p>
<p><b>Every winning line fights</b> (3 / 4 / 5 of a kind): ${ico('sword')} and ${ico('fire')} hit for ${s345(LINE_HIT)}; ${ico('shield')} blocks ${s345(LINE_WARD)}; ${ico('flask')} heals ${s345(LINE_HEAL)}; ${ico('tome')} hits for ${s345(LINE_TOME)} and stuns for ${s345(TOME_STUN)} turns; ${ico('crown')} doubles all damage that spin (×3 for five).</p>
<p>${ico('obol')} Hold &amp; Spin: each silver bullet hits for ${SILVER_HIT}, a full screen for ${SILVER_GRAND} more. ${ico('moon')} Free spins: the dark holds still and every free spin is another attack.</p>
<h3>Black magic</h3>
<p>Pages of black magic lie about the realms. Casting needs no spin, but the dark moves afterwards.</p>
<table>${Object.values(SPELLS).map(S => `<tr><td>${S.name}</td><td style="text-align:left">${S.desc}</td></tr>`).join('')}</table>

<h3>What chests hold</h3>
<p>Opening a chest spins once. Besides any key inside, the middle row gives: each ${ico('fire')} ${CHEST.bulletsPerGun} rounds, each ${ico('shield')} ward +${CHEST.wardPerLantern}, ${CHEST.flasksForMedkit} or more ${ico('flask')} a medkit, ${CHEST.tomesForSpell} or more ${ico('tome')} a Black Flame. Winning lines of ${ico('fire')} give ${s345(CHEST.bulletLine)} rounds, ${ico('flask')} ${s345(CHEST.medkitLine)} medkits, ${ico('shield')} a lasting ward of ${s345(CHEST.wardLine)}, ${ico('crown')} ${s345(CHEST.hpLine)} more maximum health, ${ico('tome')} ${s345(CHEST.spellLine)} Signs of Banishing, ${ico('sword')} a sharper sabre. Every ${ico('obol')} gives a rifle cartridge.</p>

<h3>Paytable <small>at bet ${fmt(bet)}</small></h3>
<table><tr><th></th><th>3</th><th>4</th><th>5</th></tr>
${M.PAY_ORDER.map(k => `<tr><td>${ico(k)} ${THEME[k].name}</td>${[3, 4, 5].map(n => `<td>${fmt(M.credits(M.PAY10[k][n], bet))}</td>`).join('')}</tr>`).join('')}</table>
<p>Wins pay for 3, 4 or 5 matching symbols on a payline, from the leftmost reel. Only the highest win per line is paid; wins on different lines are added.</p>
<p>${ico('eye')} <b>Wild.</b> Reels 2, 3 and 4. It expands over its whole reel and stands in for every paying symbol.</p>
<p>${ico('moon')} <b>Blood Moon.</b> 3, 4 or 5 anywhere award ${M.FREE_SPINS[3]}, ${M.FREE_SPINS[4]} or ${M.FREE_SPINS[5]} free spins at the triggering bet, line wins ×${M.FREE_MULT}. They can retrigger.</p>
<p>${ico('obol')} <b>Silver Bullet: Hold &amp; Spin.</b> ${M.HS_TRIGGER} or more anywhere. They stay; the rest respin ${M.HS_RESPINS} times, and each new one resets the count. Values ${M.HS_VALUES10.map(v => (v[2] ? v[2] + ' ' : '') + v[0] / 10 + '×').join(', ')} the bet; all 15 add a GRAND of ${M.HS_GRAND10 / 10}×.</p>
<p>${ico('skull')} <b>Skull.</b> Pays nothing.</p>
<h3>Paylines</h3><div class="lines">${lines}</div>

<h3>Return to player</h3>
<table><tr><td>Theoretical RTP</td><td><b>${pct(M.PAR.rtp)}</b></td></tr><tr><td>Base game</td><td>${pct(M.PAR.base)}</td></tr><tr><td>Free spins</td><td>${pct(M.PAR.free)}</td></tr><tr><td>Hold &amp; Spin</td><td>${pct(M.PAR.hold)}</td></tr>
<tr><td>Hit frequency</td><td>${pct(M.PAR.hit, 1)}</td></tr><tr><td>Maximum win</td><td>${fmt(M.MAX_WIN_X)}× bet per game round</td></tr></table>
<p><b>The dungeon never changes the odds.</b> Arms, keys, enemies and realms only decide what a spin does down here. Credits change only when you stake them and when the reels pay, and the bet changes nothing in the dungeon. Every outcome is decided by a cryptographic random number generator and saved before the reels move.</p>

<h3>History <small>last ${w.history.length} rounds</small></h3>
<table class="hist"><tr><th>Time</th><th>Game</th><th>Stake</th><th>Win</th></tr>
${w.history.slice(0, 30).map(h => `<tr><td>${new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td><td>${h.kind}${h.note ? ' · ' + h.note : ''}</td><td>${fmt(h.cost)}</td><td>${fmt(h.win)}</td></tr>`).join('') || '<tr><td colspan="4">No rounds yet.</td></tr>'}</table>

<h3>Settings</h3>
<div class="set">
<label><input type="checkbox" id="sSound" ${s.sound ? 'checked' : ''}> Sound</label>
<label>Music <input type="range" id="sMusic" min="0" max="100" value="${Math.round(s.music * 100)}"></label>
<label><input type="checkbox" id="sCrt" ${s.crt ? 'checked' : ''}> CRT screen</label>
${DEMO ? `<button id="sTopup">Reset demo credits to ${fmt(DEMO_BALANCE)}</button>` : ''}
</div>`;
  const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x.addEventListener(ev, fn); };
  on('sSound', 'change', e => { s.sound = e.target.checked; onSettings(); });
  on('sMusic', 'input', e => { s.music = e.target.value / 100; onSettings(); });
  on('sCrt', 'change', e => { s.crt = e.target.checked; onSettings(); });
  on('sTopup', 'click', () => { w.balance = DEMO_BALANCE; onSettings(); });
  el.hidden = false; body.scrollTop = 0;
  document.getElementById('infoClose').onclick = () => { el.hidden = true; };
}
