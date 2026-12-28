// Title attract loop, chapter cards and the death / victory screens (art-direction.md §10). Everything is drawn in
// code at 240 px wide; backgrounds are cached canvases rebuilt only when the screen height changes.

import { toCanvas } from '../gfx/paint.js';

const PAGE_MS = 6000, WIPE_MS = 170;
const BOSS_OF = { forest: 'stag', mansion: 'widow', crypt: 'waiter' };
const REALM_STYLE = {
  forest: { preset: 'bone', top: [34, 28, 74], accent: '#8ab0ff', glow: '#4a3a78' },
  mansion: { preset: 'gold', top: [70, 20, 40], accent: '#ffcf6a', glow: '#6a1a2e' },
  crypt: { preset: 'blood', top: [16, 44, 46], accent: '#ff7a2a', glow: '#2e5a4a' },
};
const BEASTS = ['ghoul', 'hound', 'cultist', 'priest', 'shade', 'servant', 'drowned', 'mass'];

export function createScreens(D) {
  const { ctx, VW, SPR, SYM, PAL, FX, text, textWidth, wrap, drawIcon, ditherRect, ditherFade } = D;
  const { INK, BRASS, TEXT, DIM, BLOOD } = PAL;
  let bg = null, bgH = 0, trees = null, logo = null, logoT = null, intro = { t0: 0, leave: 0, cb: null }, end = { t0: 0, ticks: 0 };
  const sil = {}, beastC = {};

  // ---------------------------------------------------------------------------------------------- key art
  function buildBg(H) {
    const c = document.createElement('canvas'); c.width = VW; c.height = H; const x = c.getContext('2d');
    const ramp = ['#0e0a24', '#1b1440', '#2e2260', '#4a2e72', '#7a3a6a'], hz = H - 150;
    const band = hz / (ramp.length - 0.5);
    x.fillStyle = ramp[0]; x.fillRect(0, 0, VW, hz);
    for (let i = 1; i < ramp.length; i++) { const y0 = Math.round(band * (i - 0.5)); ditherFade(x, 0, y0, VW, Math.round(band * 0.5), ramp[i], 0, 1, true); x.fillStyle = ramp[i]; x.fillRect(0, y0 + Math.round(band * 0.5), VW, Math.ceil(band * 0.5) + 1); }
    // stars
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) { const sx = r() * VW | 0, sy = r() * hz * 0.7 | 0; x.fillStyle = r() < 0.2 ? '#ffffff' : '#9a8ab8'; x.fillRect(sx, sy, 1, 1); }
    // moon with a two-ring dithered halo
    const mx = 170, my = 120, R = 34;
    for (const [rr, col, a] of [[R + 22, '#4a3a78', 0.4], [R + 11, '#9a8ab8', 0.35]]) { x.save(); x.beginPath(); x.arc(mx, my, rr, 0, Math.PI * 2); x.clip(); ditherRect(x, mx - rr, my - rr, rr * 2, rr * 2, col, a); x.restore(); }
    for (let j = -R; j <= R; j++) { const hw = Math.round(Math.sqrt(R * R - j * j)); x.fillStyle = j < -R * 0.4 ? '#fffaf0' : '#f2e8c8'; x.fillRect(mx - hw, my + j, hw * 2, 1); }
    x.fillStyle = '#d8ccb0'; for (const [cx, cy, cr] of [[-10, -8, 6], [8, 4, 8], [-4, 16, 4], [14, -14, 3]]) { x.beginPath(); x.arc(mx + cx, my + cy, cr, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#c8bca0'; x.fillRect(mx + 6, my + 6, 4, 3);
    // cloud bands (cold colours only)
    for (const [cy, w, col] of [[96, 120, '#2e2260'], [140, 160, '#4a3a7a'], [170, 100, '#2e2260']]) ditherRect(x, 0, cy, VW, 3, col, 0.5), ditherRect(x, 20, cy + 3, w, 2, col, 0.7);
    // ground
    x.fillStyle = '#0a0816'; x.fillRect(0, hz, VW, H - hz);
    return c;
  }
  function buildTrees(H) {
    const mk = (col, seed, hMin, hMax, n) => {
      const c = document.createElement('canvas'); c.width = 480; c.height = H; const x = c.getContext('2d'); x.fillStyle = col;
      let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const base = H - 150;
      x.fillRect(0, base, 480, H - base);
      for (let i = 0; i < n; i++) {
        const tx = r() * 480, th = hMin + r() * (hMax - hMin), tw = 3 + r() * 4;
        for (const off of [0, -480, 480]) {
          const X = tx + off;
          x.fillRect(Math.round(X - tw / 2), Math.round(base - th), Math.round(tw), Math.round(th) + 2);
          for (let b = 0; b < 6; b++) { const by = base - th * (0.35 + b * 0.11), bl = (1 - b * 0.14) * th * 0.28, d = b % 2 ? 1 : -1; x.beginPath(); x.moveTo(X, by); x.lineTo(X + d * bl, by - bl * 0.6); x.lineTo(X + d * bl * 0.9, by - bl * 0.45); x.lineTo(X, by + 4); x.fill(); }
        }
      }
      return c;
    };
    return [mk('#221c4a', 11, 70, 120, 12), mk('#161232', 23, 90, 150, 9), mk('#0c0a1c', 37, 120, 190, 6)];
  }
  function buildLogo() {
    const c = document.createElement('canvas'); c.width = VW; c.height = 90; const x = c.getContext('2d');
    text(x, 'ONE-ARMED', VW / 2, 4, TEXT, { align: 'center', style: 'display', scale: 3, preset: 'gold' });
    text(x, 'HUNTER', VW / 2, 30, TEXT, { align: 'center', style: 'display', scale: 5, preset: 'blood' });
    return c;
  }
  function hunter(x0, y0, now) {   // a long coat, a hat, a rifle on the shoulder and a lantern that glows
    const c = ctx, k = '#04020a';
    // the rise
    c.fillStyle = k; c.beginPath(); c.moveTo(x0 - 70, y0 + 46); c.quadraticCurveTo(x0, y0 + 22, x0 + 80, y0 + 46); c.lineTo(x0 + 80, y0 + 200); c.lineTo(x0 - 70, y0 + 200); c.fill();
    // lantern light cone, dithered and flickering
    const fl = 0.75 + Math.sin(now / 70) * 0.06 + Math.sin(now / 23) * 0.04;
    c.save(); c.beginPath(); c.moveTo(x0 + 14, y0 + 20); c.lineTo(x0 + 60, y0 + 46); c.lineTo(x0 - 8, y0 + 46); c.closePath(); c.clip(); ditherRect(c, x0 - 10, y0 + 18, 72, 30, '#ffb547', 0.25 * fl); c.restore();
    c.save(); c.beginPath(); c.arc(x0 + 14, y0 + 20, 14, 0, Math.PI * 2); c.clip(); ditherRect(c, x0, y0 + 6, 28, 28, '#ffb547', 0.3 * fl); c.restore();
    c.fillStyle = k;
    c.fillRect(x0 - 3, y0 - 30, 7, 2); c.fillRect(x0 - 2, y0 - 34, 5, 4);            // hat
    c.fillRect(x0 - 2, y0 - 28, 5, 5);                                                  // head
    c.beginPath(); c.moveTo(x0 - 5, y0 - 23); c.lineTo(x0 + 6, y0 - 23); c.lineTo(x0 + 10, y0 + 12); c.lineTo(x0 + 4, y0 + 10); c.lineTo(x0 + 3, y0 + 32); c.lineTo(x0 - 1, y0 + 32); c.lineTo(x0 - 2, y0 + 10); c.lineTo(x0 - 9, y0 + 12); c.fill();   // coat
    c.fillRect(x0 - 12, y0 - 24, 24, 2); c.save(); c.translate(x0 - 4, y0 - 22); c.rotate(-0.55); c.fillRect(-2, -24, 2, 30); c.restore();   // rifle on the shoulder
    c.fillRect(x0 + 7, y0 - 10, 2, 22);                                                 // arm to the lantern
    c.fillStyle = '#ffd890'; c.fillRect(x0 + 12, y0 + 14, 4, 5); c.fillStyle = '#ffb547'; c.fillRect(x0 + 11, y0 + 13, 6, 1); c.fillRect(x0 + 11, y0 + 19, 6, 1);
  }
  function wipe(k) {   // blinds: 8 strips closed by k (0..1)
    if (k <= 0) return;
    const H = D.H, sh = Math.ceil(H / 8);
    ctx.fillStyle = INK; for (let i = 0; i < 8; i++) ctx.fillRect(0, i * sh, VW, Math.ceil(sh * Math.min(1, k)));
  }
  function led(s, x, y) { const w = textWidth(s); ctx.globalAlpha = 0.35; text(ctx, s, x - w / 2 - 1, y, '#ff3a1a', { shadow: null }); text(ctx, s, x - w / 2 + 1, y, '#ff3a1a', { shadow: null }); ctx.globalAlpha = 1; text(ctx, s, x - w / 2, y, '#ffb090', { shadow: null }); }
  function beast(look) {
    if (beastC[look]) return beastC[look];
    const s = SPR[look]; if (!s) return null;
    return (beastC[look] = toCanvas(s.img));
  }
  function silhouette(look) {
    if (sil[look]) return sil[look];
    const s = SPR[look]; if (!s) return null;
    const img = s.img, c = document.createElement('canvas'); c.width = img.w; c.height = img.h;
    const x = c.getContext('2d'), id = x.createImageData(img.w, img.h), d = new Uint32Array(id.data.buffer);
    for (let i = 0; i < img.data.length; i++) {
      const p = img.data[i], a = p >>> 24;
      if (!a) continue;
      d[i] = a === 254 || a === 252 ? ((p & 0xffffff) | 0xff000000) >>> 0 : 0xff0b040a;
    }
    x.putImageData(id, 0, 0);
    return (sil[look] = c);
  }

  function drawTitle(now) {
    const H = D.H, wallet = D.wallet, run = D.run;
    if (!bg || bgH !== H) { bg = buildBg(H); trees = buildTrees(H); bgH = H; logo = buildLogo(); logoT = document.createElement('canvas'); logoT.width = VW; logoT.height = 90; }
    ctx.drawImage(bg, 0, 0);
    const f = now / 16.7;
    [0.05, 0.1, 0.2].forEach((sp, i) => { const off = -((f * sp) % 480); ctx.drawImage(trees[i], off, i * 10); ctx.drawImage(trees[i], off + 480, i * 10); });
    const fy = H - 170 + Math.sin(now / 2000) * 3;
    ditherRect(ctx, 0, fy, VW, 2, '#4a3a78', 0.3); ditherRect(ctx, ((f * 0.3) % VW) - VW, fy + 8, VW * 2, 2, '#4a3a78', 0.3);
    const cyc = now % (PAGE_MS * 4), page = Math.floor(cyc / PAGE_MS), inPage = cyc % PAGE_MS;
    if (page === 0) hunter(70, H - 150, now);
    else { ctx.fillStyle = 'rgba(7,4,11,0.72)'; ctx.fillRect(10, 100, VW - 20, H - 210); ctx.fillStyle = BRASS[2]; ctx.fillRect(10, 100, VW - 20, 1); ctx.fillRect(10, H - 111, VW - 20, 1); }
    // logo with a glint and growing drips
    const lx = logoT.getContext('2d'); lx.clearRect(0, 0, VW, 90); lx.drawImage(logo, 0, 0);
    const g = (now % 4000) / 4000 * (VW + 80) - 40;
    lx.globalCompositeOperation = 'source-atop'; lx.fillStyle = 'rgba(255,255,255,0.85)'; lx.beginPath(); lx.moveTo(g, 0); lx.lineTo(g + 4, 0); lx.lineTo(g - 26, 90); lx.lineTo(g - 30, 90); lx.fill(); lx.globalCompositeOperation = 'source-over';
    ctx.drawImage(logoT, 0, 22);
    const drip = Math.floor((now % 6000) / 333);
    ctx.fillStyle = BLOOD; for (const [dx, k] of [[64, 1], [101, 0.6], [139, 0.8], [176, 0.5]]) { const len = Math.floor(drip * k); if (len) { ctx.fillRect(dx, 22 + 30 + 35 + 1, 2, len); ctx.fillRect(dx, 22 + 30 + 35 + 1 + len, 2, 2); } }
    text(ctx, 'A DUNGEON CRAWL ON FIVE REELS', VW / 2, 92, '#c8bce0', { align: 'center', style: 'outline' });
    if (page === 1) pageHow(H); else if (page === 2) pageBeast(H, Math.floor(now / (PAGE_MS * 4))); else if (page === 3) pagePay(H);
    // tap to begin, credit, small print
    if (f % 48 < 32) text(ctx, run ? 'TAP TO CONTINUE' : 'TAP TO BEGIN', VW / 2, H - 84, TEXT, { align: 'center', style: 'display', scale: 2, preset: 'bone' });
    ctx.fillStyle = '#1a0604'; ctx.fillRect(VW / 2 - 50, H - 59, 100, 12);
    led('CREDIT ' + Math.round(wallet.balance).toLocaleString('en-US'), VW / 2, H - 56);
    text(ctx, 'DEMO PLAY • NO REAL MONEY • RTP 96.00%', VW / 2, H - 26, DIM, { align: 'center' });
    text(ctx, matchMedia('(pointer: coarse)').matches ? 'TAP AN ENEMY TO AIM AT IT' : 'WASD MOVE • SPACE ATTACK • H HEAL', VW / 2, H - 14, '#6a5a8e', { align: 'center' });
    // blinds between pages
    wipe(inPage > PAGE_MS - WIPE_MS ? (inPage - (PAGE_MS - WIPE_MS)) / WIPE_MS : inPage < WIPE_MS && now > PAGE_MS ? 1 - inPage / WIPE_MS : 0);
  }
  function pageHow(H) {
    text(ctx, 'HOW TO PLAY', VW / 2, 108, TEXT, { align: 'center', style: 'display', scale: 2, preset: 'gold' });
    const rows = [['sword', 'WALKING COSTS NO SPIN', 'But when you step, the dark moves too.'], ['fire', 'EVERY FIGHT IS A SPIN', 'The middle row strikes your target.'], ['chest', 'EVERY CHEST IS A SPIN', 'Keys, rounds and black magic inside.']];
    const gap = Math.min(52, (H - 240) / 3);
    rows.forEach(([s, t, sub], i) => {
      const y = 132 + i * gap;
      if (s === 'chest') ctx.drawImage(beastC.chest || (beastC.chest = toCanvas(SPR.chest.img)), 18, y - 4, 36, 36); else ctx.drawImage(SYM[s], 20, y);
      text(ctx, t, 58, y + 4, BRASS[3], { style: 'outline' });
      wrap(sub, 160).slice(0, 2).forEach((l, j) => text(ctx, l, 58, y + 15 + j * 9, '#c8bce0', { style: 'outline' }));
    });
  }
  function pageBeast(H, n) {
    const key = BEASTS[n % BEASTS.length], E = D.ENEMIES[key], img = beast(E.look);
    text(ctx, 'BESTIARY', VW / 2, 106, DIM, { align: 'center', space: 1 });
    if (img) {
      const s = Math.min(2, (H - 300) / img.height), w = img.width * s, h = img.height * s, cy = 120 + h / 2 + 8;
      ctx.save(); ctx.beginPath(); ctx.ellipse(VW / 2, cy + h * 0.35, w * 0.42, 10, 0, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.arc(VW / 2, cy, h * 0.5, 0, Math.PI * 2); ctx.clip(); ditherRect(ctx, VW / 2 - h, cy - h, h * 2, h * 2, D.ROLE_COL(E.role), 0.12); ctx.restore();
      ctx.imageSmoothingEnabled = false; ctx.drawImage(img, Math.round(VW / 2 - w / 2), Math.round(cy - h / 2), Math.round(w), Math.round(h));
      const ty = cy + h / 2 + 2;
      text(ctx, E.name, VW / 2, ty, TEXT, { align: 'center', style: 'display', scale: textWidth(E.name, 2) > 220 ? 1 : 2, preset: 'gold' });
      if (E.role) { const t = D.ROLE_TAGS[E.role]; const tw = textWidth(t); drawIcon(ctx, D.ROLE_ICON[E.role], VW / 2 - tw / 2 - 7, ty + 23, D.ROLE_COL(E.role)); text(ctx, t, VW / 2 + 3, ty + 20, D.ROLE_COL(E.role), { align: 'center', style: 'outline' }); }
      let x = 28; const ky = ty + 32;
      text(ctx, 'WEAK ×2', x, ky, BRASS[3], { style: 'outline' }); x += 46;
      for (const k of E.weak || []) { drawIcon(ctx, k, x, ky + 3, BRASS[3]); x += 9; }
      x = 132; text(ctx, 'RESISTS ½', x, ky, '#8890a8', { style: 'outline' }); x += 58;
      for (const k of E.resist || []) { drawIcon(ctx, k, x, ky + 3, '#8890a8'); x += 9; }
      if (E.tell) wrap(E.tell, 200).slice(0, 2).forEach((l, j) => text(ctx, l, VW / 2, ky + 13 + j * 9, '#c8bce0', { align: 'center', style: 'outline' }));
    }
  }
  function pagePay(H) {
    text(ctx, 'THE REELS FIGHT', VW / 2, 108, TEXT, { align: 'center', style: 'display', scale: 2, preset: 'gold' });
    const rows = [['sword', 'BLADE: THE SABRE STRIKES'], ['fire', 'GUNSHOT: THE GUNS FIRE'], ['shield', 'LANTERN: WARDS YOUR BLOOD'], ['flask', 'LAUDANUM: HEALS'], ['tome', 'TOME: BURNS AND STUNS'], ['crown', 'ELDER SIGN: CRIT x2']];
    const gap = Math.min(30, (H - 236) / rows.length);
    rows.forEach(([s, t], i) => { const y = 128 + i * gap; ctx.drawImage(SYM[s], 26, y, 26, 26); text(ctx, t, 60, y + 9, '#e8dcb8', { style: 'outline' }); });
  }

  // ---------------------------------------------------------------------------------------------- chapter card
  function enterIntro(now) { intro = { t0: now, leave: 0, cb: null }; }
  function introLeaving() { return !!intro.leave; }
  function leaveIntro(now, cb) { intro.leave = now; intro.cb = cb; }
  function drawIntro(now) {
    const H = D.H, run = D.run, r = run.level.realm, st = REALM_STYLE[r.id] || REALM_STYLE.forest;
    // the realm's fog colour down to ink, dithered
    const top = `rgb(${st.top.join(',')})`;
    ctx.fillStyle = INK; ctx.fillRect(0, 0, VW, H);
    ditherFade(ctx, 0, 0, VW, Math.round(H * 0.75), top, 1, 0, true);
    // the guardian as a silhouette with glowing eyes, breathing
    const look = BOSS_OF[r.id], s = silhouette(look);
    if (s) {
      const sc = Math.min(2, 190 / s.height) * (1 + 0.01 * (1 + Math.sin(now / 700))), w = s.width * sc, h = s.height * sc, cy = H / 2 - 30;
      ctx.save(); ctx.beginPath(); ctx.arc(VW / 2, cy, Math.min(110, h * 0.55), 0, Math.PI * 2); ctx.clip(); ditherRect(ctx, 0, cy - 120, VW, 240, st.glow, 0.45); ctx.restore();
      ctx.imageSmoothingEnabled = false; ctx.drawImage(s, Math.round(VW / 2 - w / 2), Math.round(cy - h / 2), Math.round(w), Math.round(h));
    }
    text(ctx, r.sub.toUpperCase(), VW / 2, 40, DIM, { align: 'center', space: 1 });
    const sc = textWidth(r.name, 3) <= 228 ? 3 : 2;
    text(ctx, r.name, VW / 2, 54, TEXT, { align: 'center', style: 'display', scale: sc, preset: st.preset });
    wrap(r.intro, 210).forEach((l, i) => text(ctx, l, VW / 2, 54 + sc * 7 + 10 + i * 10, TEXT, { align: 'center', style: 'outline' }));
    // objectives as icon rows
    const oy = H - 118;
    ctx.fillStyle = 'rgba(7,4,11,0.7)'; ctx.fillRect(30, oy - 6, VW - 60, 44);
    const rows = [['key', BRASS[3], 'BRASS KEY', 'IN A CHEST'], ['key', '#f0e8d8', 'BONE KEY', 'IN A CHEST'], ['skull', BLOOD, 'GUARDIAN', 'BARS THE WAY OUT']];
    rows.forEach(([ic, col, a, b], i) => { const y = oy + i * 13; drawIcon(ctx, ic, 44, y + 3, col, { scale: ic === 'key' ? 2 : 1 }); text(ctx, a, 58, y, col, { style: 'outline' }); text(ctx, b, VW - 38, y, '#c8bce0', { style: 'outline', align: 'right' }); });
    if ((now / 16.7) % 48 < 32) text(ctx, 'TAP TO ENTER', VW / 2, H - 56, TEXT, { align: 'center', style: 'display', scale: 2, preset: 'bone' });
    // blinds in, iris out
    const a = now - intro.t0; if (a < WIPE_MS) wipe(1 - a / WIPE_MS);
    if (intro.leave) {
      const k = Math.min(1, (now - intro.leave) / 233), rr = (1 - k) * 300;
      ctx.fillStyle = INK; ctx.beginPath(); ctx.rect(0, 0, VW, H); ctx.arc(VW / 2, H / 2 - 30, Math.max(0.1, rr), 0, Math.PI * 2, true); ctx.fill();
      if (k >= 1 && intro.cb) { const cb = intro.cb; intro.cb = null; intro.leave = 0; cb(); }
    }
  }

  // ---------------------------------------------------------------------------------------------- death and victory
  function enterEnd(now, won) { end = { t0: now, ticks: 0, won }; }
  const endReady = now => now - end.t0 > 1200;
  function drawEnd(now, won) {
    const H = D.H, run = D.run, a = now - end.t0;
    ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.globalAlpha = 0.7; ctx.fillRect(0, 0, VW, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = won ? 'rgba(14,8,4,0.72)' : 'rgba(42,0,6,0.72)'; ctx.fillRect(0, 0, VW, H);
    const drop = Math.min(1, a / 300), y = -40 + 110 * (1 - Math.pow(1 - drop, 3)) + (drop >= 1 && a < 420 ? Math.sin(a / 15) * 4 : 0);
    if (won) {
      text(ctx, 'THE SEAL HOLDS', VW / 2, y, TEXT, { align: 'center', style: 'display', scale: textWidth('THE SEAL HOLDS', 3) <= 230 ? 3 : 2, preset: 'gold' });
      if (a < 2400 && Math.floor(a / 120) !== Math.floor((a - 17) / 120)) FX.burst(VW / 2, H - 120, { n: 6, cols: [BRASS[3], BRASS[4], BRASS[2]], speed: 60, up: 180, g: 220, coin: true, life: 1.8, spread: 1.4 });
    } else text(ctx, 'YOU DIED', VW / 2, y, TEXT, { align: 'center', style: 'display', scale: 4, preset: 'blood' });
    const st = run.stats;
    const rows = [['REALM', D.REALMS[run.realm].name.toUpperCase()], ['KILLS', st.kills], ['CHESTS', st.chests], ['SPINS', st.spins], ['DAMAGE DEALT', st.dealt], ['DAMAGE TAKEN', st.taken], ['STEPS', st.steps]];
    const shown = Math.max(0, Math.floor((a - 350) / 100));
    if (shown > end.ticks && end.ticks < rows.length) { end.ticks = Math.min(rows.length, shown); D.sfx('tick'); }
    rows.slice(0, end.ticks).forEach(([k, v], i) => { text(ctx, k, 36, 122 + i * 13, DIM, { style: 'outline' }); text(ctx, String(v), VW - 36, 122 + i * 13, TEXT, { align: 'right', style: 'outline' }); });
    if (a > 1200) {
      text(ctx, 'CREDITS ARE KEPT BETWEEN RUNS', VW / 2, 122 + 7 * 13 + 10, DIM, { align: 'center', style: 'outline' });
      if ((now / 16.7) % 48 < 32) text(ctx, 'TAP TO BEGIN AGAIN', VW / 2, H - 60, TEXT, { align: 'center', style: 'display', scale: 2, preset: won ? 'gold' : 'bone' });
    }
  }

  return { drawTitle, enterIntro, drawIntro, introLeaving, leaveIntro, enterEnd, drawEnd, endReady };
}
