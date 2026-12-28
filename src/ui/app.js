// The game screen: a 240-pixel-wide canvas with the first-person view on top, the slot cabinet in the middle and the
// controls below, presented through the CRT (art-direction.md). Immediate-mode drawing and buttons; an async flow
// plays spins, the strike window (take / respin / gamble, src/world/strike.js) and the enemies' turns.
//
// Credits move only inside S.play* calls; the wallet is saved right after each one, before anything is shown, and the
// pending strike is saved with it, so a reload in the middle of a window resumes by taking the strike.

import * as M from '../slot/machine.js';
import * as S from '../slot/session.js';
import { gameRng } from '../rng.js';
import * as G from '../world/game.js';
import { beginStrike, windowOffers, previewStrike, respinReels, respinStrike, gambleStrike, applyStrike } from '../world/strike.js';
import { T, DIRS } from '../world/maze.js';
import { REALMS, ENEMIES, WEAPONS, THEME, KEY_NAMES, SPELLS, SPELL_ORDER, ROLE_TAGS, AMMO_NAMES, KINDS, ELITES } from '../world/data.js';
import { FOV_PLANE, createView } from '../gfx/raycast.js';
import { skyPanorama } from '../gfx/textures.js';
import { buildSprites } from '../gfx/sprites.js';
import { buildRealmGfx } from '../gfx/realm.js';
import { createParticles } from '../gfx/particles.js';
import { farScale, gfxEvent, sceneSprites, setSpriteHeights } from '../gfx/hooks.js';
import { buildSymbols } from '../gfx/icons.js';
import { buildFirstPerson, drawWeapon } from '../gfx/weapons.js';
import { ROLE_EYE } from '../gfx/rig.js';
import { toCanvas } from '../gfx/paint.js';
import { createPresenter } from '../gfx/crt.js';
import { initText, text, textWidth, wrap } from './text.js';
import { createFx, ditherRect, ditherFade } from './fx.js';
import { drawIcon } from './icons.js';
import { createScreens } from './screens.js';
import { createAudio } from '../audio/engine.js';
import '../audio/extra.js';
import { openInfo } from './info.js';
import { DEMO_BALANCE } from '../config.js';

const VW = 240;
const SAVE_VERSION = 5;   // bump whenever levels or the run's shape change, so old saves are not loaded into new maps
let VH = 150;
// UI palette (art-direction.md §3.1)
export const PAL = {
  INK: '#07040b', PANEL: '#150e20', PANEL_HI: '#2c2044', PANEL_LO: '#0d0814', BRASS: ['#3a2410', '#7a4a1a', '#c8862a', '#ffc23a', '#fff0a0'],
  TEXT: '#f3e6c9', DIM: '#9a8cc0', BLOOD: '#e8242e', BLOOD_D: '#6a0c14', WARD: '#5ab0ff', ARCANE: '#b45aff', ACID: '#9cff5a', LED: '#ff3a1a', LED_BG: '#1a0604',
};
const { INK, PANEL, PANEL_HI, PANEL_LO, BRASS, TEXT, DIM, BLOOD, WARD, ARCANE, ACID, LED, LED_BG } = PAL;
const GOLD = BRASS[3];
const KIND_COL = { blade: '#e8f0ff', shot: '#ffc23a', scatter: '#ff8a1a', heavy: '#ff3a1a', magic: ARCANE };
const ROLE_COL = r => ROLE_EYE[r || 'plain'] || ROLE_EYE.plain;
const ROLE_ICON = { ranged: 'ranged', fast: 'fast', heal: 'heal', tank: 'tank', phase: 'phase', summon: 'summon' };
const WEAPON_SFX = { sabre: 'sabre', revolver: 'revolver', shotgun: 'coachgun', rifle: 'rifle' };
const CELL_W = 34, CELL_H = 30, REEL_GAP = 2, W5 = 5 * CELL_W + 4 * REEL_GAP, X0 = (VW - W5) >> 1;
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmtK = n => (n >= 100000 ? Math.round(n / 1000) + 'K' : n >= 10000 ? (n / 1000).toFixed(1).replace('.0', '') + 'K' : String(Math.round(n)));
let pace = 1;      // below 1 while a crowd takes its turn, so six enemies do not take three times as long as two
const wait = ms => new Promise(r => setTimeout(r, ms * pace));
const paceFor = ev => { const n = ev.filter(e => e.type === 'enemyAtk' || e.type === 'enemyHeal' || e.type === 'hurt').length; return n <= 2 ? 1 : Math.max(0.45, 2.4 / n); };
const ease = t => 1 - (1 - t) * (1 - t);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ename = e => (e.elite ? ELITES[e.elite].name + ' ' : '') + ENEMIES[e.type].name;

