// Bitmap text for the 2D canvas, from the One-Armed Hero arcade font. Tinted copies are cached per colour.
//
// Three styles (art-direction.md §4), chosen with o.style:
//   'body'    (default) 1-px drop shadow in INK
//   'outline' 8-way 1-px INK outline, then the fill: anything drawn over the 3D view
//   'display' 2-tone vertical fill (light top rows, a dither row, base bottom rows), 1-px INK outline at the final
//             scale and a 2-px offset shadow in the preset's dark colour. o.preset: gold | blood | bone | arcane | acid
//             | ward, or [light, base, shadow].
// Outline and display strings are rendered once into a cached canvas (LRU), so drawing them every frame is cheap.

import { buildFont, textWidth as tw, wrap as wr, GLYPH_H } from '../gfx/font.js';

let font = null, base = null;
const tints = new Map();
const INK = '#07040b';
export const PRESETS = {
  gold: ['#fff0a0', '#ffc23a', '#7a4a1a'],
  blood: ['#ff8a6a', '#e8242e', '#4a0810'],
  bone: ['#ffffff', '#e8dcb8', '#4a3a2a'],
  arcane: ['#f0c8ff', '#b45aff', '#2a0a4a'],
  acid: ['#e8ffc0', '#9cff5a', '#1a4a0a'],
  ward: ['#e0f4ff', '#5ab0ff', '#0a2a4a'],
  ember: ['#ffe0a0', '#ff7a2a', '#4a1404'],
};

export function initText() {
  font = buildFont();
  base = document.createElement('canvas'); base.width = font.w; base.height = font.h;
  const ctx = base.getContext('2d'), id = ctx.createImageData(font.w, font.h);
  id.data.set(font.albedo); ctx.putImageData(id, 0, 0);
}
function tinted(col) {
  let c = tints.get(col);
  if (!c) {
    c = document.createElement('canvas'); c.width = font.w; c.height = font.h;
    const x = c.getContext('2d'); x.drawImage(base, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, font.w, font.h);
    tints.set(col, c);
  }
  return c;
}
/** The font sheet with a two-tone vertical fill: glyph rows 0-2 light, row 3 dithered, rows 4-6 base. */
function twoTone(light, baseCol) {
  const k = 'tt|' + light + '|' + baseCol;
  let c = tints.get(k);
  if (!c) {
    c = document.createElement('canvas'); c.width = font.w; c.height = font.h;
    const x = c.getContext('2d'); x.drawImage(base, 0, 0); x.globalCompositeOperation = 'source-in';
    x.fillStyle = baseCol; x.fillRect(0, 0, font.w, font.h);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = light; x.fillRect(0, 0, font.w, 4);                       // glyphs start at row 1
    for (let i = 0; i < font.w; i += 2) x.fillRect(i, 4, 1, 1);            // the dither row
    tints.set(k, c);
  }
  return c;
}
export const textWidth = (s, scale = 1) => tw(font, s, scale);
export const wrap = (s, w, scale = 1) => wr(font, s, w, scale);
export const LINE_H = GLYPH_H + 2;

const cache = new Map();
function cached(key, w, h, paint) {
  let c = cache.get(key);
  if (c) { cache.delete(key); cache.set(key, c); return c; }
  c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h);
  paint(c.getContext('2d'));
  cache.set(key, c);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return c;
}

/**
 * Draw text. align: 'left' | 'center' | 'right'. shadow: colour of a 1px drop shadow, or null (body style).
 * o.style: 'body' | 'outline' | 'display'; o.preset for display; o.space: extra letter spacing in px.
 * Returns the width drawn.
 */
export function text(ctx, s, x, y, col = '#f3e6c9', o = {}) {
  const scale = o.scale || 1, str = String(s).toUpperCase(), sp = o.space || 0;
  const w = textWidth(str, scale) + Math.max(0, str.length - 1) * sp;
  const cx = Math.round(o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x);
  y = Math.round(y);
  const style = o.style || 'body';
  if (style === 'outline') {
    const img = cached(`o|${col}|${scale}|${sp}|${str}`, w + 2, GLYPH_H * scale + 2, c => {
      const ink = tinted(INK);
      for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) draw(c, str, dx, dy, ink, scale, sp);
      draw(c, str, 1, 1, tinted(col), scale, sp);
    });
    ctx.drawImage(img, cx - 1, y - 1);
    return w;
  }
  if (style === 'display') {
    const P = Array.isArray(o.preset) ? o.preset : PRESETS[o.preset || 'gold'];
    const sh = Math.max(1, Math.round(scale * 0.67));
    const img = cached(`d|${P.join()}|${scale}|${sp}|${str}`, w + 2 + sh, GLYPH_H * scale + 2 + sh, c => {
      const ink = tinted(INK), dark = tinted(P[2]);
      draw(c, str, 1 + sh, 1 + sh, dark, scale, sp);
      for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) draw(c, str, dx, dy, ink, scale, sp);
      draw(c, str, 1, 1, twoTone(P[0], P[1]), scale, sp);
    });
    ctx.drawImage(img, cx - 1, y - 1);
    return w;
  }
  if (o.shadow !== null) draw(ctx, str, cx + scale, y + scale, tinted(o.shadow || INK), scale, sp);
  draw(ctx, str, cx, y, tinted(col), scale, sp);
  return w;
}
function draw(ctx, str, x, y, img, scale, sp = 0) {
  for (const ch of str) {
    const g = font.glyphs[ch];
    if (g) { ctx.drawImage(img, g.x, 1, g.w, GLYPH_H, x, y, g.w * scale, GLYPH_H * scale); x += (g.w + 1) * scale + sp; }
    else x += 4 * scale + sp;
  }
}
