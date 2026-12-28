// Screen-space juice for the game screen (art-direction.md §7): pixel particles (coins, chunks, embers, sparks),
// strike tracers from the reels into the view, and pooled caps so nothing grows without bound. Everything is drawn as
// fillRect at 240 px wide; the CRT does the glow.

const MAXP = 96, MAXT = 16;

export function createFx() {
  const P = [], T = [];
  return {
    P, T,
    /** A burst of pixel particles. o: { n, cols, speed, up, g, life, size, floor, coin, spread } */
    burst(x, y, o = {}) {
      const n = o.n || 12, cols = o.cols || ['#ffc23a'];
      for (let i = 0; i < n; i++) {
        if (P.length >= MAXP) P.shift();
        const a = o.spread !== undefined ? -Math.PI / 2 + (Math.random() - 0.5) * o.spread : Math.random() * Math.PI * 2;
        const sp = (o.speed || 60) * (0.4 + Math.random() * 0.8);
        P.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0) * (0.6 + Math.random() * 0.6), g: o.g ?? 160,
          life: (o.life || 0.8) * (0.7 + Math.random() * 0.6), t: 0, col: cols[i % cols.length], size: o.size || 2,
          floor: o.floor ?? 9999, bounced: false, coin: !!o.coin, ph: Math.random() * 6 });
      }
    },
    /** A tracer: head white, tail coloured, from (x0, y0) to (x1, y1) over dur seconds, after delay. */
    tracer(x0, y0, x1, y1, col = '#ffc23a', dur = 0.14, delay = 0) {
      if (T.length >= MAXT) T.shift();
      T.push({ x0, y0, x1, y1, col, dur, t: -delay });
    },
    update(dt) {
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i]; p.t += dt;
        if (p.t > p.life) { P.splice(i, 1); continue; }
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y > p.floor && p.vy > 0) { if (!p.bounced) { p.bounced = true; p.vy *= -0.35; p.vx *= 0.6; p.y = p.floor; } else { p.y = p.floor; p.vy = 0; p.vx *= 0.8; } }
      }
      for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; t.t += dt; if (t.t > t.dur + 0.08) T.splice(i, 1); }
    },
    /** Draw particles whose y lies inside [y0, y1) (the view or the whole screen). */
    draw(ctx, clip) {
      for (const p of P) {
        if (clip && (p.y < clip[0] || p.y >= clip[1])) continue;
        const fade = Math.min(1, (p.life - p.t) / 0.25);
        ctx.globalAlpha = fade;
        if (p.coin) {                                   // a spinning coin: width 4 -> 2 -> 4, with a glint
          const w = Math.max(1, Math.round(Math.abs(Math.cos(p.t * 9 + p.ph)) * 4));
          ctx.fillStyle = '#7a4a1a'; ctx.fillRect(Math.round(p.x - w / 2) - 0, Math.round(p.y) + 1, w, 3);
          ctx.fillStyle = p.col; ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y), w, 3);
          if (w > 2) { ctx.fillStyle = '#fff0a0'; ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y), 1, 1); }
        } else { ctx.fillStyle = p.col; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); }
      }
      ctx.globalAlpha = 1;
      for (const t of T) {
        if (t.t < 0) continue;
        const k = Math.min(1, t.t / t.dur), hx = t.x0 + (t.x1 - t.x0) * k, hy = t.y0 + (t.y1 - t.y0) * k;
        const len = Math.hypot(t.x1 - t.x0, t.y1 - t.y0) || 1, tl = Math.min(1, 14 / len), tx = hx - (t.x1 - t.x0) * tl, ty = hy - (t.y1 - t.y0) * tl;
        const fade = t.t > t.dur ? 1 - (t.t - t.dur) / 0.08 : 1;
        ctx.globalAlpha = Math.max(0, fade);
        ctx.strokeStyle = '#07040b'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.strokeStyle = t.col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
        ctx.globalAlpha = 1;
      }
    },
    count: () => P.length,
  };
}

/** Ordered 4x4 dither: draw a rect filled where the Bayer threshold is below a (0..1). Cheap enough for bands. */
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const pats = new Map();
function pattern(ctx, col, lvl) {
  const k = col + lvl;
  let p = pats.get(k);
  if (!p) {
    const c = document.createElement('canvas'); c.width = c.height = 4;
    const x = c.getContext('2d'); x.fillStyle = col;
    for (let i = 0; i < 16; i++) if (BAY[i] < lvl) x.fillRect(i & 3, i >> 2, 1, 1);
    p = ctx.createPattern(c, 'repeat'); pats.set(k, p);
  }
  return p;
}
export function ditherRect(ctx, x, y, w, h, col, a) {
  const lvl = Math.round(Math.min(1, a) * 16);
  if (lvl <= 0) return;
  ctx.fillStyle = lvl >= 16 ? col : pattern(ctx, col, lvl);
  ctx.fillRect(x, y, w, h);
}
/** A dithered band whose density fades from a0 to a1 along its length (vertical: rows, else columns). */
export function ditherFade(ctx, x, y, w, h, col, a0, a1, vertical) {
  const n = vertical ? h : w;
  for (let k = 0; k < n; k++) {
    const a = a0 + (a1 - a0) * (k / Math.max(1, n - 1));
    if (vertical) ditherRect(ctx, x, y + k, w, 1, col, a); else ditherRect(ctx, x + k, y, 1, h, col, a);
  }
}