export function startApp() {
  const out = document.getElementById('game');
  const P = createPresenter(out);
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  let H = 440;

  initText();
  const artT0 = performance.now();   // [gfx] start-up art budget: <= 600 ms
  const SYM = Object.fromEntries(Object.entries(buildSymbols()).map(([k, v]) => [k, toCanvas(v)]));
  const SPR = buildSprites(); setSpriteHeights(SPR);
  const FPW = buildFirstPerson();   // [gfx] first-person weapons
  const SKY = skyPanorama();
  const PFX = createParticles();   // [gfx] world particles and dynamic lights
  const FX = createFx();           // screen-space particles and tracers
  const PERF = /[?&]perf/.test(location.search);
  window.__gfxStartup = { art: performance.now() - artT0 };
  let view = createView(VW, VH), vimg = new ImageData(VW, VH), v32 = new Uint32Array(vimg.data.buffer);
  const audio = createAudio();
  const grng = gameRng();

  // ------------------------------------------------------------------------------------------------ persistent state
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('oahunter.' + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('oahunter.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  let wallet = store.get('wallet') || S.newWallet(DEMO_BALANCE);
  const settings = Object.assign({ sound: true, music: 0.5, crt: true }, store.get('settings') || {});
  let run = null, scene = 'title';
  const saveWallet = () => store.set('wallet', wallet);
  const saveRound = pend => store.set('round', pend ? { v: SAVE_VERSION, pend } : null);
  function saveRun() {
    if (!run || !run.level) return store.set('run', null);
    const L = run.level;
    store.set('run', { ...run, v: SAVE_VERSION, level: null, L: { player: L.player, enemies: L.enemies.map(e => ({ ...e, fx: undefined })), chests: L.chests, pickups: L.pickups, doors: L.doors, keys: L.keys, seen: Array.from(L.seen).join(''), rng: L.rng } });
  }
  function loadRun() {
    const s = store.get('run'); if (!s || s.over || s.v !== SAVE_VERSION) return null;   // a run from another version: start afresh
    const r = { ...s }; delete r.L;
    G.enterRealm(r);
    const L = r.level, p = s.L.player;
    if (s.L.seen.length !== L.w * L.h || !p || p.x < 0 || p.y < 0 || p.x >= L.w || p.y >= L.h || L.tiles[p.y * L.w + p.x] === T.WALL) return null;
    Object.assign(L, { player: s.L.player, enemies: s.L.enemies, chests: s.L.chests, pickups: s.L.pickups, doors: s.L.doors, keys: s.L.keys, rng: s.L.rng });
    L.seen = Uint8Array.from(s.L.seen.split(''), Number); r.ward = s.ward;
    return r;
  }
  try { run = loadRun(); } catch { run = null; }
  if (!run) { store.set('run', null); const pr = store.get('round'); if (pr && !(pr.free)) saveRound(null); }

  // ------------------------------------------------------------------------------------------------ realm graphics
  let RG = null;
  const doorShown = {};
  function setupRealm() {
    const L = run.level, realm = L.realm;
    RG = buildRealmGfx(L, realm.id, SPR); PFX.setRealm(RG, realm.id);   // [gfx] textures, look, light maps, stains
    for (const k in doorShown) delete doorShown[k];
    for (const k in L.doors) doorShown[k] = L.doors[k];
    cam.x = L.player.x + 0.5; cam.y = L.player.y + 0.5; cam.base = cam.ang = L.player.dir * Math.PI / 2; cam.ta = cam.base; cam.look = 0; cam.t = 1;
    anim.clear();
    hpGhost = run.hp;
  }

  // ------------------------------------------------------------------------------------------------ animation state
  const cam = { x: 0, y: 0, ang: 0, ta: 0, fx: 0, fy: 0, t: 1, bob: 0, ts: 0, as: 0 };
  const anim = new Map();      // enemy id -> { x, y, hurt, atk, die, wake, heal }
  const floats = [];           // { wx, wy | hud, text, col, style, preset, scale, t, jx }
  let ticker = null;           // { text, col, t }
  const fx = { shake: 0, flash: 0, crt: 0, aberr: 0, red: 0, green: 0, purple: 0, recoil: 0, swing: 0, banner: null, bannerT: 0, bannerStyle: 'gold',
    edge: { l: 0, r: 0, f: 0 }, hpShake: 0, tier: null, tierT: 0, roomClear: 0, lampChase: 0 };
  let busy = false, queued = null, bigMap = false, magicOpen = false, enemyRects = [], now = performance.now(), held = null;
  let hpGhost = 60, hpGhostHold = 0, hitstopUntil = 0, animNow = now, critHit = false, wakeBatch = 0, iris = null;
  const say = (t, col = TEXT) => { ticker = { text: t, col, t: now }; };
  const sfx = (n, o) => audio.play(n, o);

  // slot display
  const reels = Array.from({ length: 5 }, (_, c) => ({ pos: wallet.stops[c], spinning: false, stopAt: 0, bounce: 0, flash: 0, tease: false }));
  let hiddenWin = 0, shownGrid = null, wins = [], winFlash = 0, rowHits = [], hold = null, winShown = 0, winTarget = 0, roundTag = '', lastRes = null;
  let spinH = null, nearH = null, lastCount = 0, countRate = 1, cellFlash = [0, 0, 0, 0, 0];
  let SW = null;               // the strike window: { pend, prev, offers, reels, mode, resolve, coin, respinReel, gl, best }

  // ------------------------------------------------------------------------------------------------ layout
  function layout() {
    const r = out.getBoundingClientRect();
    H = clamp(Math.round(VW * r.height / Math.max(1, r.width)), 400, 520);
    if (cv.height !== H) { cv.width = VW; cv.height = H; }
    const vh = clamp(H - 253, 150, 224);
    if (vh !== VH) { VH = vh; view = createView(VW, VH); vimg = new ImageData(VW, VH); v32 = new Uint32Array(vimg.data.buffer); }
    P.resize(VW, H);
  }
  /** Bands: view 0..VH, status VH..VH+16, (marquee), cabinet frame, reels, LED row, controls <= 128 px. */
  const Lay = () => {
    const cabY = VH + 16, extra = H - (VH + 16 + 112 + 128 + 3), marq = extra >= 14 ? Math.min(48, extra) : 0;
    const frameY = cabY + marq, slotY = frameY + 5, ledY = slotY + CELL_H * 3 + 3, ctrlY = ledY + 14;
    return { cabY, marq, frameY, slotY, slotH: CELL_H * 3, ledY, ctrlY, ctrlH: H - ctrlY - 3 };
  };
  const reelX = c => X0 + c * (CELL_W + REEL_GAP);

  // ------------------------------------------------------------------------------------------------ buttons
  let btns = [];
  const hitTest = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
  /** o: { enabled, hot (BLOOD), tone: 'gold'|'arcane'|'bone'|'blood', icon(cx, cy, col), sub, badge, display, pulse, repeat } */
  const button = (x, y, w, h, label, fn, o = {}) => {
    const on = o.enabled !== false, down = held && on && hitTest(held, { x, y, w, h });
    const tone = o.hot ? 'blood' : o.tone;
    const TONES = { blood: ['#e8242e', '#ff8a6a', '#6a0c14'], gold: ['#a8701e', '#ffc23a', '#3a2410'], arcane: ['#6a2aa8', '#c88aff', '#20083a'], bone: ['#8a7a5a', '#e8dcb8', '#2a2018'] };
    let face = PANEL_HI, hi = '#4a3a6e', lo = PANEL_LO;
    if (tone && on) [face, hi, lo] = TONES[tone];
    if (!on) { face = '#1a1326'; hi = '#241c34'; lo = PANEL_LO; }
    const dy = down ? 1 : 0;
    ctx.fillStyle = INK; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = down ? lo : hi; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = down ? hi : lo; ctx.fillRect(x + 2, y + 2, w - 2, h - 2);
    ctx.fillStyle = face; ctx.fillRect(x + 2, y + 2 + dy, w - 4, h - 4);
    if (on && o.pulse) { ctx.globalAlpha = (Math.sin(now / 106) * 0.5 + 0.5) * 0.14; ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 2, y + 2 + dy, w - 4, h - 4); ctx.globalAlpha = 1; }
    if (down) { ctx.globalAlpha = 0.1; ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 2, y + 2 + dy, w - 4, h - 4); ctx.globalAlpha = 1; }
    const col = on ? (tone ? '#fff6e0' : TEXT) : '#4a4060';
    let cy = y + h / 2 + dy;
    if (o.icon) { o.icon(x + w / 2, cy - (label ? 8 : 0), col, on); cy += 12; }
    if (label) {
      const lines = String(label).split('\n');
      if (o.display && on) {
        const sc = o.display, lh = 7 * sc + 3, y0 = cy - (lines.length * lh) / 2 - (o.sub ? 5 : 0) + 1;
        lines.forEach((ln, i) => text(ctx, ln, x + w / 2, y0 + i * lh, col, { align: 'center', style: 'display', scale: sc, preset: o.preset || 'bone' }));
        if (o.sub) text(ctx, o.sub, x + w / 2, y0 + lines.length * lh + 2, '#ffffff', { align: 'center', style: 'outline' });
      } else {
        const lh = 9, y0 = cy - lines.length * lh / 2 + 1 - (o.sub ? 4 : 0);
        lines.forEach((ln, i) => text(ctx, ln, x + w / 2, y0 + i * lh, o.icon ? (on ? DIM : col) : col, { align: 'center', style: o.icon ? 'body' : 'outline' }));
        if (o.sub) led(o.sub, x + w / 2, y0 + lines.length * lh + 1, 'center', on);
      }
    } else if (o.sub) led(o.sub, x + w / 2, cy + 2, 'center', on);
    if (o.badge !== undefined) text(ctx, String(o.badge), x + w - 4, y + 4, on ? GOLD : '#4a4060', { align: 'right', style: 'outline' });
    btns.push({ x, y, w, h, fn, on, repeat: o.repeat });
  };
  /** LED digits: the font in LED red with a 1-px glow. */
  function led(s, x, y, align = 'left', on = true, col = LED) {
    if (!on) { text(ctx, s, x, y, '#3a1a14', { align, shadow: null }); return; }
    const w = textWidth(s);
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    ctx.globalAlpha = 0.35; text(ctx, s, x0 - 1, y, col, { shadow: null }); text(ctx, s, x0 + 1, y, col, { shadow: null }); ctx.globalAlpha = 1;
    text(ctx, s, x0, y, '#ffd0a0', { shadow: null });
    ctx.globalAlpha = 0.55; text(ctx, s, x0, y, col, { shadow: null }); ctx.globalAlpha = 1;
  }
  const arrow = (dir, size = 5) => (cx, cy, col) => {
    ctx.fillStyle = INK; tri(cx + 1, cy + 1, dir, size); ctx.fillStyle = col; tri(cx, cy, dir, size);
  };
  function tri(cx, cy, dir, size) {
    ctx.beginPath();
    const p = [[size, 0], [-size, -size], [-size, size]], a = dir * Math.PI / 2;
    p.forEach(([px, py], i) => { const x = cx + px * Math.cos(a) - py * Math.sin(a), y = cy + px * Math.sin(a) + py * Math.cos(a); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.fill();
  }
  const turnIcon = d => (cx, cy, col) => {
    for (const [c, o] of [[INK, 1], [col, 0]]) {
      ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx + o, cy + 3 + o, 9, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = c; ctx.beginPath(); const x = cx + (d < 0 ? -9 : 9) + o, y = cy + 3 + o; ctx.moveTo(x - 5, y - 1); ctx.lineTo(x + 5, y - 1); ctx.lineTo(x, y + 6); ctx.fill();
    }
  };

  // ------------------------------------------------------------------------------------------------ input
  const toVirtual = e => { const r = out.getBoundingClientRect(), k = out.width / r.width, v = P.view; return { x: ((e.clientX - r.left) * k - v.x) / v.w * VW, y: ((e.clientY - r.top) * k - v.y) / v.h * H }; };
  let repeatTimer = null;
  out.addEventListener('pointerdown', e => {
    e.preventDefault(); audio.unlock();
    const p = toVirtual(e); held = p;
    if (scene !== 'play') return tapScene();
    if (fx.tier && now - fx.tierT > 300) { fx.tierT = Math.min(fx.tierT, now - 2400); winShown = winTarget; }   // a tap skips the big-win show
    const b = btns.slice().reverse().find(b => hitTest(p, b));
    if (b && b.on) {
      b.fn();
      if (b.repeat) { clearInterval(repeatTimer); repeatTimer = setInterval(() => { if (held) b.fn(); }, 230); }
    } else if (!b && p.y < VH) tapView(p);
  });
  const release = () => { held = null; clearInterval(repeatTimer); };
  out.addEventListener('pointerup', release); out.addEventListener('pointercancel', release); out.addEventListener('pointerleave', release);
  window.addEventListener('keydown', e => {
    if (document.querySelector('.overlay:not([hidden])')) return;
    audio.unlock();
    if (scene !== 'play') { if (e.key === 'Enter' || e.key === ' ') tapScene(); return; }
    const k = e.key.toLowerCase();
    if (SW) {
      const wmap = { ' ': () => act('action'), enter: () => act('action'), g: () => openGamble(), c: () => collectGamble(),
        r: () => pickGamble('sign'), s: () => pickGamble('sign'), b: () => pickGamble('skull'), k: () => pickGamble('skull') };
      for (let i = 1; i <= 5; i++) wmap[String(i)] = () => doRespin(i - 1);
      if (wmap[k]) { e.preventDefault(); wmap[k](); return; }
    }
    const map = {
      arrowup: () => act('fwd'), w: () => act('fwd'), arrowdown: () => act('back'), s: () => act('back'),
      arrowleft: () => act('left'), q: () => act('left'), arrowright: () => act('right'), e: () => act('right'),
      a: () => act('sleft'), d: () => act('sright'), ' ': () => act('action'), enter: () => act('action'),
      h: () => act('medkit'), f: () => { magicOpen = !magicOpen; }, r: () => act('weapon'), t: () => act('target'), tab: () => act('target'), m: () => { bigMap = !bigMap; },
      1: () => act('spell:banish'), 2: () => act('spell:flame'), 3: () => act('spell:leech'), 4: () => act('spell:dread'),
      '+': () => bet(1), '=': () => bet(1), '-': () => bet(-1),
    };
    if (map[k]) { e.preventDefault(); map[k](); }
  });

  function tapScene() {
    if (scene === 'title') {
      if (!audio.ready) audio.unlock();
      sfx('power');
      if (!run) { run = G.newRun((Date.now() ^ (grng.u32() & 0xffff)) >>> 0); G.enterRealm(run); scene = 'intro'; screens.enterIntro(now); }
      else scene = 'play';
      setupRealm(); saveRun();
      if (scene === 'play') { enterPlayAudio(false); resumeRound(); }
    } else if (scene === 'intro') {
      if (screens.introLeaving(now)) return;
      sfx('select'); screens.leaveIntro(now, () => { scene = 'play'; iris = now; say(run.level.realm.name, GOLD); enterPlayAudio(true); });
    } else if ((scene === 'dead' || scene === 'won') && screens.endReady(now)) { run = null; store.set('run', null); scene = 'title'; if (audio.ready) audio.title(); }
  }
  function enterPlayAudio(enter) {
    if (!audio.ready) return;
    audio.realm(run.level.realm.id, enter ? { stinger: 'enter' } : {});
    const boss = run.level.enemies.find(e => ENEMIES[e.type].boss);
    audio.boss(!!(boss && boss.awake && !boss.dead), { stinger: false });
  }

  // ------------------------------------------------------------------------------------------------ actions
  function bet(d) {
    if (busy || S.inFreeSpins(wallet)) return;
    const i = M.BET_LEVELS.indexOf(wallet.bet), j = clamp(i + d, 0, M.BET_LEVELS.length - 1);
    if (S.setBet(wallet, M.BET_LEVELS[j])) { sfx('click', { rate: 0.9 + 0.05 * j }); saveWallet(); }
  }
  const MOVES = ['fwd', 'back', 'left', 'right', 'sleft', 'sright'];
  function act(a) {
    if (scene !== 'play' || run.over) return;
    if (SW) {                                        // in the strike window: any action takes the strike first
      if (SW.mode === 'gamble' && a === 'action') return;
      if (SW.mode !== 'choose') return;
      if (a === 'target' || a === 'weapon') { sfx('error'); say('The strike is ready: take it, respin or gamble.', DIM); return; }
      takeStrike(a === 'action' ? null : a);
      return;
    }
    if (busy || cam.t < 1) { if (MOVES.includes(a)) queued = a; return; }
    const L = run.level;
    if (a === 'left' || a === 'right') { G.turn(run, a === 'left' ? -1 : 1); cam.ta += (a === 'left' ? -1 : 1) * Math.PI / 2; cam.ts = now; cam.as = cam.base; sfx('turn'); return; }
    if (['fwd', 'back', 'sleft', 'sright'].includes(a)) {
      const rel = { fwd: 0, sright: 1, back: 2, sleft: 3 }[a], fx0 = L.player.x, fy0 = L.player.y;
      const r = G.step(run, rel);
      if (L.player.x !== fx0 || L.player.y !== fy0) { cam.fx = cam.x; cam.fy = cam.y; cam.t = 0; audio.step(); }
      return runEvents(r.ev);
    }
    if (a === 'medkit') { const r = G.useMedkit(run); if (!r.blocked) sfx('medkit'); return runEvents(r.ev); }
    if (a.startsWith('spell:')) { magicOpen = false; const k = a.slice(6), r = G.castSpell(run, k); if (!r.blocked) sfx(k); return runEvents(r.ev); }
    if (a === 'target') { const t = G.cycleTarget(run); if (t) { sfx('click2'); targetNote(t); } else { sfx('outOfRange'); say('Nothing in sight to aim at.', DIM); } return; }
    if (a === 'weapon') { const w = G.cycleWeapon(run); sfx('click2'); const W = WEAPONS[w]; say(`${W.name}: reach ${W.range}${W.ammo ? ', ' + G.ammoOf(run) + ' ' + AMMO_NAMES[W.ammo] : ''}.`, DIM); fx.swing = 0.01; return; }
    if (a === 'action') {
      const c = G.chestAhead(run);
      if (c) return spinRound('chest', null, c);
      const sel = L.enemies.find(e => e.id === run.target && !e.dead);
      if (sel && G.inView(L, sel, 12) && !G.targets(run).includes(sel)) { sfx('outOfRange'); say(`The ${ENEMIES[sel.type].name.toLowerCase()} is out of reach of the ${WEAPONS[run.weapon].name.toLowerCase()}.`, DIM); return; }
      const t = G.attackTarget(run);
      if (t.enemy) return spinRound('attack', t.enemy, null);
      sfx(G.ammoOf(run) <= 0 ? 'dryfire' : 'outOfRange'); say(t.why, DIM);
    }
  }

  function tapView(p) {
    if (magicOpen) { magicOpen = false; return; }
    const hit = enemyRects.filter(r => p.x >= r.x0 - 3 && p.x <= r.x1 + 3 && p.y >= r.y0 - 3 && p.y <= r.y1 + 3).sort((a, b) => a.ty - b.ty)[0];
    if (!hit || busy) return;
    G.setTarget(run, hit.e); sfx('click2'); targetNote(hit.e);
  }
  let targetT = 0;
  function targetNote(e) {
    const inReach = G.targets(run).includes(e); targetT = now;
    say(`Target: ${ename(e)}${inReach ? '' : ' (out of reach)'}.`, inReach ? TEXT : DIM);
  }

  async function runEvents(ev) {
    busy = true; wakeBatch = 0;
    pace = paceFor(ev); for (const e of ev) await playEvent(e);
    pace = 1; busy = false;
    afterTurn();
  }
  function afterTurn() {
    saveRun();
    if (run.over && !run.won) { setTimeout(() => { scene = 'dead'; screens.enterEnd(now, false); }, 900); return; }
    if (queued) { const q = queued; queued = null; act(q); }
  }

  // ------------------------------------------------------------------------------------------------ events
  const voice = (e, k, o = {}) => sfx(`v_${e.type}_${k}`, { rate: 1 + (e.id % 5) * 0.03, ...o });
  function rectOf(e) { return enemyRects.find(r => r.e === e) || null; }
  function enemyScreen(e) {
    const r = rectOf(e); if (r) return { x: r.cx, y: r.y0 + (r.y1 - r.y0) * 0.35 };
    const a = A(e), p = proj(a.x, a.y, 0.5); return p && p.x > -20 && p.x < VW + 20 ? { x: p.x, y: p.y } : null;
  }
  function hurtFloat(e, n, mod, crit) {
    const jx = (Math.random() - 0.5) * 8;
    if (crit) floats.push({ wx: A(e).x, wy: A(e).y, text: 'CRIT ' + n, style: 'display', preset: 'arcane', scale: 3, t: now, jx });
    else if (mod === 'weak') floats.push({ wx: A(e).x, wy: A(e).y, text: n + ' ×2', style: 'display', preset: 'gold', scale: 2, t: now, jx });
    else if (mod === 'resist') floats.push({ wx: A(e).x, wy: A(e).y, text: String(n), col: '#8890a8', style: 'outline', scale: 1, t: now, jx });
    else floats.push({ wx: A(e).x, wy: A(e).y, text: String(n), col: '#fff0c0', style: 'outline', scale: 2, t: now, jx });
  }
  const floatAt = (e, t, col, o = {}) => floats.push({ wx: A(e).x, wy: A(e).y, text: t, col, style: 'outline', scale: 1, t: now, jx: 0, ...o });
  const floatHud = (t, col, o = {}) => floats.push({ hud: true, text: t, col, style: 'outline', scale: 2, t: now, jx: 0, ...o });
  function banner(t, style = 'gold', ms = 1600) { fx.banner = t; fx.bannerT = now; fx.bannerStyle = style; fx.bannerMs = ms; }
  function edgeFrom(e) {
    const a = A(e), dx = a.x - cam.x, dy = a.y - cam.y, fwd = dx * Math.cos(cam.ang) + dy * Math.sin(cam.ang), side = -dx * Math.sin(cam.ang) + dy * Math.cos(cam.ang);
    const ang = Math.atan2(side, fwd);
    if (Math.abs(ang) < 0.6) fx.edge.f = 1; else if (ang > 0) fx.edge.r = 1; else fx.edge.l = 1;
  }

  async function playEvent(e) {
    const L = run.level;
    gfxEvent(e, { PFX, A, cam, run, ENEMIES, WEAPONS, fx });   // [gfx] particles and lights for this event
    switch (e.type) {
      case 'msg': say(e.text, DIM); break;
      case 'sfx': sfx(e.name === 'error' ? 'locked' : e.name); break;
      case 'bump': sfx('bump'); fx.shake = Math.max(fx.shake, 1.5); break;
      case 'move': break;
      case 'door': { if (e.enemy) { const d = Math.hypot(e.x + 0.5 - cam.x, e.y + 0.5 - cam.y); sfx('door', { vol: clamp(1.2 - d / 10, 0.25, 1) }); if (d < 6) say(`A door creaks: ${ename(e.enemy).toLowerCase()} comes through.`, '#ffb060'); const k = e.y * L.w + e.x; doorShown[k] = doorShown[k] || 0.001; break; } sfx('door'); const k = e.y * L.w + e.x; doorShown[k] = 0.001; if (G.tileAt(L, e.x, e.y) !== T.DOOR) sfx('unlock', { delay: 0.12 }); await wait(160); break; }
      case 'loot': {
        say(e.text, ACID);
        const t = e.text.toLowerCase();
        sfx(e.sfx === 'curse' ? 'pageGet' : e.sfx === 'heal' ? 'heal' : t.includes('shell') ? 'shells' : /round|cartridge/.test(t) ? 'ammo' : e.loot && Object.values(e.loot).some(Boolean) ? 'sparkle' : 'coin');
        if (e.loot && Object.values(e.loot).reduce((a, b) => a + b, 0) >= 6) sfx('sparkle', { delay: 0.15 });
        floatHud(e.text.replace(/^Found /, '').replace(/\.$/, '').slice(0, 30), ACID, { scale: 1 });
        await wait(260); break;
      }
      case 'key': say(e.text, GOLD); sfx('keyGet'); audio.stinger('key'); banner(KEY_NAMES[e.key].toUpperCase(), 'gold', 1400); FX.burst(VW / 2, VH / 2, { n: 18, cols: [GOLD, BRASS[4], BRASS[2]], speed: 90, up: 40, coin: true, life: 1 }); await wait(500); break;
      case 'weapon': say(e.text, GOLD); sfx('winBig'); sfx(WEAPON_SFX[run.weapon] || 'revolver', { vol: 0.5, delay: 0.3 }); banner(WEAPONS[run.weapon].name.toUpperCase(), 'gold', 1600); fx.crt = 0.4; await wait(600); break;
      case 'heal': fx.green = 1; sfx('heal'); floatHud('+' + e.n, ACID); break;
      case 'wake': {
        const a = A(e.enemy), D = ENEMIES[e.enemy.type]; a.wake = 1;
        if (D.boss) { say(`${D.name} awakens.`, BLOOD); audio.boss(true); voice(e.enemy, 'wake'); banner(D.name.toUpperCase(), 'blood', 1800); fx.crt = 0.5; fx.aberr = 1; }
        else { if (wakeBatch === 0) audio.stinger('wake'); if (wakeBatch < 2) voice(e.enemy, 'wake', { delay: wakeBatch * 0.18 }); }
        wakeBatch++;
        break;
      }
      case 'stunned': floatAt(e.enemy, 'STUNNED', '#c8a0ff'); break;
      case 'spell': fx.purple = 1; fx.crt = 0.25; say(e.text, '#c8a0ff'); await wait(300); break;
      case 'enemyHeal': { A(e.ally).heal = 1; floatAt(e.ally, '+' + e.n, ACID, { scale: 2 }); sfx('enemyHeal'); say(`${ename(e.enemy)} mends the ${ENEMIES[e.ally.type].name.toLowerCase()}.`, '#c8a0ff'); healLink = { a: e.enemy, b: e.ally, t: now }; await wait(260); break; }
      case 'summon': { const a = A(e.minion); a.die = 0; say(e.text, BLOOD); sfx(`v_${e.enemy.type}_summon`); sfx('summon', { delay: 0.2 }); fx.purple = 0.6; await wait(350); break; }
      case 'hurt': {
        const a = A(e.enemy); a.hurt = 1; hitstopUntil = now + 66;
        const crit = critHit && !e.spill && !e.pierce && !e.burst && !e.slam && !e.riposte;
        hurtFloat(e.enemy, e.n, e.mod, crit && e.n > 0);
        if (e.n <= 0) sfx('miss');
        else if (e.mod === 'weak') sfx('hitWeak'); else if (e.mod === 'resist') sfx('hitResist'); else sfx('hit');
        if (crit && e.n > 0) { sfx('crit'); fx.crt = Math.max(fx.crt, 0.35); fx.aberr = 1; }
        if (!e.enemy.dead && e.n > 0) voice(e.enemy, 'hurt', { delay: 0.05 });
        fx.shake = Math.max(fx.shake, crit ? 4 : e.mod === 'weak' ? 2 : e.mod === 'resist' ? 0 : 1);
        if (e.warded) floatAt(e.enemy, 'WARD', WARD, { dy: -10 });
        await wait(110); break;
      }
      case 'miss': floatAt(e.enemy, 'MISS', DIM, { scale: 2 }); sfx('miss'); break;
      case 'kill': {
        const a = A(e.enemy), D = ENEMIES[e.enemy.type]; a.die = 0.001; a.eyesT = now;
        say(e.text, GOLD); voice(e.enemy, 'death');
        const sp = enemyScreen(e.enemy);
        if (sp) FX.burst(sp.x, sp.y, { n: 20, cols: ['#ff3a1a', '#8e1a22', RG.look.ichor || '#6aff3a', '#c43a32'], speed: 80, up: 50, g: 260, floor: Math.min(VH - 4, sp.y + 40), life: 0.7, size: 3 });
        if (D.boss) { audio.boss(false); fx.crt = 0.8; fx.aberr = 1.5; banner('GUARDIAN SLAIN', 'gold', 2000); }
        else if (!L.enemies.some(o => !o.dead && o.awake && G.reach(o, L.player) <= 9)) { fx.roomClear = now; audio.stinger('clear'); fx.flash = Math.max(fx.flash, 0.12); }
        await wait(280); break;
      }
      case 'enemyAtk': {
        bigMap = magicOpen = false;                       // nobody reads a map while being clawed
        const a = A(e.enemy), D = ENEMIES[e.enemy.type]; a.atk = 1;
        voice(e.enemy, 'attack');
        if (e.ranged && e.enemy.type !== 'cultist') sfx('revolver', { rate: 0.8, vol: 0.6 });
        await wait(e.ranged ? 120 : 160);
        if (!e.hit) { sfx('miss'); floatAt(e.enemy, e.smash || e.charge ? 'DODGED' : 'MISS', DIM, { scale: 2 }); say(`${ename(e.enemy)} ${e.charge ? 'charges past you' : e.smash ? 'smashes empty floor' : 'misses'}.`, DIM); }
        else {
          if (e.blocked) sfx('block'); else if (e.warded) sfx('ward');
          if (e.dmg) { sfx('hurt'); edgeFrom(e.enemy); fx.shake = Math.max(fx.shake, 2 + e.dmg * 0.25); fx.hpShake = now; hpGhostHold = now + 300; floatHud('-' + e.dmg, BLOOD); if (e.dmg >= 10) { fx.crt = 0.25; fx.aberr = 1; } }
          const parts = [];
          if (e.blocked) parts.push(`${e.blocked} blocked`); if (e.warded) parts.push(`${e.warded} warded`);
          say(`${ename(e.enemy)} ${e.lunge ? 'lunges' : e.smash ? 'smashes' : e.charge ? 'charges' : e.ranged ? 'fires' : 'hits'} for ${e.dmg}${parts.length ? ' (' + parts.join(', ') + ')' : ''}.`, e.dmg ? BLOOD : DIM);
          if (!e.dmg && (e.blocked || e.warded)) floatHud('BLOCK', WARD);
        }
        await wait(240); break;
      }
      case 'aimLost': floatAt(e.enemy, 'LOST AIM', DIM); sfx('click2', { rate: 0.7 }); break;
      case 'knockback': {
        fx.shake = Math.max(fx.shake, 2);
        floatAt(e.enemy, e.to ? 'KNOCKBACK' : 'SLAM', e.to ? '#ffc080' : '#ff8a1a', { dy: -12 });
        if (!e.to) sfx('heavy');
        await wait(120); break;
      }
      case 'pierce': { const a = enemyScreen(e.from), b = enemyScreen(e.enemy); if (a && b) FX.tracer(a.x, a.y, b.x, b.y, '#ffffff', 0.1); floatAt(e.enemy, 'PIERCE', '#ffe0a0', { dy: -12 }); await wait(90); break; }
      case 'spill': { const a = enemyScreen(e.from), b = enemyScreen(e.enemy); if (a && b) FX.tracer(a.x, a.y, b.x, b.y, ARCANE, 0.14); floatAt(e.enemy, 'SPILL', '#d8a0ff', { dy: -12 }); await wait(120); break; }
      case 'riposte': sfx('block'); sfx('sabre', { delay: 0.08 }); fx.swing = 1; floatAt(e.enemy, 'RIPOSTE', '#e8f0ff', { dy: -12 }); await wait(160); break;
      case 'phase': say(e.text, BLOOD); banner('PHASE II', 'blood', 1800); audio.stinger('boss'); fx.crt = 0.6; fx.aberr = 1.5; fx.shake = 4; await wait(500); break;
      case 'charge': fx.shake = 5; fx.aberr = 1; await wait(120); break;
      case 'pulled': cam.fx = e.from[0] + 0.5; cam.fy = e.from[1] + 0.5; cam.t = 0; fx.shake = 4; fx.purple = 0.8; say('Something drags you through the dark!', BLOOD); sfx('v_waiter_attack'); await wait(260); break;
      case 'shroud': say(e.text, '#c8a0ff'); fx.purple = 1; sfx('curse'); floatAt(e.enemy, 'SHROUD', '#d8c8a0', { scale: 2 }); await wait(300); break;
      case 'teleport': { const a = A(e.enemy); PFX.spawn('smoke', a.x, a.y, { z: 0.5, n: 8, r: 0.3 }); a.x = e.to[0] + 0.5; a.y = e.to[1] + 0.5; PFX.spawn('smoke', a.x, a.y, { z: 0.5, n: 8, r: 0.3 }); sfx('curse', { rate: 1.3 }); await wait(160); break; }
      case 'burst': {
        const a = A(e.enemy); PFX.spawn('flame', a.x, a.y, { z: 0.3, n: 30, r: 0.9, col: 0xff2a3aff }); PFX.light(a.x, a.y, 4, [1.6, 0.3, 0.2], 500);
        fx.flash = Math.max(fx.flash, 0.3); fx.shake = 4; floatAt(e.enemy, 'BURST', BLOOD, { scale: 2 }); sfx('heavy');
        if (e.dmg) { fx.edge.f = 1; floatHud('-' + e.dmg, BLOOD); hpGhostHold = now + 300; fx.hpShake = now; sfx('hurt'); }
        await wait(260); break;
      }
      case 'steady': floatHud('STEADY +' + e.n, '#ffe0a0', { scale: 1 }); say(`A whiff. Steady: +${e.n} to your next strike.`, DIM); break;
      case 'ward': break;   // shown with the hurt it halved
      case 'noise': say(`The ${e.n >= 8 ? 'blast' : 'shot'} echoes. ${e.woke} stir in the dark.`, '#ffb060'); break;
      case 'strike': critHit = !!(e.fx && e.fx.crit > 1); break;
      case 'death': say('You have died.', BLOOD); audio.stinger('death'); fx.crt = 0.6; break;
      case 'exit': {
        audio.stinger('realm'); busy = true; fx.crt = 1; await wait(700);
        if (!G.nextRealm(run)) { scene = 'won'; run.won = true; audio.stinger('victory'); screens.enterEnd(now, true); saveRun(); break; }
        setupRealm(); scene = 'intro'; screens.enterIntro(now); saveRun(); break;
      }
    }
  }
  let healLink = null;
  const A = e => { let a = anim.get(e.id); if (!a) { a = { x: e.x + 0.5, y: e.y + 0.5, hurt: 0, atk: 0, die: e.dead ? 1 : 0, wake: 0, heal: 0 }; anim.set(e.id, a); } return a; };

  // ------------------------------------------------------------------------------------------------ spins
  async function spinRound(mode, target, chest) {
    if (!S.inFreeSpins(wallet) && !S.canAfford(wallet, wallet.bet)) { sfx('error'); say('Not enough credits. Lower the bet or refill.', BLOOD); return; }
    busy = true; wakeBatch = 0;
    let tgt = target, first = true;
    roundTag = mode;
    do {
      if (mode === 'attack' && S.inFreeSpins(wallet)) tgt = G.freeSpinTarget(run, tgt);
      const res = S.playSpin(wallet, grng);
      if (!res) break;
      saveWallet();
      let pend = beginStrike(run, res, { mode, target: tgt, chest, first });
      saveRound(pend);
      hiddenWin += res.win;
      if (res.kind !== 'free') { winShown = 0; winTarget = 0; }
      if (mode === 'chest') sfx('chest');
      await showSpin(res);
      hiddenWin -= res.win; winTarget = res.kind === 'free' ? winShown + res.win : res.win; if (res.win) countWin(res);
      if (res.freeAward) audio.freeSpins(true);
      const offers = windowOffers(wallet, pend);
      if (res.kind === 'spin' && !res.hold && !res.freeAward && (offers.respin || offers.gamble)) pend = await strikeWindow(pend);
      await commit(pend);
      first = false;
      if (S.inFreeSpins(wallet) && !run.over) { banner(`FREE SPIN ${wallet.free.played + 1} OF ${wallet.free.played + wallet.free.left}`, 'blood', 900); store.set('round', { free: true, mode, chest: chest ? [chest.x, chest.y] : null }); await wait(550); }
    } while (S.inFreeSpins(wallet) && !run.over);
    if (!S.inFreeSpins(wallet)) { audio.freeSpins(false); if (store.get('round')) saveRound(null); }
    roundTag = '';
    busy = false;
    afterTurn();
  }
  /** Take the strike: tracers from the reels, the weapon, then the events (and the enemies' turn). */
  async function commit(pend) {
    const L = run.level, tgt = pend.target === null ? null : L.enemies.find(e => e.id === pend.target && !e.dead) || null;
    if (pend.mode === 'attack') { focus = L_ENEMY(pend.target); focusUntil = now + 950; weaponFire(pend.weapon); }
    const out = applyStrike(run, pend);
    saveRound(S.inFreeSpins(wallet) ? null : null); saveRun();
    if (out.fx) {
      rowHits = out.fx.row.map(r => ({ c: r.c, text: r.dmg ? '+' + r.dmg : 'W' + r.block, col: r.dmg ? '#fff0c0' : '#9ad0ff' }));
      // the row strikes visibly: each cell flashes, then a tracer flies into the view
      const ts = tgt && enemyScreen(tgt), hpTo = { x: 34, y: VH + 7 };
      out.fx.row.forEach((r, i) => {
        cellFlash[r.c] = now + i * 40;
        const sx = reelX(r.c) + CELL_W / 2, sy = Lay().slotY + CELL_H * 1.5, sym = (shownGrid || [[], [], []])[1][r.c];
        if (r.block) FX.tracer(sx, sy, hpTo.x, hpTo.y, WARD, 0.14, i * 0.04);
        else if (ts) FX.tracer(sx, sy, ts.x + (Math.random() - 0.5) * 6, ts.y, sym === 'tome' ? ARCANE : GOLD, 0.14, i * 0.04);
      });
      if (out.fx.lineHeal > 0) FX.tracer(VW / 2, Lay().slotY + CELL_H * 1.5, hpTo.x, hpTo.y, ACID, 0.16, 0.05);
      if (ts && out.fx.lineDmg > 0) FX.tracer(VW / 2, Lay().slotY + CELL_H * 1.5, ts.x, ts.y, out.fx.lines.some(l => l.sym === 'tome') ? ARCANE : BRASS[4], 0.16, 0.06);
      if (out.fx.row.length || out.fx.lineDmg) await wait(150);
    } else rowHits = [];
    await runEventsInline(out.ev);
  }
  // the enemy just struck keeps the hunter's eye until the blow has been seen, even if it died
  let focus = null, focusUntil = 0;
  const L_ENEMY = id => (id === null ? null : run.level.enemies.find(e => e.id === id) || null);
  const focused = () => (focus && now < focusUntil && run.level.enemies.includes(focus) ? focus : null);
  async function runEventsInline(ev) { pace = paceFor(ev); for (const e of ev) await playEvent(e); pace = 1; }

  /** Finish a round the page was closed in the middle of: take a pending strike, then play out free spins. */
  function resumeRound() {
    const pr = store.get('round');
    if (pr && pr.pend && pr.v === SAVE_VERSION) {
      S.collect(wallet); wallet.respin = false; saveWallet(); saveRound(null);
      say('Taking your last strike.', GOLD);
      const out = applyStrike(run, pr.pend); saveRun();
      setTimeout(() => runEvents(out.ev), 300);
    } else if (pr && !pr.free) saveRound(null);
    if (S.inFreeSpins(wallet)) {
      const r = store.get('round') || { mode: 'attack' };
      say('Finishing your free spins.', GOLD);
      setTimeout(() => spinRound(r.mode || 'attack', null, r.chest ? G.chestAt(run.level, r.chest[0], r.chest[1]) : null), 900);
    }
  }

  function countWin(res) {
    const x = res.win / res.bet;
    sfx(x <= 1 ? 'coin' : x <= 3 ? 'winSmall' : x <= 10 ? 'winMed' : x <= 25 ? 'winBig' : 'jackpot', x <= 1 ? { vol: 0.6 } : undefined);
    const feature = res.hold && res.hold.full ? 'GRAND' : null;
    if (x >= 50 || feature) { fx.tier = { k: 3, label: feature || 'MONSTROUS WIN' }; fx.tierT = now; fx.crt = 1; fx.aberr = 2; }
    else if (x >= 15) { fx.tier = { k: 2, label: 'BIG WIN' }; fx.tierT = now; fx.shake = 2; fx.crt = 0.3; }
    else if (x >= 5) { fx.tier = { k: 1, label: 'WIN!' }; fx.tierT = now; }
    if (fx.tier && now - fx.tierT < 50) {
      const n = fx.tier.k === 1 ? 12 : 40, { slotY } = Lay();
      FX.burst(VW / 2, slotY + 40, { n, cols: [GOLD, BRASS[4], BRASS[2]], speed: 70, up: 140, g: 220, coin: true, life: fx.tier.k === 3 ? 2.2 : 1.4, spread: 1.6 });
    }
  }

  // reel animation
  async function showSpin(res, only = -1) {
    const o = res.outcome;
    lastRes = res; hold = null; wins = []; rowHits = [];
    shownGrid = null;
    const t0 = performance.now();
    const count = (sym, cols) => cols.reduce((a, c) => a + [0, 1, 2].filter(r => o.raw[r][c] === sym).length, 0);
    const tease = only < 0 && (count('moon', [0, 1, 2]) >= 2 || count('obol', [0, 1, 2]) >= 3);
    reels.forEach((r, c) => {
      if (only >= 0 && c !== only) { r.spinning = false; return; }
      r.spinning = true; r.target = o.stops[c]; r.tease = tease && c >= 3;
      r.stopAt = only >= 0 ? t0 + 620 : t0 + 420 + c * 140 + (r.tease ? (c - 2) * 420 : 0);
    });
    spinH = audio.loop('spinLoop', only >= 0 ? { rate: 1.2 } : undefined); nearH = null; nearPending = tease;
    fx.lampChase = now;
    while (reels.some(r => r.spinning)) await wait(16);
    await wait(90);
    shownGrid = o.raw;
    if (o.expanded.length) { await wait(120); sfx('wild'); shownGrid = o.grid; await wait(380); }
    else shownGrid = o.grid;
    if (o.scatters >= 3) sfx('scatter');
    wins = o.wins; winFlash = now;
    if (o.wins.some(w => w.sym === 'crown')) sfx('crit', { delay: 0.05 });
    if (res.hold) await showHold(res);
    if (res.freeAward) { sfx('freeSpins'); banner(`BLOOD MOON +${res.freeAward} FREE SPINS`, 'blood', 1600); fx.tier = { k: 3, label: 'BLOOD MOON' }; fx.tierT = now; fx.crt = 1; await wait(900); }
    await wait(o.wins.length ? 300 : 100);
  }
  let nearPending = false;
  function reelStopped(c) {
    const r = reels[c]; r.spinning = false; r.pos = r.target; r.bounce = 1; r.flash = now;
    const left = reels.filter(x => x.spinning).length;
    sfx('reelStop', { rate: 1 + c * 0.06 });
    if (spinH) { if (left) spinH.gain(1 - 0.2 * (5 - left)); else { spinH.stop(); spinH = null; } }
    if (nearPending && c === 2) { nearH = audio.loop('nearMiss'); nearPending = false; }
    if (!left && nearH) { nearH.stop(); nearH = null; }
  }
  async function showHold(res) {
    const h = res.hold, cells = h.cells.map(r => r.map(() => null));
    hold = { cells, total: 0, full: false, bet: res.bet };
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) if (h.start[r][c]) cells[r][c] = h.cells[r][c];
    audio.hold(true); banner('SILVER BULLETS! HOLD & SPIN', 'gold', 1400);
    await wait(900);
    let n = h.start.flat().filter(Boolean).length, resets = 0, left = 3;
    for (const st of h.steps) {
      await wait(450);
      if (st.landed.length) { for (const [r, c] of st.landed) { cells[r][c] = h.cells[r][c]; n++; audio.holdBullet(n); } if (left < 3) { resets++; audio.holdReset(resets); } left = 3; }
      else { left--; sfx('holdTick', { rate: 1 - 0.08 * (3 - left) }); }
    }
    hold.full = h.full; hold.total = h.total10 * res.bet / 10;
    if (h.full) sfx('jackpot');
    await wait(900);
    audio.hold(false);
    hold = null;
  }

  function weaponFire(w) {
    gfxEvent({ type: 'fire', weapon: w }, { PFX, A, cam, run, ENEMIES, WEAPONS, fx });   // [gfx]
    if (w === 'sabre') { fx.swing = 1; sfx('sabre'); }
    else { fx.recoil = 1; fx.flash = Math.max(fx.flash, 0.08); sfx(WEAPON_SFX[w] || 'revolver');
      if (w !== 'revolver') setTimeout(() => FX.burst(VW / 2 + 66, VH - 58, { n: w === 'shotgun' ? 2 : 1, cols: w === 'shotgun' ? ['#d83a2a', '#e0b040'] : ['#fff0a0'], speed: 46, up: 90, spread: 0.7, g: 340, floor: VH - 5, life: 0.9, size: 3 }), 190); }
  }

  // ------------------------------------------------------------------------------------------------ strike window
  function strikeWindow(pend) {
    return new Promise(resolve => {
      SW = { pend, mode: 'choose', resolve, coin: null, respinReel: -1, gl: null, opened: now, after: null };
      refreshWindow();
      if (SW && SW.offers.respin) sfx('respinOffer');
    });
  }
  function refreshWindow() {
    if (!SW) return;
    SW.prev = previewStrike(run, SW.pend);
    SW.offers = windowOffers(wallet, SW.pend);
    SW.reels = SW.offers.respin ? respinReels(run, SW.pend, wallet) : null;
    SW.best = SW.reels && SW.reels.some(r => r.killChance !== null) ? SW.reels.reduce((b, r) => (r.killChance > b.killChance ? r : b), SW.reels[0]).reel : -1;
    if (SW.best >= 0 && !(SW.reels[SW.best].killChance > 0)) {      // nothing can kill: point at the reel that adds the most damage
      const b = SW.reels.reduce((m, r) => (r.meanDmg > m.meanDmg ? r : m), SW.reels[0]);
      SW.best = b.meanDmg > ((SW.prev && SW.prev.targetDmg) || 0) + 1 ? b.reel : -1;
    }
    SW.cheap = SW.reels ? SW.reels.reduce((b, r) => (r.price < b.price ? r : b), SW.reels[0]).reel : -1;
    if (SW.mode === 'choose' && !SW.offers.respin && !SW.offers.gamble) { const s = SW; setTimeout(() => { if (SW === s && SW.mode === 'choose') takeStrike(null); }, 650); }
  }
  function takeStrike(after) {
    if (!SW || SW.mode !== 'choose') return;
    const r = SW.resolve, pend = SW.pend, hadWin = wallet.gamble || pend.lineMult !== 1;
    S.collect(wallet); wallet.respin = false; saveWallet();
    if (hadWin) sfx('collect');
    SW = null;
    if (after) queued = after;
    r(pend);
  }
  async function doRespin(reel) {
    if (!SW || SW.mode !== 'choose' || !SW.offers.respin) return;
    const price = S.respinPriceFor(wallet, reel);
    if (!S.canAfford(wallet, price)) { sfx('error'); say('Not enough credits for that respin.', BLOOD); return; }
    const res = S.playRespin(wallet, grng, reel);
    if (!res) { sfx('error'); return; }
    saveWallet();
    SW.pend = respinStrike(SW.pend, res); saveRound(SW.pend);
    SW.mode = 'respin'; SW.respinReel = reel; sfx('respinBuy');
    hiddenWin += res.win; winShown = 0; winTarget = 0;
    await showSpin(res, reel);
    hiddenWin -= res.win; winTarget = res.win; if (res.win) countWin(res);
    if (res.freeAward) audio.freeSpins(true);
    SW.mode = 'choose'; SW.respinReel = -1;
    refreshWindow();
  }
  function openGamble() {
    if (!SW || SW.mode !== 'choose' || !SW.offers.gamble) return;
    SW.mode = 'gamble'; sfx('menuOpen');
    SW.gl = audio.loop('gambleLoop'); audio.duck(0.3, 30);
  }
  function collectGamble() {
    if (!SW || SW.mode !== 'gamble') return;
    if (SW.gl) SW.gl.stop(); SW.gl = null; audio.unduck();
    SW.mode = 'choose'; sfx('click'); refreshWindow();
  }
  async function pickGamble(guess) {
    if (!SW || SW.mode !== 'gamble') return;
    const before = wallet.balance;
    const r = S.playGamble(wallet, grng, guess === 'sign' ? 'red' : 'black');
    if (!r) { sfx('error'); return; }
    saveWallet();
    SW.pend = gambleStrike(SW.pend, r.won); saveRound(SW.pend);
    hiddenWin = wallet.balance - before;              // keep the credit still until the coin lands
    if (SW.gl) SW.gl.stop(); SW.gl = null; audio.unduck();
    const face = r.card === 'red' ? 'sign' : 'skull';
    SW.mode = 'flip'; SW.coin = { t0: now, face, won: r.won, guess, done: false };
    sfx('click2');
    await wait(1250);
    SW.coin.done = true; SW.coin.t1 = now; hiddenWin = 0;
    const { slotY } = Lay();
    if (r.won) {
      sfx('gambleWin'); winTarget = r.stake * 2;
      FX.burst(VW / 2, slotY + 45, { n: 24, cols: [GOLD, BRASS[4], '#ffffff'], speed: 110, up: 30, g: 120, life: 0.9 });
      fx.crt = 0.3;
    } else {
      sfx('gambleLose'); winTarget = 0;
      FX.burst(VW / 2, slotY + 45, { n: 12, cols: ['#ff7a2a', '#ffd05a', '#6a0c14', '#e8242e'], speed: 50, up: 10, g: 200, life: 1.1, size: 3, floor: slotY + 88 });
    }
    await wait(900);
    if (!SW) return;
    SW.coin = null;
    SW.mode = r.won && r.again ? 'gamble' : 'choose';
    if (SW.mode === 'gamble') { SW.gl = audio.loop('gambleLoop'); audio.duck(0.3, 30); }
    refreshWindow();
  }

  // ------------------------------------------------------------------------------------------------ frame
  let last = performance.now();
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000); last = t; now = t;
    if (now >= hitstopUntil) animNow += dt * 1000;
    layout();
    btns = [];
    ctx.fillStyle = INK; ctx.fillRect(0, 0, VW, H);
    if (scene === 'title') screens.drawTitle(now, dt);
    else {
      update(dt); drawPlay();
      if (scene === 'intro') screens.drawIntro(now);
      if (scene === 'dead' || scene === 'won') screens.drawEnd(now, scene === 'won');
      if (iris) drawIris();
    }
    FX.update(dt);
    if (scene !== 'play' && scene !== 'intro') FX.draw(ctx);
    P.crt = settings.crt;
    const sh = fx.shake > 0.05 ? [(Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake] : null;
    P.present(cv, { shake: sh, flash: Math.min(1, fx.flash), aberr: 0.35 + fx.aberr * 0.6 });
  }
  function drawIris() {
    const k = (now - iris) / 240; if (k >= 1) { iris = null; return; }
    const r = ease(k) * 300;
    ctx.fillStyle = INK; ctx.beginPath(); ctx.rect(0, 0, VW, H); ctx.arc(VW / 2, VH / 2, Math.max(0.1, r), 0, Math.PI * 2, true); ctx.fill();
  }

  function update(dt) {
    const L = run.level;
    const tx = L.player.x + 0.5, ty = L.player.y + 0.5;
    if (cam.t < 1) { cam.t = Math.min(1, cam.t + dt / 0.16); const k = ease(cam.t); cam.x = cam.fx + (tx - cam.fx) * k; cam.y = cam.fy + (ty - cam.fy) * k; }
    else { cam.x = tx; cam.y = ty; if (queued && !busy && !SW) { const q = queued; queued = null; act(q); } }
    if (cam.base !== cam.ta) { const k = Math.min(1, (now - cam.ts) / 150); cam.base = cam.as + (cam.ta - cam.as) * ease(k); if (k >= 1) cam.base = cam.ta; }
    // a glance: the head turns a little toward a target near the edge of the view, so what can be hit can be seen
    let look = 0;
    const eye = scene === 'play' && !run.over && cam.base === cam.ta ? focused() || (SW && SW.pend.target !== null ? L.enemies.find(e => e.id === SW.pend.target && !e.dead) : G.currentTarget(run, 12)) : null;
    if (eye) {
      const a = A(eye), dx = a.x - cam.x, dy = a.y - cam.y, off = Math.atan2(-dx * Math.sin(cam.base) + dy * Math.cos(cam.base), dx * Math.cos(cam.base) + dy * Math.sin(cam.base));
      if (Math.abs(off) > 0.36 && Math.abs(off) < 1.2) look = Math.sign(off) * Math.min(0.45, Math.abs(off) - 0.36);
    }
    cam.look += (look - cam.look) * Math.min(1, dt * 9); if (Math.abs(look - cam.look) < 0.002) cam.look = look;
    cam.ang = cam.base + cam.look;
    for (const k in L.doors) { const target = L.doors[k] > 0 ? 1 : 0; doorShown[k] = doorShown[k] === undefined ? L.doors[k] : Math.min(target, doorShown[k] + dt * 3); }
    const stop = now < hitstopUntil;
    for (const e of L.enemies) {
      const a = A(e), k = Math.min(1, dt * 10);
      if (!stop) { a.x += (e.x + 0.5 - a.x) * k; a.y += (e.y + 0.5 - a.y) * k; }
      a.hurt = Math.max(0, a.hurt - dt * 4); a.atk = Math.max(0, a.atk - dt * 3); a.wake = Math.max(0, a.wake - dt * 1.2); a.heal = Math.max(0, (a.heal || 0) - dt * 2);
      if (a.die > 0) a.die = Math.min(1, a.die + dt * 1.6);
    }
    PFX.update(dt, cam);   // [gfx]
    for (let c = 0; c < 5; c++) {
      const r = reels[c];
      if (r.spinning) { r.pos -= dt * 22; if (now >= r.stopAt) reelStopped(c); }
      r.bounce = Math.max(0, r.bounce - dt * 6);
    }
    if (winShown !== winTarget) {
      const d = winTarget - winShown, step = Math.max(1, Math.abs(winTarget || winShown) * dt * 1.2);
      winShown = d > 0 ? Math.min(winTarget, winShown + step) : Math.max(winTarget, winShown - step);
      if (d > 0 && now - lastCount > 60) { lastCount = now; countRate = Math.min(1.5, countRate + 0.03); sfx('count', { rate: countRate }); }
      if (winShown === winTarget && d > 0) { countRate = 1; }
    }
    fx.shake = fx.shake > 0 ? fx.shake * Math.pow(0.82, dt * 60) : 0; if (fx.shake < 0.05) fx.shake = 0;
    for (const k of ['flash', 'red', 'green', 'purple', 'recoil']) fx[k] = Math.max(0, fx[k] - dt * 3.5);
    fx.crt = Math.max(0, fx.crt - dt * 4); fx.aberr = Math.max(0, fx.aberr - dt * 3);
    fx.flash = Math.max(fx.flash, fx.crt * 0.5);
    for (const k of ['l', 'r', 'f']) fx.edge[k] = Math.max(0, fx.edge[k] - dt / 0.3);
    if (fx.swing > 0) fx.swing = Math.max(0, fx.swing - dt * 3);
    // the ghost bar drains after a short hold
    if (hpGhost < run.hp) hpGhost = run.hp;
    else if (hpGhost > run.hp && now > hpGhostHold) hpGhost = Math.max(run.hp, hpGhost - run.maxHp * dt * 0.9);
    // music
    if (audio.ready) {
      audio.musicVol = settings.music; audio.muted = !settings.sound; audio.apply();
      const p = L.player, awake = L.enemies.filter(e => !e.dead && e.awake);
      const near = awake.filter(e => G.reach(e, p) <= 9);
      const threat = near.length && run.hp / run.maxHp < 0.3 ? 3 : near.some(e => G.reach(e, p) <= 3) || near.length >= 3 ? 2 : near.length ? 1 : 0;
      audio.setThreat(threat);
      if (L.realm.id === 'crypt') { const w = L.enemies.find(e => e.type === 'waiter' && !e.dead); audio.ambNear(w ? clamp(1 - Math.hypot(w.x - p.x, w.y - p.y) / 12, 0, 1) : 0); }
    }
  }

  // ------------------------------------------------------------------------------------------------ projection
  let CAM = null;
  function camBasis() {
    const dirX = Math.cos(cam.ang), dirY = Math.sin(cam.ang), plX = -dirY * FOV_PLANE, plY = dirX * FOV_PLANE, inv = 1 / (plX * dirY - dirX * plY);
    CAM = { dirX, dirY, plX, plY, inv };
  }
  const toCam = (wx, wy) => { const rx = wx - cam.x, ry = wy - cam.y; return [CAM.inv * (CAM.dirY * rx - CAM.dirX * ry), CAM.inv * (-CAM.plY * rx + CAM.plX * ry)]; };
  function proj(wx, wy, z = 0) {
    const [tx, ty] = toCam(wx, wy); if (ty < 0.15) return null;
    return { x: VW / 2 * (1 + tx / ty), y: VH / 2 + view.projH * (0.5 - z) / ty, ty };
  }
  /** Mark floor tiles in the view (dithered fill + outline), clipped to the near plane, hidden behind walls. */
  function markTiles(tiles, col, a = 0.5) {
    for (const [x, y] of tiles) {
      const c = toCam(x + 0.5, y + 0.5); if (c[1] < 0.2) continue;
      const sx = Math.round(clamp(VW / 2 * (1 + c[0] / c[1]), 0, VW - 1)); if (c[1] > view.zbuf[sx] + 0.6) continue;
      let poly = [[x + 0.06, y + 0.06], [x + 0.94, y + 0.06], [x + 0.94, y + 0.94], [x + 0.06, y + 0.94]].map(([wx, wy]) => toCam(wx, wy));
      const near = 0.12, clipped = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        if (p[1] >= near) clipped.push(p);
        if ((p[1] >= near) !== (q[1] >= near)) { const k = (near - p[1]) / (q[1] - p[1]); clipped.push([p[0] + (q[0] - p[0]) * k, near]); }
      }
      if (clipped.length < 3) continue;
      poly = clipped.map(([tx, ty]) => [VW / 2 * (1 + tx / ty), VH / 2 + view.projH * 0.5 / ty]);
      ctx.beginPath(); poly.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath();
      ctx.save(); ctx.clip(); ditherRect(ctx, 0, 0, VW, VH, col, a); ctx.restore();
      ctx.strokeStyle = col; ctx.globalAlpha = 0.6 + Math.sin(now / 120) * 0.3; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------------------------------------ drawing: play
  function drawPlay() {
    const L = run.level;
    camBasis();
    drawView(L);
    drawStatus(L);
    drawCabinet();
    drawControls(L);
    FX.draw(ctx);
    drawTier();
  }

  // The view is redrawn at 60 fps while anything moves, and at 20 fps when only idle breathing and torches are left;
  // a slow device halves the rate of the 3D view and keeps the rest of the screen smooth.
  let lastView = 0, slowMs = 0;
  function viewDue(L) {
    const since = now - lastView;
    slowMs += (view.ms - slowMs) * 0.05;
    const still = cam.t >= 1 && cam.base === cam.ta && cam.look === lastLook && !busy && PFX.count() < 40 && fx.recoil <= 0 && fx.swing <= 0
      && !L.enemies.some(e => { const a = A(e); return a.hurt > 0 || a.atk > 0 || a.heal > 0 || (e.dead && a.die < 1) || Math.hypot(e.x + 0.5 - a.x, e.y + 0.5 - a.y) > 0.01; });
    lastLook = cam.look;
    return since > (still ? 48 : slowMs > 11 ? 30 : 0);
  }
  let lastLook = 0, boltAt = 0;
  /** The storm over the manor: a soft double flash every half minute or so. Off under prefers-reduced-motion. */
  function lightning(L) {
    if (L.realm.id !== 'mansion' || calm) return 0;
    if (now > boltAt + 600) { boltAt = now + 16000 + Math.random() * 20000; return 0; }
    const t = now - boltAt; if (t < 0) return 0;
    return t < 90 ? 0.7 : t < 170 ? 0.15 : Math.max(0, 0.8 * (1 - (t - 170) / 430));
  }
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function drawView(L) {
    const storm = lightning(L);
    if (storm || viewDue(L)) { lastView = now; view.render({ L, ...RG, ambient: storm ? RG.ambient.map((v, i) => v + storm * [0.5, 0.55, 0.75][i]) : RG.ambient, sky: SKY, cam, sprites: sceneSprites(L, SPR, A, ENEMIES, cam, animNow, run.target, RG.dressing), doorAnim: k => doorShown[k] ?? L.doors[k] ?? 0, particles: PFX, dyn: PFX.lights(), time: now }); v32.set(view.buf); }
    ctx.putImageData(vimg, 0, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();
    const inReach = new Set(G.targets(run)), chosen = scene === 'play' && !run.over ? focused() || (SW && SW.pend.target !== null ? L.enemies.find(e => e.id === SW.pend.target) : G.currentTarget(run, 12)) : null;
    collectRects(L);
    drawThreats(L);
    // the hunter's weapon (after the floor marks, before the HUD)
    const bob = Math.sin(now / 500) * 1.5 + (cam.t < 1 ? Math.abs(Math.sin(cam.t * Math.PI)) * 3 : 0);
    drawWeapon(ctx, FPW, run.weapon, { fire: fx.recoil, swing: fx.swing, bob, sway: clamp((cam.ta - cam.base) * 14, -8, 8), light: view.lightAt(cam.x, cam.y, 0.15) }, VW, VH, now);   // [gfx]
    // tints and the damage edges
    const tint = (col, a) => { if (a > 0.01) { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillRect(0, 0, VW, VH); ctx.globalAlpha = 1; } };
    tint('#40ff60', fx.green * 0.14); tint('#9040ff', fx.purple * 0.28);
    const low = run.hp / run.maxHp < 0.3 && !run.over ? 0.15 + Math.sin(now / 160) * 0.08 : 0;
    const eL = Math.max(fx.edge.l, fx.edge.f, low), eR = Math.max(fx.edge.r, fx.edge.f, low), eF = Math.max(fx.edge.f, low);
    if (eL > 0.01) ditherFade(ctx, 0, 0, 12, VH, BLOOD, 0.7 * eL, 0, false);
    if (eR > 0.01) ditherFade(ctx, VW - 12, 0, 12, VH, BLOOD, 0, 0.7 * eR, false);
    if (eF > 0.01) { ditherFade(ctx, 0, 0, VW, 10, BLOOD, 0.6 * eF, 0, true); ditherFade(ctx, 0, VH - 10, VW, 10, BLOOD, 0, 0.6 * eF, true); }
    drawEnemyHud(L, inReach, chosen);
    drawFloats();
    drawEdgeMarks(L, inReach);
    plateH = 0; if (!chosen) lastPlateH = 0; if (chosen) drawTargetPlate(chosen, inReach.has(chosen));
    drawMinimap(L);
    drawTicker();
    // banners
    if (fx.banner && now - fx.bannerT < (fx.bannerMs || 1600)) {
      const age = now - fx.bannerT, ms = fx.bannerMs || 1600, x = age < 130 ? -VW * (1 - age / 130) : age > ms - 130 ? VW * ((age - (ms - 130)) / 130) : 0;
      const sc = textWidth(fx.banner, 2) > 228 ? 1 : 2;
      ctx.fillStyle = 'rgba(7,4,11,0.7)'; ctx.fillRect(0, VH / 2 - 16, VW, 8 * sc + 10);
      ctx.fillStyle = fx.bannerStyle === 'blood' ? BLOOD : GOLD; ctx.fillRect(0, VH / 2 - 16, VW, 1); ctx.fillRect(0, VH / 2 - 7 + 8 * sc, VW, 1);
      text(ctx, fx.banner, VW / 2 + x, VH / 2 - 11, TEXT, { align: 'center', style: 'display', scale: sc, preset: fx.bannerStyle });
    }
    if (fx.roomClear && now - fx.roomClear < 1100) {
      const age = (now - fx.roomClear) / 1000, x = age < 0.13 ? -VW * (1 - age / 0.13) : age > 0.95 ? VW * (age - 0.95) / 0.15 : 0;
      text(ctx, 'ROOM CLEAR', VW / 2 + x, VH / 2 + 18, TEXT, { align: 'center', style: 'display', scale: 2, preset: 'gold' });
    }
    if (SW) drawWindowView(L);
    drawBossBar(L);
    if (PERF) text(ctx, view.ms.toFixed(1) + 'ms ' + PFX.count() + 'p', 2, VH - 20, '#9cff5a');   // [gfx] ?perf
    if (magicOpen) drawMagic();
    if (bigMap) drawBigMap(L);
    ctx.restore();
    ctx.fillStyle = BRASS[1]; ctx.fillRect(0, VH, VW, 1);
  }

  function collectRects(L) {
    enemyRects = [];
    for (const e of L.enemies) {
      if (e.dead) continue;
      const a = A(e), c = toCam(a.x, a.y), ty = c[1];
      if (ty < 0.25) continue;
      const cx = VW / 2 * (1 + c[0] / ty), col = Math.round(clamp(cx, 0, VW - 1));
      if (cx < -30 || cx > VW + 30 || ty > view.zbuf[col] + 0.3) continue;
      const D = ENEMIES[e.type], spr = SPR[D.look], hPx = view.projH * farScale(spr.h, Math.hypot(a.x - cam.x, a.y - cam.y)) / ty, wPx = hPx * spr.img.w / spr.img.h;
      const bottom = VH / 2 + view.projH * 0.5 / ty, top = bottom - hPx;
      enemyRects.push({ e, ty, cx, x0: cx - wPx * 0.32, x1: cx + wPx * 0.32, y0: top + hPx * 0.08, y1: bottom, hPx, wPx });
    }
  }

  /** Threat marks: smash/sweep/charge tiles, summon portals, vengeful rings, aim lines, heal links. */
  function drawThreats(L) {
    const pulse = 0.35 + Math.sin(now / 140) * 0.12;
    for (const e of L.enemies) {
      if (e.dead || !e.awake) continue;
      const it = e.intent;
      if (it && it.tiles && it.tiles.length) {
        if (it.kind === 'summon') markTiles(it.tiles, '#ff3aff', 0.4);
        else markTiles(it.tiles, it.charge ? '#ff5a10' : BLOOD, pulse + (it.threat ? 0.15 : 0));
      }
      if (e.elite === 'vengeful') { const ring = []; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) ring.push([e.x + dx, e.y + dy]); markTiles(ring.filter(([x, y]) => G.passable(L, x, y)), '#ff3a1a', 0.14); }
    }
    for (const r of enemyRects) {
      const it = r.e.intent; if (!it || !r.e.awake) continue;
      if (it.kind === 'aim' && it.threat) {
        const x0 = r.cx, y0 = r.y0 + (r.y1 - r.y0) * 0.22;
        ctx.save(); ctx.setLineDash([3, 3]); ctx.lineDashOffset = -now / 40;
        ctx.globalAlpha = 0.55 + Math.sin(now / 100) * 0.25; ctx.strokeStyle = '#ff2a2a'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(VW / 2, VH + 4); ctx.stroke(); ctx.restore();
      }
      if (it.kind === 'heal' && it.target !== undefined) {
        const b = enemyRects.find(o => o.e.id === it.target);
        if (b) { ctx.save(); ctx.setLineDash([2, 2]); ctx.lineDashOffset = -now / 50; ctx.globalAlpha = 0.7; ctx.strokeStyle = ACID; ctx.beginPath(); ctx.moveTo(r.cx, r.y0 + 6); ctx.lineTo(b.cx, b.y0 + 6); ctx.stroke(); ctx.restore(); }
      }
    }
    if (healLink && now - healLink.t < 500) {
      const a = rectOf(healLink.a), b = rectOf(healLink.b);
      if (a && b) { ctx.globalAlpha = 1 - (now - healLink.t) / 500; ctx.strokeStyle = ACID; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a.cx, a.y0 + 6); ctx.lineTo(b.cx, b.y0 + 6); ctx.stroke(); ctx.globalAlpha = 1; ctx.lineWidth = 1; }
    }
  }

  const INTENT_COL = { strike: '#ff4a3a', lunge: '#ff3a2a', aim: '#ffe14a', windup: '#ff8a1a', heal: ACID, summon: '#ff3aff', grasp: '#c88aff', shroud: '#e8dcb8', move: DIM, idle: '#8a7ab0' };
  const INTENT_ICON = { strike: 'claw', lunge: 'lunge', aim: 'aim', windup: 'windup', heal: 'heal', summon: 'summon', grasp: 'grasp', shroud: 'shroud', move: 'move', idle: 'idle' };
  /** Per enemy in view: hp bar with ticks, role badge, intent icon and damage, elite crown, x2 / half tag, target brackets. */
  function drawEnemyHud(L, inReach, chosen) {
    const wk = WEAPONS[SW ? SW.pend.weapon : run.weapon].kind;
    const shown = enemyRects.filter(r => r.e.awake || inReach.has(r.e) || r.e === chosen);
    const crowded = shown.length >= 4, placed = [];
    // nearest last, so it draws on top; full detail for the target, for threats and for what the strike kills
    for (const r of shown.slice().sort((a, b) => b.ty - a.ty)) {
      const e = r.e, D = ENEMIES[e.type], reach = inReach.has(e);
      const full = !crowded || e === chosen || (e.intent && e.intent.threat) || (SW && SW.prev && SW.prev.kills && SW.prev.kills.includes(e.id));
      let bw = Math.round(clamp(r.wPx * 0.5, 14, 40)), bx = Math.round(r.cx - bw / 2), by = Math.round(clamp(r.y0 - 6, r.cx < 190 && lastPlateH ? lastPlateH + 14 : 12, VH - 20));
      if (!full) {   // reduced mark: a thin bar, a role pip and an intent pip
        bw = Math.min(bw, 16); bx = Math.round(r.cx - bw / 2);
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = INK; ctx.fillRect(bx - 1, by - 1, bw + 2, 3);
        ctx.fillStyle = BLOOD; ctx.fillRect(bx, by, Math.max(1, Math.round(bw * e.hp / e.maxHp)), 1);
        if (D.role) { ctx.fillStyle = ROLE_COL(D.role); ctx.fillRect(bx + bw + 2, by - 1, 2, 2); }
        if (e.intent && e.awake) { ctx.fillStyle = INTENT_COL[e.intent.kind] || DIM; ctx.fillRect(Math.round(r.cx) - 1, by - 4, 2, 2); }
        if (e.elite) { ctx.fillStyle = GOLD; ctx.fillRect(bx - 3, by - 1, 2, 2); }
        ctx.globalAlpha = 1;
        continue;
      }
      while (placed.some(q => Math.abs(q[0] - r.cx) < 22 && Math.abs(q[1] - by) < 16) && by > 14) by -= 9;
      placed.push([r.cx, by]);
      ctx.globalAlpha = reach || e === chosen ? 1 : 0.55;
      ctx.fillStyle = INK; ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = '#3a0a10'; ctx.fillRect(bx, by, bw, 2);
      ctx.fillStyle = BLOOD; ctx.fillRect(bx, by, Math.max(1, Math.round(bw * e.hp / e.maxHp)), 2);
      if (SW && SW.prev && SW.prev.hits) { const h = SW.prev.hits.find(x => x.id === e.id); if (h && h.n > 0 && (now / 180 | 0) % 2) { const keep = Math.max(0, e.hp - h.n); ctx.fillStyle = '#ffffff'; ctx.fillRect(bx + Math.round(bw * keep / e.maxHp), by, Math.max(1, Math.round(bw * (e.hp - keep) / e.maxHp)), 2); } }
      ctx.fillStyle = '#ffffff'; for (let q = 1; q < 4; q++) ctx.fillRect(bx + Math.round(bw * q / 4), by, 1, 1);
      ctx.globalAlpha = 1;
      // elite: crown left of the bar, gold brackets
      if (e.elite) { drawIcon(ctx, 'crown', bx - 6, by + 1, GOLD); brackets(r, GOLD, 3); }
      // intent icon and number above the bar
      const it = e.intent;
      if (it && e.awake) {
        const col = it.threat && it.kind !== 'heal' && it.kind !== 'summon' ? (it.kind === 'aim' ? '#ff3a2a' : INTENT_COL[it.kind] || BLOOD) : INTENT_COL[it.kind] || DIM;
        const iy = by - 7, big = it.threat && (now / 250 | 0) % 2 === 0;
        const label = it.kind === 'idle' && it.stunned ? 'Z' : it.dmg ? String(it.dmg) : '';
        const lw = label ? textWidth(label) + 2 : 0, total = 9 + lw, ix = Math.round(r.cx - total / 2 + 4);
        if (it.threat) { ctx.fillStyle = 'rgba(106,12,20,0.85)'; ctx.fillRect(ix - 5, iy - 5, total + 2, 11); }
        drawIcon(ctx, INTENT_ICON[it.kind] || 'move', ix, iy, col, { scale: 1 });
        if (label) text(ctx, label, ix + 5, iy - 3, big ? '#ffffff' : col, { style: 'outline' });
      } else if (e.stun) text(ctx, 'Z', r.cx, by - 10, '#c8a0ff', { style: 'outline', align: 'center' });
      // role badge right of the bar
      if (D.role && ROLE_ICON[D.role]) drawIcon(ctx, ROLE_ICON[D.role], bx + bw + 6, by + 1, ROLE_COL(D.role));
      const af = G.affinity(e, wk);
      if (af && (reach || e === chosen)) text(ctx, af === 'weak' ? '×2' : '½', bx - (e.elite ? 11 : 3), by - 2, af === 'weak' ? GOLD : '#8890a8', { align: 'right', style: 'outline' });
      if (e === chosen) brackets(r, reach ? '#ff3a2a' : DIM, 4 + Math.sin(now / 150) * 1.5);
      if (SW && SW.prev && SW.prev.kills && SW.prev.kills.includes(e.id)) drawIcon(ctx, 'skull', r.cx, Math.max(8, by - 18), (now / 200 | 0) % 2 ? '#ffffff' : BLOOD, { scale: 2 });
    }
  }
  function brackets(r, c, k) {
    ctx.fillStyle = c;
    for (const [x, y, sx, sy] of [[r.x0, r.y0, 1, 1], [r.x1, r.y0, -1, 1], [r.x0, r.y1, 1, -1], [r.x1, r.y1, -1, -1]]) {
      const X = Math.round(x) - (sx < 0 ? 1 : 0), Y = Math.round(y) - (sy < 0 ? 1 : 0);
      ctx.fillRect(sx > 0 ? X : X - k + 1, Y, k, 1); ctx.fillRect(X, sy > 0 ? Y : Y - k + 1, 1, k);
    }
  }

  function drawFloats() {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i], age = (now - f.t) / 1000;
      if (age > 1.0) { floats.splice(i, 1); continue; }
      if (f.hud) continue;
      const c = toCam(f.wx, f.wy); if (c[1] < 0.2) continue;
      const D = 1 - Math.pow(1 - Math.min(1, age / 0.7), 2);
      const sx = VW / 2 * (1 + c[0] / c[1]) + f.jx, sy = clamp(VH / 2 - view.projH * 0.45 / c[1], 16, VH - 30) - D * 20 + (f.dy || 0);
      const pop = age < 0.08 ? 1.5 : 1, sc = Math.max(1, Math.round((f.scale || 1) * pop));
      ctx.globalAlpha = age > 0.8 ? (1 - age) / 0.2 : 1;
      text(ctx, f.text, sx, sy, f.col || TEXT, { align: 'center', scale: sc, style: f.style || 'outline', preset: f.preset });
      ctx.globalAlpha = 1;
    }
  }

  /** Chevrons at the left, right and bottom edges for enemies outside the view, in the role colour (red: threat). */
  function drawEdgeMarks(L, inReach) {
    const p = L.player, pulse = 0.8 + Math.sin(now / 80) * 0.2, slots = { l: [], r: [], b: [] };
    const onScreen = new Set(enemyRects.filter(r => r.cx > 4 && r.cx < VW - 4).map(r => r.e));
    for (const e of L.enemies) {
      if (e.dead || onScreen.has(e)) continue;
      const a = A(e), dx = a.x - cam.x, dy = a.y - cam.y, dist = Math.hypot(dx, dy);
      if (dist > 9 || !(e.awake || G.lineOfSight(L, p.x, p.y, e.x, e.y))) continue;
      const fwd = dx * CAM.dirX + dy * CAM.dirY, side = dx * -CAM.dirY + dy * CAM.dirX, ang = Math.atan2(side, fwd);
      const threat = e.awake && e.intent && e.intent.threat;
      const col = !e.awake ? '#6a6080' : threat ? '#ff2a2a' : ROLE_COL(ENEMIES[e.type].role);
      const sz = dist < 2.5 ? 5 : dist < 5 ? 4 : 3;
      const where = Math.abs(ang) > 2.3 ? 'b' : ang > 0 ? 'r' : 'l';
      slots[where].push({ e, col, sz, dist, ang, side, fwd, threat, dmg: threat ? e.intent.dmg : 0 });
    }
    for (const k of ['l', 'r', 'b']) {
      slots[k].sort((a, b) => a.dist - b.dist).forEach((m, i) => {
        ctx.globalAlpha = m.e.awake ? pulse : 0.7;
        let x, y;
        if (k === 'b') { x = clamp(VW / 2 - m.side / Math.max(1, Math.abs(m.fwd) + 1) * VW / 3, 14, VW - 14) + i * 3; y = VH - 3; }
        else { x = k === 'r' ? VW - 3 : 3; y = clamp(VH / 2 + (Math.abs(m.ang) - 1.57) * VH / 3.2, 60, VH - 16) + i * 13; }
        const dir = k === 'b' ? 1 : k === 'r' ? 0 : 2, s = m.sz;
        ctx.fillStyle = INK; tri(x + (dir === 0 ? -s + 1 : dir === 2 ? s - 1 : 0), y - (dir === 1 ? s - 1 : 0), dir, s + 1);
        ctx.fillStyle = m.col; tri(x + (dir === 0 ? -s + 1 : dir === 2 ? s - 1 : 0), y - (dir === 1 ? s - 1 : 0), dir, s);
        if (m.threat) {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(x + (dir === 0 ? -s : dir === 2 ? s - 2 : -1), y - (dir === 1 ? s : 1), 2, 2);
          if (m.dmg) text(ctx, String(m.dmg), k === 'r' ? x - s * 2 - 2 : k === 'l' ? x + s * 2 + 2 : x, k === 'b' ? y - s * 2 - 9 : y - 3, '#ff6a5a', { style: 'outline', align: k === 'r' ? 'right' : k === 'l' ? 'left' : 'center' });
        }
        ctx.globalAlpha = 1;
      });
    }
  }

  const KIND_ICON = { blade: 'blade', shot: 'shot', scatter: 'scatter', heavy: 'heavy', magic: 'magic' };
  const INTENT_TEXT = it => {
    if (!it) return null;
    const d = it.dmg;
    switch (it.kind) {
      case 'strike': return [it.threat ? `CLAWS YOU FOR ${d}` : `STRIKES FOR ${d}`, it.threat];
      case 'lunge': return [`LUNGES FOR ${d}`, it.threat];
      case 'aim': return [it.threat ? `AIMS AT YOU: ${d}` : `AIMS: ${d}`, it.threat];
      case 'windup': return [it.charge ? `CHARGES: ${d} • SIDESTEP` : `WINDS UP: ${d} • STEP AWAY`, it.threat];
      case 'heal': return [`MENDS AN ALLY +${d}`, false];
      case 'summon': return ['CALLS A MINION', false];
      case 'grasp': return ['GRASPS • BREAK SIGHT', it.threat];
      case 'shroud': return ['FOLDS INTO PAPER', false];
      case 'move': return [it.retreat ? 'BACKS AWAY' : 'MOVES', false];
      case 'idle': return [it.stunned ? `STUNNED ${it.stunned}` : 'WAITS', false];
    }
    return null;
  };
  function drawTargetPlate(e, okReach) {
    const D = ENEMIES[e.type], role = D.role, rc = ROLE_COL(role), wk = WEAPONS[SW ? SW.pend.weapon : run.weapon].kind;
    const it = e.dead ? ['SLAIN', false] : e.awake ? INTENT_TEXT(e.intent) : ['ASLEEP', false];
    const tell = wrap(e.elite ? ELITES[e.elite].desc : D.tell || '', 176)[0];
    const h = 38 + (tell ? 9 : 0), x = 4, y = 4, w = 182; plateH = h + 4; lastPlateH = plateH;
    ctx.fillStyle = 'rgba(7,4,11,0.72)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = rc; ctx.fillRect(x, y, 1, h);
    // line 1: name and role badge
    let nm = ename(e).toUpperCase(); while (textWidth(nm) > 160 && nm.length > 4) nm = nm.slice(0, -1);
    const nw = text(ctx, nm, x + 4, y + 3, e.elite ? BRASS[4] : okReach ? GOLD : DIM, { style: 'outline' });
    if (role && ROLE_ICON[role]) drawIcon(ctx, ROLE_ICON[role], x + 4 + nw + 7, y + 6, rc);
    if (e.elite) drawIcon(ctx, 'crown', x + 4 + nw + (role ? 17 : 7), y + 6, GOLD);
    // line 2: hp bar, hp, weapon tag, weak and resist kinds
    const by = y + 14, bw = 56;
    ctx.fillStyle = INK; ctx.fillRect(x + 3, by - 1, bw + 2, 6);
    ctx.fillStyle = '#3a0a10'; ctx.fillRect(x + 4, by, bw, 4);
    ctx.fillStyle = BLOOD; ctx.fillRect(x + 4, by, Math.round(bw * e.hp / e.maxHp), 4);
    if (SW && SW.prev && SW.prev.hits) { const hh = SW.prev.hits.find(q => q.id === e.id); if (hh && hh.n > 0 && (now / 180 | 0) % 2) { const keep = Math.max(0, e.hp - hh.n); ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 4 + Math.round(bw * keep / e.maxHp), by, Math.round(bw * (e.hp - keep) / e.maxHp), 4); } }
    ctx.fillStyle = '#ffb0a0'; ctx.fillRect(x + 4, by, Math.round(bw * e.hp / e.maxHp), 1);
    let cx = x + bw + 8;
    cx += text(ctx, `${e.hp}/${e.maxHp}`, cx, by - 1, TEXT, { style: 'outline' }) + 5;
    const af = G.affinity(e, wk);
    if (af) cx += text(ctx, af === 'weak' ? '×2' : '½', cx, by - 1, af === 'weak' ? GOLD : '#8890a8', { style: 'outline' }) + 5;
    const kinds = (list, col) => { for (const k of list || []) { drawIcon(ctx, KIND_ICON[k], cx + 3, by + 2, col); cx += 8; } };
    if (e.shroud > 0) { kinds(['blade', 'scatter'], GOLD); }
    else { kinds(D.weak, GOLD); if (D.resist && D.resist.length) { cx += 2; kinds(D.resist, '#6a6a88'); } }
    // line 3: what it will do next
    if (it) {
      const ic = e.intent ? INTENT_ICON[e.intent.kind] : 'idle';
      drawIcon(ctx, ic || 'idle', x + 8, y + 28, it[1] ? '#ff4a3a' : DIM);
      text(ctx, okReach || e.dead ? it[0] : it[0] + ' • OUT OF REACH', x + 15, y + 25, it[1] ? '#ff7a6a' : '#c8bce0', { style: 'outline' });
    }
    if (tell) text(ctx, tell, x + 4, y + 36, '#b8acd8', { style: 'outline' });
  }

  let plateH = 0, lastPlateH = 0;
  function drawTicker() {
    if (!ticker) return;
    const age = (now - ticker.t) / 1000; if (age > 2.6) { ticker = null; return; }
    const lines = wrap(ticker.text, 226).slice(0, 2), y = plateH ? plateH + 8 : 50;
    ctx.globalAlpha = age > 2.2 ? (2.6 - age) / 0.4 : 1;
    const w = Math.max(...lines.map(l => textWidth(l))) + 8;
    ctx.fillStyle = 'rgba(7,4,11,0.6)'; ctx.fillRect(Math.round(VW / 2 - w / 2), y - 1, w, lines.length * 9 + 1);
    lines.forEach((l, i) => text(ctx, l, VW / 2, y + i * 9, ticker.col, { align: 'center', style: 'outline' }));
    ctx.globalAlpha = 1;
  }

  /** The strike window in the view: what taking it would do. */
  function drawWindowView() {
    const p = SW.prev, y = VH - 24;
    let line = '', col = GOLD;
    if (SW.pend.mode === 'chest') {
      const L = p.loot || {}, parts = [];
      const NAMES = { bullets: 'RNDS', shells: 'SHLS', cartridges: 'CART', medkits: 'MEDKIT', ward: 'WARD', maxHp: 'MAX HP', banish: 'BANISH', flame: 'FLAME', hone: 'SABRE' };
      for (const k in L) if (L[k]) parts.push(`${NAMES[k] || k.toUpperCase()} +${L[k]}`);
      line = parts.length ? parts.join('  ') : 'DUST';
      col = parts.length ? ACID : DIM;
    } else if (p.fx) {
      const f = p.fx, kill = p.killsTarget;
      line = kill ? `KILL! ${p.targetDmg}` : p.targetDmg ? `STRIKE ${p.targetDmg}` : f.dmg ? `STRIKE ${f.dmg}` : 'NO HIT';
      if (f.lineDmg || f.lineBlock || f.lineHeal) line += `  LINES ×${SW.pend.lineMult}`;
      if (f.block) line += `  BLOCK ${f.block}`;
      if (f.heal) line += `  HEAL ${f.heal}`;
      if (p.kills.length > (kill ? 1 : 0)) line += `  +${p.kills.length - (kill ? 1 : 0)} KILL`;
      col = kill ? '#ffffff' : p.targetDmg ? GOLD : DIM;
    }
    const sc = textWidth(line, 2) <= 228 ? 2 : 1;
    const w = textWidth(line, sc) + 10;
    ctx.fillStyle = 'rgba(7,4,11,0.78)'; ctx.fillRect(Math.round(VW / 2 - w / 2), y - 3, w, sc * 7 + 6);
    ctx.fillStyle = GOLD; ctx.fillRect(Math.round(VW / 2 - w / 2), y - 3, w, 1);
    text(ctx, line, VW / 2, y, col, { align: 'center', style: sc === 2 && col !== DIM ? 'display' : 'outline', scale: sc, preset: p.killsTarget ? 'bone' : 'gold' });
  }

  /** The guardian's health across the foot of the view, with a notch where its second phase begins. */
  function drawBossBar(L) {
    const b = L.enemies.find(e => !e.dead && e.awake && ENEMIES[e.type].boss); if (!b || SW) return;
    const x = 6, w = VW - 12, y = VH - 9, k = b.hp / b.maxHp;
    ctx.fillStyle = INK; ctx.fillRect(x - 2, y - 2, w + 4, 9); ctx.fillStyle = BRASS[2]; ctx.fillRect(x - 1, y - 1, w + 2, 7);
    ctx.fillStyle = '#2a0610'; ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = b.phase2 ? '#ff3aff' : BLOOD; ctx.fillRect(x, y, Math.round(w * k), 5); ctx.fillStyle = b.phase2 ? '#ffb0ff' : '#ff9a8a'; ctx.fillRect(x, y, Math.round(w * k), 1);
    ctx.fillStyle = BRASS[4]; ctx.fillRect(x + (w >> 1), y - 1, 1, 7);
  }

  function drawMagic() {
    const bw = 64, bh = 34, g = 4, x0 = (VW - (bw * 2 + g)) / 2, y0 = VH - 2 * (bh + g) - 14;
    ctx.fillStyle = 'rgba(16,6,26,0.92)'; ctx.fillRect(x0 - 8, y0 - 18, bw * 2 + g + 16, 2 * (bh + g) + 22);
    ctx.fillStyle = ARCANE; ctx.fillRect(x0 - 8, y0 - 18, bw * 2 + g + 16, 1);
    text(ctx, 'BLACK MAGIC • NO SPIN', VW / 2, y0 - 13, '#e0c0ff', { align: 'center', style: 'outline' });
    SPELL_ORDER.forEach((k, i) => {
      const Sp = SPELLS[k], x = x0 + (i % 2) * (bw + g), y = y0 + ((i / 2) | 0) * (bh + g), have = run.spells[k];
      button(x, y, bw, bh, Sp.short, () => act('spell:' + k), { enabled: have > 0 && !busy, tone: 'arcane', badge: have, sub: Sp.tag });
    });
  }

  function mapColor(L, x, y) {
    const t = L.tiles[y * L.w + x];
    if (t === T.WALL) return '#231a33';
    if (t === T.EXIT) return '#ff3a30';
    if (t === T.DOOR) return G.doorOpen(L, x, y) ? '#6a4a2a' : '#a0682a';
    if (t === T.LOCK_BRASS) return G.doorOpen(L, x, y) ? '#6a5a2a' : '#f0c040';
    if (t === T.LOCK_BONE) return G.doorOpen(L, x, y) ? '#6a6a5a' : '#f0e8d8';
    return '#4c4070';
  }
  function drawMinimap(L) {
    const s = 2, R = 10, mw = (2 * R + 1) * s, x0 = 193, y0 = 5, p = L.player;
    ctx.fillStyle = BRASS[2]; ctx.fillRect(x0 - 2, y0 - 2, mw + 4, mw + 4);
    ctx.fillStyle = BRASS[0]; ctx.fillRect(x0 - 1, y0 - 1, mw + 2, mw + 2);
    ctx.fillStyle = 'rgba(7,4,11,0.85)'; ctx.fillRect(x0, y0, mw, mw);
    btns.push({ x: x0 - 2, y: y0 - 2, w: mw + 4, h: mw + 4, fn: () => { bigMap = !bigMap; sfx('menuOpen'); }, on: true });
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, mw, mw); ctx.clip();
    plotMap(L, x0 - (p.x - R) * s, y0 - (p.y - R) * s, s);
    ctx.restore();
  }
  function drawBigMap(L) {
    const s = Math.max(2, Math.floor(Math.min(VW - 10, VH - 24) / Math.max(L.w, L.h))), mw = L.w * s, x0 = (VW - mw) >> 1, y0 = (VH - L.h * s) >> 1;
    ctx.fillStyle = 'rgba(7,4,11,0.94)'; ctx.fillRect(0, 0, VW, VH);
    plotMap(L, x0, y0, s);
    text(ctx, L.realm.name, 4, 4, GOLD, { style: 'outline' });
    const keys = Object.keys(L.keys).filter(k => L.keys[k]);
    text(ctx, keys.length ? keys.map(k => KEY_NAMES[k]).join(' + ') : 'NO KEYS YET', VW - 4, 4, keys.length ? TEXT : DIM, { style: 'outline', align: 'right' });
    let lx = 6;
    for (const [col, name] of [['#ffc23a', 'CHEST'], [ACID, 'ITEM'], ['#ff3030', 'FOE'], ['#f0c040', 'BRASS'], ['#f0e8d8', 'BONE'], ['#ff3a30', 'EXIT']]) {
      if (name === 'BRASS' || name === 'BONE') { ctx.fillStyle = col; ctx.fillRect(lx, VH - 10, 2, 7); ctx.fillRect(lx + 3, VH - 10, 2, 7); } else { ctx.fillStyle = col; ctx.fillRect(lx, VH - 9, 5, 5); }
      lx += 8 + text(ctx, name, lx + 8, VH - 10, DIM, { style: 'outline' }) + 6;
    }
    btns.push({ x: 0, y: 0, w: VW, h: VH, fn: () => { bigMap = false; sfx('click'); }, on: true });
  }
  function plotMap(L, x0, y0, s) {
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      if (!L.seen[y * L.w + x]) continue;
      ctx.fillStyle = mapColor(L, x, y); ctx.fillRect(x0 + x * s, y0 + y * s, s, s);
    }
    const dot = (x, y, col, k = 1) => { ctx.fillStyle = col; const d = Math.max(1, Math.floor(s * k)); ctx.fillRect(x0 + x * s + ((s - d) >> 1), y0 + y * s + ((s - d) >> 1), d, d); };
    for (const c of L.chests) if (L.seen[c.y * L.w + c.x]) dot(c.x, c.y, c.open ? '#5a4a2a' : '#ffc23a', 1);
    for (const p of L.pickups) if (L.seen[p.y * L.w + p.x]) dot(p.x, p.y, ACID, 0.6);
    const p = L.player, blink = (now / 300 | 0) % 2;
    for (const e of L.enemies) {
      if (e.dead || !e.awake) continue;
      const it = e.intent; if (!it) continue;
      if (it.tiles) for (const [x, y] of it.tiles) { ctx.fillStyle = blink ? 'rgba(232,36,46,0.8)' : 'rgba(232,36,46,0.4)'; ctx.fillRect(x0 + x * s, y0 + y * s, s, s); }
      if (it.kind === 'aim' && it.threat) { ctx.strokeStyle = 'rgba(255,42,42,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0 + e.x * s + s / 2, y0 + e.y * s + s / 2); ctx.lineTo(x0 + p.x * s + s / 2, y0 + p.y * s + s / 2); ctx.stroke(); }
    }
    for (const e of L.enemies) if (!e.dead && G.reach(e, p) <= 10 && (e.awake || G.lineOfSight(L, p.x, p.y, e.x, e.y))) dot(e.x, e.y, e.elite ? GOLD : blink ? '#ff3030' : '#a01010', 1);
    dot(p.x, p.y, '#ffffff', 1);
    const [dx, dy] = DIRS[p.dir]; ctx.fillStyle = GOLD;
    if (s >= 4) ctx.fillRect(x0 + p.x * s + s / 2 + dx * s / 2 - 1, y0 + p.y * s + s / 2 + dy * s / 2 - 1, 2, 2);
    else ctx.fillRect(x0 + (p.x + dx) * s, y0 + (p.y + dy) * s, s, s);
  }

  // ------------------------------------------------------------------------------------------------ status strip
  function drawStatus(L) {
    const y = VH + 1;
    ctx.fillStyle = PANEL; ctx.fillRect(0, y, VW, 15);
    // hp bar with ghost, shake and the low-health pulse
    const hw = 64, sx = fx.hpShake && now - fx.hpShake < 140 ? Math.round(Math.sin(now / 12) * 1) : 0, hx = 3 + sx, hy = y + 2;
    const k = run.hp / run.maxHp, kg = hpGhost / run.maxHp;
    const lowPulse = k < 0.3 && (now / 250 | 0) % 2;
    ctx.fillStyle = lowPulse ? BLOOD : INK; ctx.fillRect(hx - 1, hy - 1, hw + 2, 12);
    ctx.fillStyle = '#2a0a10'; ctx.fillRect(hx, hy, hw, 10);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(hx, hy, Math.round(hw * kg), 10);
    ctx.fillStyle = k < 0.3 ? '#c01818' : '#b8202c'; ctx.fillRect(hx, hy, Math.round(hw * k), 10);
    ctx.fillStyle = 'rgba(255,170,150,0.45)'; ctx.fillRect(hx, hy, Math.round(hw * k), 2);
    if (run.ward) { ctx.fillStyle = WARD; ctx.fillRect(hx, hy + 8, Math.min(hw, run.ward * 3), 2); }
    if (run.block) { ctx.fillStyle = '#c8e8ff'; ctx.fillRect(hx, hy, Math.min(hw, run.block * 3), 1); }
    drawIcon(ctx, 'heart', hx + 6, hy + 5, '#ffd0c8');
    text(ctx, `${run.hp}/${run.maxHp}`, hx + 12, hy + 2, '#ffffff', { style: 'outline' });
    let x = 74;
    const W = WEAPONS[run.weapon];
    drawIcon(ctx, KIND_ICON[W.kind], x + 3, y + 7, KIND_COL[W.kind]); x += 9;
    x += text(ctx, W.short + (W.ammo ? ' ' + G.ammoOf(run) : run.hone ? ' +' + run.hone : ''), x, y + 4, W.ammo && G.ammoOf(run) <= 2 ? '#ff6a4a' : GOLD, { style: 'outline' }) + 4;
    x += text(ctx, 'R' + W.range, x, y + 4, DIM, { style: 'outline' }) + 5;
    if (run.ward) { drawIcon(ctx, 'sigil', x + 2, y + 7, WARD); x += 7; x += text(ctx, String(run.ward), x, y + 4, '#9ad0ff', { style: 'outline' }) + 4; }
    if (run.steady) { drawIcon(ctx, 'hand', x + 4, y + 7, '#ffe0a0'); x += 10; x += text(ctx, '+' + run.steady, x, y + 4, '#ffe0a0', { style: 'outline' }) + 4; }
    let kx = VW - 4;
    for (const key of ['bone', 'brass']) if (L.keys[key]) { kx -= 10; drawIcon(ctx, 'key', kx + 4, y + 7, key === 'brass' ? GOLD : '#f0e8d8'); }
    // hud floats rise from the bar
    let fy = 0;
    for (const f of floats) {
      if (!f.hud) continue; const age = (now - f.t) / 1000;
      ctx.globalAlpha = age > 0.8 ? (1 - age) / 0.2 : 1;
      text(ctx, f.text, 36, y - 12 - age * 20 - fy, f.col, { align: 'center', style: 'outline', scale: f.scale || 2 }); fy += (f.scale || 2) * 8;
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------------------------------------ cabinet
  function bevel(x, y, w, h) {
    ctx.fillStyle = BRASS[1]; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = BRASS[2]; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = BRASS[4]; ctx.fillRect(x + 1, y + 1, w - 2, 1); ctx.fillRect(x + 1, y + 1, 1, h - 2);
    ctx.fillStyle = BRASS[0]; ctx.fillRect(x + 2, y + h - 2, w - 3, 1); ctx.fillRect(x + w - 2, y + 2, 1, h - 3);
  }
  function drawCabinet() {
    const { cabY, marq, frameY, slotY, slotH, ledY } = Lay(), free = S.inFreeSpins(wallet);
    ctx.fillStyle = PANEL; ctx.fillRect(0, cabY, VW, H - cabY);
    if (marq) drawMarquee(cabY + 2, marq - 4);
    // pillars
    const spinning = reels.some(r => r.spinning), pw = X0 - 7;
    for (const px of [2, VW - 2 - pw]) {
      bevel(px, frameY, pw, slotH + 8);
      ctx.fillStyle = PANEL_LO; ctx.fillRect(px + 3, frameY + 3, pw - 6, slotH + 2);
      for (let i = 0; i < 6; i++) {
        const lit = spinning ? ((now - fx.lampChase) / 40 | 0) % 6 === (px < 10 ? i : 5 - i) : (fx.tier && now - fx.tierT < 2500) || (SW && SW.mode === 'gamble') ? (now / 120 | 0) % 2 === i % 2 : false;
        const ly = frameY + 30 + i * 8;
        ctx.fillStyle = INK; ctx.fillRect(px + pw / 2 - 2, ly - 1, 5, 5);
        ctx.fillStyle = lit ? BRASS[4] : BRASS[0]; ctx.fillRect(px + pw / 2 - 1, ly, 3, 3);
      }
    }
    button(4, frameY + 3, pw - 4, 24, '?', () => { sfx('menuOpen'); openInfo({ SYM, wallet, settings, onSettings: () => { store.set('settings', settings); saveWallet(); } }); }, {});
    button(VW - pw, frameY + 3, pw - 4, 24, '', () => { bigMap = !bigMap; sfx('menuOpen'); }, { icon: (cx, cy, col) => { ctx.fillStyle = col; ctx.fillRect(cx - 6, cy - 5, 12, 10); ctx.fillStyle = PANEL_HI; ctx.fillRect(cx - 4, cy - 3, 3, 3); ctx.fillRect(cx + 1, cy, 3, 3); ctx.fillRect(cx - 4, cy + 1, 2, 2); } });
    text(ctx, 'MAP', VW - pw / 2 - 2, frameY + 79, DIM, { align: 'center' });
    // gamble ladder on the left pillar
    if (SW && (SW.mode === 'gamble' || SW.mode === 'flip') && wallet.gamble) {
      const st = wallet.gamble.stake;
      ctx.fillStyle = 'rgba(7,4,11,0.85)'; ctx.fillRect(4, frameY + 28, pw - 4, 54);
      text(ctx, 'NEXT', 2 + pw / 2, frameY + 31, DIM, { align: 'center' });
      led(fmtK(st * 2), 2 + pw / 2, frameY + 41, 'center');
      ctx.fillStyle = BRASS[2]; ctx.fillRect(7, frameY + 53, pw - 10, 1);
      text(ctx, 'NOW', 2 + pw / 2, frameY + 58, DIM, { align: 'center' });
      led(fmtK(st), 2 + pw / 2, frameY + 68, 'center', true, GOLD);
    }
    // the reel window frame
    bevel(X0 - 4, frameY, W5 + 8, slotH + 8);
    ctx.fillStyle = INK; ctx.fillRect(X0 - 1, slotY - 1, W5 + 2, slotH + 2);
    const pinCol = KIND_COL[WEAPONS[SW ? SW.pend.weapon : run.weapon].kind];
    for (let c = 0; c < 5; c++) drawReel(c, slotY);
    // attack row: pins and faint gold lines
    ctx.globalAlpha = 0.3; ctx.fillStyle = GOLD; ctx.fillRect(X0, slotY + CELL_H - 1, W5, 1); ctx.fillRect(X0, slotY + CELL_H * 2, W5, 1); ctx.globalAlpha = 1;
    for (const [x, d] of [[X0 - 4, 0], [X0 + W5 + 4, 2]]) { ctx.fillStyle = INK; tri(x + (d ? 1 : -1), slotY + CELL_H * 1.5, d, 5); ctx.fillStyle = roundTag === 'attack' || SW ? pinCol : BRASS[3]; tri(x, slotY + CELL_H * 1.5, d, 4); }
    // win lines
    if (shownGrid && wins.length && !spinning && !hold && !(SW && SW.coin)) {
      const k = ((now - winFlash) / 900 | 0) % wins.length, wl = wins[k], ln = M.LINES[wl.line];
      const pts = []; for (let c = 0; c < wl.n; c++) pts.push([reelX(c) + CELL_W / 2, slotY + ln[c] * CELL_H + CELL_H / 2]);
      for (const [col, w] of [[INK, 4], [GOLD, 2]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
      ctx.lineWidth = 1;
      const mult = SW ? SW.pend.lineMult : 1;
      const lab = `${wl.n}× ${THEME[wl.sym].short}${mult !== 1 ? (mult ? ' ×' + mult : ' LOST') : ''}`;
      text(ctx, lab, VW / 2, slotY - 9 < frameY ? slotY + 1 : slotY - 9, mult === 0 ? '#ff6a5a' : GOLD, { align: 'center', style: 'outline' });
    }
    if (shownGrid && !spinning && !hold) for (const h of rowHits) text(ctx, h.text, reelX(h.c) + CELL_W - 2, slotY + CELL_H + 2, h.col, { align: 'right', style: 'outline' });
    if (hold) drawHold(slotY);
    // LED row: credit, bet, win
    ctx.fillStyle = LED_BG; ctx.fillRect(X0 - 4, ledY, W5 + 8, 11);
    ctx.fillStyle = BRASS[1]; ctx.fillRect(X0 - 4, ledY + 11, W5 + 8, 1);
    if (SW) drawWindowCabinet(slotY, ledY);
    if (!(SW && SW.reels && SW.mode !== 'gamble' && SW.mode !== 'flip')) {
      const credit = wallet.balance - hiddenWin - (winTarget - winShown);
      text(ctx, 'CR', X0 - 1, ledY + 2, '#8a3a2a', { shadow: null }); led(fmtK(Math.max(0, credit)), X0 + 11, ledY + 2);
      const b = free ? wallet.free.bet : wallet.bet, canBet = !busy && !free;
      led(free ? `FREE ${wallet.free.left}` : `BET ${fmt(b)}`, VW / 2 - 4, ledY + 2, 'center', true, free ? '#ff3aff' : LED);
      if (!free) {
        for (const [x, d] of [[VW / 2 - 47, 2], [VW / 2 + 24, 0]]) { bevel(x, ledY - 1, 14, 12); ctx.fillStyle = canBet ? BRASS[4] : BRASS[0]; tri(x + 7 + (d ? -3 : 3), ledY + 5, d, 3); }
        btns.push({ x: VW / 2 - 62, y: ledY - 16, w: 56, h: 30, fn: () => bet(-1), on: canBet }, { x: VW / 2 + 6, y: ledY - 16, w: 56, h: 30, fn: () => bet(1), on: canBet });
      }
      const wcol = winShown > 0 ? (winTarget < winShown ? BLOOD : GOLD) : '#5a2a20';
      text(ctx, 'WIN', X0 + W5 - 34, ledY + 2, '#8a3a2a', { shadow: null, align: 'right' });
      led(fmtK(winShown), X0 + W5 + 1, ledY + 2, 'right', winShown > 0, wcol);
    }
    if (!free && wallet.balance < wallet.bet && !busy) button(VW - X0 + 2, ledY - 1, X0 - 4, 13, 'FILL', () => { wallet.balance = DEMO_BALANCE; saveWallet(); sfx('buy'); say('Demo credits refilled. Play money only.', GOLD); });
  }
  function drawMarquee(y, h) {
    bevel(4, y, VW - 8, h);
    ctx.fillStyle = '#1a0a14'; ctx.fillRect(7, y + 3, VW - 14, h - 6);
    for (let i = 0; i < 18; i++) { const lx = 10 + i * ((VW - 20) / 17), on = ((now / 90 | 0) + i) % 3 === 0; ctx.fillStyle = on ? BRASS[4] : BRASS[1]; ctx.fillRect(Math.round(lx), y + 4, 2, 2); ctx.fillRect(Math.round(lx), y + h - 6, 2, 2); }
    const sc = h >= 30 ? 2 : 1;
    text(ctx, 'ONE-ARMED HUNTER', VW / 2, y + h / 2 - 3.5 * sc, TEXT, { align: 'center', style: 'display', scale: sc, preset: 'gold' });
  }
  function drawReel(c, slotY) {
    const rx = reelX(c), r = reels[c], strip = M.STRIPS[c], n = strip.length;
    ctx.fillStyle = '#0c0912'; ctx.fillRect(rx, slotY, CELL_W, CELL_H * 3);
    ctx.save(); ctx.beginPath(); ctx.rect(rx, slotY, CELL_W, CELL_H * 3); ctx.clip();
    const bounce = Math.sin(r.bounce * Math.PI) * 3;
    if (r.spinning || !shownGrid) {
      const base = Math.floor(r.pos), frac = r.pos - base;
      for (let k = -1; k <= 3; k++) {
        const sym = strip[(((base - 1 + k) % n) + n) % n], y = slotY + (k - frac) * CELL_H + (r.spinning ? ((now / 16 | 0) % 2) * 2 : bounce);
        if (r.spinning) ctx.globalAlpha = 0.7;
        ctx.drawImage(SYM[sym], rx + 1, Math.round(y) - 1);
        ctx.globalAlpha = 1;
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const sym = shownGrid[k][c], y = slotY + k * CELL_H + bounce;
        const onLine = wins.some(w => M.LINES[w.line][c] === k && c < w.n), lit = onLine || (k === 1 && rowHits.some(h => h.c === c));
        if (lit && (now - winFlash) % 500 < 250) { ctx.fillStyle = onLine ? '#5a3a14' : '#2a1e10'; ctx.fillRect(rx, y, CELL_W, CELL_H); }
        ctx.drawImage(SYM[sym], rx + 1, Math.round(y) - 1);
        if (k === 1 && cellFlash[c] && now >= cellFlash[c] && now - cellFlash[c] < 50) { ctx.globalAlpha = 0.85; ctx.fillStyle = '#ffffff'; ctx.fillRect(rx, y, CELL_W, CELL_H); ctx.globalAlpha = 1; }
      }
    }
    // drum shading top and bottom
    ditherFade(ctx, rx, slotY, CELL_W, 6, INK, 0.7, 0, true);
    ditherFade(ctx, rx, slotY + CELL_H * 3 - 6, CELL_W, 6, INK, 0, 0.7, true);
    ctx.restore();
    // frame segment flash on stop; tease pulse
    if (r.flash && now - r.flash < 40) { ctx.fillStyle = BRASS[4]; ctx.fillRect(rx - 1, slotY - 3, CELL_W + 2, 2); ctx.fillRect(rx - 1, slotY + CELL_H * 3 + 1, CELL_W + 2, 2); }
    if (r.spinning && r.tease) { ctx.strokeStyle = (now / 100 | 0) % 2 ? BLOOD : '#ff8a6a'; ctx.strokeRect(rx - 0.5, slotY - 0.5, CELL_W + 1, CELL_H * 3 + 1); }
  }
  function drawHold(slotY) {
    ctx.fillStyle = 'rgba(7,4,11,0.82)'; ctx.fillRect(X0, slotY, W5, CELL_H * 3);
    const bt = hold.bet;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
      const cell = hold.cells[r][c]; if (!cell) continue;
      const rx = reelX(c), ry = slotY + r * CELL_H;
      ctx.drawImage(SYM.obol, rx + 1, ry - 1);
      text(ctx, cell.label || fmtK(cell.v10 * bt / 10), rx + CELL_W / 2, ry + CELL_H - 9, cell.label ? GOLD : TEXT, { align: 'center', style: 'outline' });
    }
    if (hold.total) text(ctx, (hold.full ? 'GRAND! ' : '') + fmt(hold.total), VW / 2, slotY + CELL_H + 8, TEXT, { align: 'center', scale: 2, style: 'display', preset: 'gold' });
  }

  /** The strike window on the cabinet: respin tabs and kill chances, the gamble coin. */
  function drawWindowCabinet(slotY, ledY) {
    if (SW.mode === 'respin' && SW.respinReel >= 0) {
      for (let c = 0; c < 5; c++) if (c !== SW.respinReel) ditherRect(ctx, reelX(c), slotY, CELL_W, CELL_H * 3, INK, 0.55);
      const rx = reelX(SW.respinReel), per = 2 * (CELL_W + CELL_H * 3), k = ((now / 4) % per);
      ctx.fillStyle = BRASS[4];
      for (let i = 0; i < 6; i++) {
        let d = (k + i * per / 6) % per, x, y;
        if (d < CELL_W) { x = rx + d; y = slotY - 1; } else if ((d -= CELL_W) < CELL_H * 3) { x = rx + CELL_W; y = slotY + d; } else if ((d -= CELL_H * 3) < CELL_W) { x = rx + CELL_W - d; y = slotY + CELL_H * 3; } else { d -= CELL_W; x = rx - 1; y = slotY + CELL_H * 3 - d; }
        ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
      }
    }
    if (SW.mode === 'choose' && SW.reels) {
      for (const rr of SW.reels) {
        const rx = reelX(rr.reel), afford = S.canAfford(wallet, rr.price);
        // tap a reel to respin it
        btns.push({ x: rx, y: slotY, w: CELL_W, h: CELL_H * 3 + 14, fn: () => doRespin(rr.reel), on: afford });
        if (rr.killChance !== null) {
          const kc = Math.round(rr.killChance * 100), good = rr.reel === SW.best;
          ctx.fillStyle = 'rgba(7,4,11,0.82)'; ctx.fillRect(rx, slotY + CELL_H * 3 - 10, CELL_W, 10);
          if (!kc) text(ctx, '~' + Math.round(rr.meanDmg) + ' DMG', rx + CELL_W / 2, slotY + CELL_H * 3 - 9, good ? GOLD : DIM, { align: 'center', style: 'outline' });
          else {
          if (kc < 100) drawIcon(ctx, 'skull', rx + 5, slotY + CELL_H * 3 - 5, good ? '#ffffff' : kc ? '#e8dcb8' : '#5a5070');
          text(ctx, kc + '%', rx + CELL_W - 2, slotY + CELL_H * 3 - 9, good ? GOLD : TEXT, { align: 'right', style: 'outline' });
          }
          if (good) { ctx.strokeStyle = (now / 200 | 0) % 2 ? GOLD : BRASS[4]; ctx.strokeRect(rx - 0.5, slotY - 0.5, CELL_W + 1, CELL_H * 3 + 1); }
        }
        // price tab in the LED row
        ctx.fillStyle = rr.reel === SW.cheap ? '#ffffff' : BRASS[1]; ctx.fillRect(rx, ledY, CELL_W, 11);
        ctx.fillStyle = LED_BG; ctx.fillRect(rx + 1, ledY + 1, CELL_W - 2, 9);
        led('R' + fmtK(rr.price), rx + CELL_W / 2, ledY + 2, 'center', afford);
      }
    }
    if (SW.mode === 'gamble' || SW.mode === 'flip') {
      ctx.fillStyle = INK; ctx.fillRect(X0, slotY, W5, CELL_H * 3);
      ditherRect(ctx, X0, slotY, W5, CELL_H * 3, '#2a0a4a', 0.35);
      const cx = VW / 2, cy = slotY + 44;
      let face = 'sign', wk = 1, cracked = false;
      if (SW.mode === 'gamble') { face = (now / 900 | 0) % 2 ? 'sign' : 'skull'; wk = Math.abs(Math.cos(now / 900 * Math.PI)) * 0.25 + 0.75; text(ctx, 'SIGN OR SKULL?', cx, slotY + 4, '#e0c0ff', { align: 'center', style: 'outline' }); }
      else {
        const c = SW.coin, t = Math.min(1, (now - c.t0) / 1250), N = 5, k = N * (1 - Math.pow(1 - t, 2.2));
        wk = Math.abs(Math.cos(k * Math.PI)); const flips = Math.round(k);
        const start = N % 2 ? (c.face === 'sign' ? 'skull' : 'sign') : c.face;
        face = flips % 2 ? (start === 'sign' ? 'skull' : 'sign') : start;
        if (c.done) { wk = 1; face = c.face; cracked = !c.won; }
      }
      if (cracked) {
        const a = (now - SW.coin.t1);
        if (a < 60) { drawCoin(cx, cy, face, 1); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - 6, cy - 22); ctx.lineTo(cx + 3, cy - 4); ctx.lineTo(cx - 4, cy + 6); ctx.lineTo(cx + 5, cy + 22); ctx.stroke(); ctx.lineWidth = 1; }
        text(ctx, 'LOST', cx, cy - 6, TEXT, { align: 'center', style: 'display', scale: 2, preset: 'blood' });
        text(ctx, 'LINES GONE • ROW STAYS', cx, slotY + CELL_H * 3 - 10, '#ff8a6a', { align: 'center', style: 'outline' });
      } else {
        drawCoin(cx, cy, face, wk);
        if (SW.mode === 'flip' && SW.coin.done && SW.coin.won) text(ctx, `×${SW.pend.lineMult}`, cx + 34, cy - 10, TEXT, { align: 'left', style: 'display', scale: 2, preset: 'gold' });
      }
      if (SW.mode === 'gamble') text(ctx, `WIN: LINES ×${Math.max(1, SW.pend.lineMult) * 2} • LOSE: LINES GONE`, cx, slotY + CELL_H * 3 - 10, '#c8bce0', { align: 'center', style: 'outline' });
    }
  }
  const coinCache = {};
  function coinFace(face) {
    if (coinCache[face]) return coinCache[face];
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
    const [rim, body, hi, dark] = face === 'sign' ? [BRASS[1], BRASS[3], BRASS[4], BRASS[0]] : ['#6a5a42', '#e8dcb8', '#ffffff', '#4a3a2a'];
    for (let j = 0; j < 48; j++) { const dy = j - 23.5, hw = Math.sqrt(Math.max(0, 24 * 24 - dy * dy)); x.fillStyle = INK; x.fillRect(Math.round(24 - hw), j, Math.round(hw * 2), 1); }
    for (let j = 1; j < 47; j++) { const dy = j - 23.5, hw = Math.sqrt(Math.max(0, 23 * 23 - dy * dy)); x.fillStyle = rim; x.fillRect(Math.round(24 - hw), j, Math.round(hw * 2), 1); }
    for (let j = 4; j < 44; j++) { const dy = j - 23.5, hw = Math.sqrt(Math.max(0, 20 * 20 - dy * dy)); x.fillStyle = j < 18 ? hi : j < 20 && j % 2 ? hi : body; x.fillRect(Math.round(24 - hw), j, Math.round(hw * 2), 1); }
    if (face === 'sign') {   // the Elder Sign: a five-pointed star with a flame-eye in the middle
      x.strokeStyle = dark; x.lineWidth = 2; x.beginPath();
      for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 4 / 5, px = 24 + Math.cos(a) * 15, py = 25 + Math.sin(a) * 15; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.stroke(); x.fillStyle = dark; x.fillRect(23, 17, 3, 14); x.fillRect(20, 22, 9, 3);
    } else {
      x.fillStyle = dark;
      x.fillRect(15, 17, 7, 7); x.fillRect(27, 17, 7, 7); x.fillRect(22, 26, 5, 4);
      for (let i = 0; i < 5; i++) x.fillRect(16 + i * 4, 33, 2, 5);
    }
    return (coinCache[face] = c);
  }
  function drawCoin(cx, cy, face, wk) {
    const w = Math.max(2, Math.round(48 * wk));
    ctx.drawImage(coinFace(face), Math.round(cx - w / 2), Math.round(cy - 24), w, 48);
  }

  function drawTier() {
    if (!fx.tier) return;
    const age = (now - fx.tierT) / 1000, dur = fx.tier.k === 3 ? 3 : fx.tier.k === 2 ? 2.2 : 0.9;
    if (age > dur) { fx.tier = null; return; }
    const { slotY } = Lay();
    if (fx.tier.k === 3) {
      const y = VH / 2 - 20;
      ctx.fillStyle = INK; ctx.fillRect(0, y - 6, VW, 36);
      ctx.fillStyle = BLOOD; ctx.fillRect(0, y - 6, VW, 1); ctx.fillRect(0, y + 29, VW, 1);
      const sc = textWidth(fx.tier.label, 3) > 230 ? 2 : 3;
      text(ctx, fx.tier.label, VW / 2, y + (3 - sc) * 4, TEXT, { align: 'center', style: 'display', scale: sc, preset: 'blood' });
      if (age < 0.05) fx.flash = 1;
    } else {
      const sc = fx.tier.k === 2 ? (age < 0.05 ? 5 : 4) : 3;
      text(ctx, fx.tier.label, VW / 2, slotY + 45 - sc * 3.5, TEXT, { align: 'center', style: 'display', scale: sc, preset: 'gold' });
    }
  }

  // ------------------------------------------------------------------------------------------------ controls
  function drawControls(L) {
    const { ctrlY, ctrlH } = Lay(), g = 4, bh = Math.floor((ctrlH - g - 4) / 2), bw = 34, lx = 6;
    const dis = run.over;
    ctx.fillStyle = BRASS[1]; ctx.fillRect(0, ctrlY - 3, VW, 1);
    ctx.fillStyle = PANEL_LO; ctx.fillRect(lx - 3, ctrlY - 1, 3 * bw + 2 * g + 6, ctrlH);
    const y1 = ctrlY + 1, y2 = ctrlY + 1 + bh + g;
    button(lx, y1, bw, bh, '', () => act('left'), { icon: turnIcon(-1), enabled: !dis });
    button(lx + bw + g, y1, bw, bh, '', () => act('fwd'), { icon: arrow(3, 9), enabled: !dis, repeat: true });
    button(lx + 2 * (bw + g), y1, bw, bh, '', () => act('right'), { icon: turnIcon(1), enabled: !dis });
    button(lx, y2, bw, bh, '', () => act('sleft'), { icon: arrow(2, 8), enabled: !dis, repeat: true });
    button(lx + bw + g, y2, bw, bh, '', () => act('back'), { icon: arrow(1, 9), enabled: !dis, repeat: true });
    button(lx + 2 * (bw + g), y2, bw, bh, '', () => act('sright'), { icon: arrow(0, 8), enabled: !dis, repeat: true });
    const rx = lx + 3 * (bw + g) + 6, rw = VW - rx - 5;
    if (SW) return drawWindowControls(rx, rw, y1, y2, bh, g);
    const chest = G.chestAhead(run), tgt = G.attackTarget(run);
    const free = S.inFreeSpins(wallet), afford = free || S.canAfford(wallet, wallet.bet);
    const W = WEAPONS[run.weapon], ready = !!(chest || tgt.enemy) && afford;
    const label = chest ? 'OPEN' : W.kind === 'blade' ? 'STRIKE' : 'FIRE';
    button(rx, y1, rw, bh, label, () => act('action'), { hot: ready, enabled: !busy && !dis, display: 2, preset: 'bone', sub: free ? 'FREE' : fmt(wallet.bet), pulse: ready && !busy });
    const sw = Math.floor((rw - 2 * g) / 3);
    const ico = name => (cx, cy, col, on) => drawIcon(ctx, name, cx, cy, on ? undefined || col : '#4a4060', { scale: 2, light: on ? '#ffffff' : '#5a5070', dark: on ? '#c01818' : '#2a2238' });
    button(rx, y2, sw, bh, 'MEDKIT', () => act('medkit'), { enabled: !busy && !dis && run.medkits > 0, icon: (cx, cy, col, on) => drawIcon(ctx, 'medkit', cx, cy, on ? '#d8d0c0' : '#4a4060', { scale: 2, light: on ? '#ffffff' : '#5a5070', dark: on ? '#d01818' : '#2a2238' }), badge: run.medkits });
    const nSpells = SPELL_ORDER.reduce((a, k) => a + run.spells[k], 0);
    button(rx + sw + g, y2, sw, bh, 'MAGIC', () => { magicOpen = !magicOpen; sfx('menuOpen'); }, { enabled: !busy && !dis && nSpells > 0, icon: (cx, cy, col, on) => drawIcon(ctx, 'grimoire', cx, cy, on ? '#5a2a8a' : '#3a3050', { scale: 2, light: on ? '#e8dcb8' : '#5a5070', dark: on ? '#b45aff' : '#2a2238' }), badge: nSpells });
    button(rx + 2 * (sw + g), y2, rw - 2 * (sw + g), bh, W.short.slice(0, 6), () => act('weapon'), { enabled: !busy && !dis, icon: (cx, cy, col, on) => drawIcon(ctx, KIND_ICON[W.kind], cx, cy, on ? KIND_COL[W.kind] : '#4a4060', { scale: 3 }), badge: W.ammo ? G.ammoOf(run) : undefined });
    void ico;
  }
  function drawWindowControls(rx, rw, y1, y2, bh, g) {
    const p = SW.prev || {}, choose = SW.mode === 'choose';
    if (SW.mode === 'gamble' || SW.mode === 'flip') {
      const hw = Math.floor((rw - g) / 2), on = SW.mode === 'gamble';
      button(rx, y1, hw, bh, 'SIGN', () => pickGamble('sign'), { tone: 'gold', display: 1, preset: 'gold', enabled: on, icon: (cx, cy) => drawCoinMini(cx, cy - 2, 'sign') });
      button(rx + hw + g, y1, rw - hw - g, bh, 'SKULL', () => pickGamble('skull'), { tone: 'bone', display: 1, preset: 'bone', enabled: on, icon: (cx, cy) => drawCoinMini(cx, cy - 2, 'skull') });
      button(rx, y2, rw, bh, 'COLLECT', collectGamble, { tone: 'gold', display: 2, preset: 'gold', enabled: on, sub: wallet.gamble ? fmt(wallet.gamble.stake) : '' });
      return;
    }
    const kill = p.killsTarget;
    const sub = SW.pend.mode === 'chest' ? 'LOOT' : kill ? 'KILLS' : p.targetDmg ? 'DMG ' + p.targetDmg : 'NO HIT';
    button(rx, y1, rw, bh, 'TAKE', () => takeStrike(null), { tone: kill ? 'blood' : 'gold', display: 2, preset: kill ? 'bone' : 'gold', enabled: choose, sub, pulse: choose });
    if (SW.offers && SW.offers.gamble) {
      button(rx, y2, rw, bh, 'GAMBLE ×2', openGamble, { tone: 'arcane', display: 1, preset: 'arcane', enabled: choose, sub: wallet.gamble ? fmt(wallet.gamble.stake) : '' });
    } else {
      ctx.fillStyle = PANEL_LO; ctx.fillRect(rx, y2, rw, bh);
      const msg = SW.offers && SW.offers.respin ? ['TAP A REEL', 'TO RESPIN IT'] : SW.mode === 'respin' ? ['RESPINNING'] : ['NO MORE', 'OFFERS'];
      msg.forEach((m, i) => text(ctx, m, rx + rw / 2, y2 + bh / 2 - msg.length * 5 + i * 10, SW.offers && SW.offers.respin ? GOLD : DIM, { align: 'center', style: 'outline' }));
    }
  }
  function drawCoinMini(cx, cy, face) { ctx.drawImage(coinFace(face), Math.round(cx - 8), Math.round(cy - 8), 16, 16); }

  // ------------------------------------------------------------------------------------------------ screens
  const screens = createScreens({
    ctx, VW, get H() { return H; }, get VH() { return VH; }, SPR, SYM, PAL, FX, text, textWidth, wrap, drawIcon, ditherRect, ditherFade,
    get run() { return run; }, get wallet() { return wallet; }, sfx, ENEMIES, REALMS, WEAPONS, KINDS, ROLE_TAGS, ROLE_COL, ROLE_ICON, THEME,
  });

  // ------------------------------------------------------------------------------------------------ go
  audio.build();
  if (run) { setupRealm(); }
  window.addEventListener('beforeunload', () => { saveWallet(); saveRun(); });
  const unlockTitle = () => { if (scene === 'title' && audio.ready) audio.title(); window.removeEventListener('pointerup', unlockTitle); };
  window.addEventListener('pointerup', unlockTitle);
  requestAnimationFrame(frame);
  // a handle for automated play-testing
  window.__hunter = {
    G, get run() { return run; }, get wallet() { return wallet; }, act, get busy() { return busy; }, get scene() { return scene; },
    setup: () => { G.reveal(run); setupRealm(); }, goto: r => { run.realm = r; G.enterRealm(run); setupRealm(); if (audio.ready) audio.realm(run.level.realm.id); },
    get win() { return SW ? { mode: SW.mode, offers: SW.offers, reels: SW.reels, prev: SW.prev && { killsTarget: SW.prev.killsTarget, targetDmg: SW.prev.targetDmg }, lineMult: SW.pend.lineMult } : null; },
    take: () => takeStrike(null), respin: r => doRespin(r), gamble: () => openGamble(), pick: g => pickGamble(g), collect: () => collectGamble(),
    audio, fx, get FX() { return FX; },
  };
}
