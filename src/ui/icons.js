// Small pixel icons for the HUD, drawn from string bitmaps and cached per colour with an optional INK outline:
// enemy intents, role badges, attack kinds, elite crown, kill skull, and the control-button pictograms.

const B = {
  // intents (7x7)
  strike: ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
  claw: ['#..#..#', '#..#..#', '.#..#..', '.#..#.#', '..#..#.', '..#..#.', '...#..#'],
  aim: ['...#...', '.#####.', '.#...#.', '###.###', '.#...#.', '.#####.', '...#...'],
  windup: ['.#.#.#.', '#######', '#######', '#######', '.#####.', '..###..', '..###..'],
  lunge: ['#..#...', '.#..#..', '..#..#.', '...#..#', '..#..#.', '.#..#..', '#..#...'],
  heal: ['..###..', '..###..', '#######', '#######', '#######', '..###..', '..###..'],
  summon: ['.......', '..###..', '.#...#.', '#..#..#', '.#...#.', '..###..', '.......'],
  grasp: ['.#.#.#.', '.#.#.#.', '.#.#.##', '.######', '.#####.', '..####.', '..###..'],
  shroud: ['.#####.', '#.....#', '#.#.#.#', '#.....#', '#.###.#', '#.....#', '.#.#.#.'],
  move: ['...#...', '..###..', '.#.#.#.', '...#...', '...#...', '...#...', '.......'],
  idle: ['.......', '#####..', '...#...', '..#....', '.#####.', '.......', '.......'],
  fire: ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...'],
  // role badges
  fast: ['#..#...', '.#..#..', '..#..#.', '...#..#', '..#..#.', '.#..#..', '#..#...'],
  tank: ['.#####.', '#######', '#.#.#.#', '#######', '#######', '.#####.', '.#####.'],
  phase: ['.......', '.##...#', '#..#.#.', '....#..', '.##...#', '#..#.#.', '....#..'],
  ranged: ['...#...', '.#####.', '.#...#.', '###.###', '.#...#.', '.#####.', '...#...'],
  // kinds (5x5)
  blade: ['....#', '...#.', '#.#..', '.#...', '#.#..'],
  shot: ['.....', '.###.', '.###.', '.###.', '.....'],
  scatter: ['#...#', '..#..', '#...#', '..#..', '#...#'],
  heavy: ['.###.', '#####', '#####', '#####', '.###.'],
  magic: ['..#..', '.###.', '#####', '.###.', '..#..'],
  // misc
  crown: ['#.#.#.#', '#######', '#######', '.#####.'],
  skull: ['.#####.', '#######', '#..#..#', '#######', '.##.##.', '.#.#.#.', '.......'],
  hand: ['.#.#.#.', '.#.#.#.', '.#.#.###', '.#####.#', '.######.', '..####..', '..####..'],
  sigil: ['..#..', '.#.#.', '#.#.#', '.#.#.', '..#..'],
  heart: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  key: ['.##....', '#..####', '.##.#.#'],
  bolt: ['..##', '.##.', '####', '.##.', '##..'],
};
// 12x12 button pictograms (drawn with two tones: '#' main, '+' light, 'o' dark)
const BIG = {
  medkit: ['....####....', '....#oo#....', '############', '#++++++++++#', '#+++oooo+++#', '#+++o##o+++#', '#+o##++##o+#', '#+o##++##o+#', '#+++o##o+++#', '#+++oooo+++#', '#++++++++++#', '############'],
  grimoire: ['............', '.####..####.', '#++++##++++#', '#+o++##++o+#', '#++o+##+o++#', '#+++o##o+++#', '#++o+##+o++#', '#+o++##++o+#', '#++++##++++#', '#++++##++++#', '.####..####.', '............'],
};

const cache = new Map();
function render(rows, col, outline, light, dark) {
  const w = Math.max(...rows.map(r => r.length)), h = rows.length, o = outline ? 1 : 0;
  const c = document.createElement('canvas'); c.width = w + o * 2; c.height = h + o * 2;
  const x = c.getContext('2d');
  const on = (i, j) => j >= 0 && j < h && i >= 0 && i < rows[j].length && rows[j][i] !== '.';
  if (outline) {
    x.fillStyle = '#07040b';
    for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
      if (on(i, j)) continue;
      let n = false; for (let dy = -1; dy <= 1 && !n; dy++) for (let dx = -1; dx <= 1; dx++) if (on(i + dx, j + dy)) { n = true; break; }
      if (n) x.fillRect(i + o, j + o, 1, 1);
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < rows[j].length; i++) {
    const ch = rows[j][i]; if (ch === '.') continue;
    x.fillStyle = ch === '+' ? (light || col) : ch === 'o' ? (dark || col) : col;
    x.fillRect(i + o, j + o, 1, 1);
  }
  return c;
}
/** The icon canvas for a name in a colour. outline: 1-px INK ring. */
export function icon(name, col, outline = true, light, dark) {
  const k = name + '|' + col + '|' + outline + '|' + light + '|' + dark;
  let c = cache.get(k);
  if (!c) { const rows = B[name] || BIG[name]; if (!rows) return null; c = render(rows, col, outline, light, dark); cache.set(k, c); }
  return c;
}
/** Draw an icon centred on (cx, cy) at an integer scale. */
export function drawIcon(ctx, name, cx, cy, col, o = {}) {
  const c = icon(name, col, o.outline !== false, o.light, o.dark); if (!c) return 0;
  const s = o.scale || 1, w = c.width * s, h = c.height * s;
  ctx.drawImage(c, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
  return w;
}
export const ICON_NAMES = Object.keys(B).concat(Object.keys(BIG));
