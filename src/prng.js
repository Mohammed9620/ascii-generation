// Deterministic 32-bit Mulberry32 PRNG + shared grid raster helpers.
// Matches the Python engine's Mulberry32 and integer/modulo semantics identically.

export const ASPECT = 0.5;
export const DEFAULT_FPS = 20;

export function createPrng(seed = 1337) {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a) >>> 0;
      t = (((t + Math.imul(t ^ (t >>> 7), 61 | t)) >>> 0) ^ t) >>> 0;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + this.next() * (max - min);
    },
    int(min, maxExclusive) {
      return min + Math.floor(this.next() * (maxExclusive - min));
    },
  };
}

export function posMod(a, m) {
  return ((a % m) + m) % m;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createBuffer(cols, rows) {
  const size = cols * rows;
  return {
    cols,
    rows,
    chars: new Array(size).fill(' '),
    tones: new Int8Array(size).fill(-1),
    rgbs: null,
  };
}

export function clearBuffer(buf) {
  buf.chars.fill(' ');
  buf.tones.fill(-1);
  if (buf.rgbs) buf.rgbs.fill(null);
}

export function putCell(buf, x, y, ch, tone = 2, rgb = null) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || ix >= buf.cols || iy < 0 || iy >= buf.rows) return;
  const idx = iy * buf.cols + ix;
  buf.chars[idx] = ch;
  buf.tones[idx] = tone;
  if (rgb && buf.rgbs) buf.rgbs[idx] = rgb;
}

const MIRROR_MAP = {
  '<': '>',
  '>': '<',
  '/': '\\',
  '\\': '/',
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
};

export function mirrorLine(line) {
  let out = '';
  for (let i = line.length - 1; i >= 0; i--) {
    const ch = line[i];
    out += MIRROR_MAP[ch] || ch;
  }
  return out;
}

export function drawSprite(buf, lines, cx, cy, tone = 2, flipX = false, accentChars = null) {
  const h = lines.length;
  const w = lines.reduce((m, s) => Math.max(m, s.length), 0);
  const startX = Math.floor(cx - w / 2);
  const startY = Math.floor(cy - h / 2);

  for (let row = 0; row < h; row++) {
    const raw = lines[row];
    const line = flipX ? mirrorLine(raw.padEnd(w, ' ')) : raw;
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === ' ') continue;
      const cellTone = accentChars && accentChars.includes(ch) ? 3 : tone;
      putCell(buf, startX + col, startY + row, ch, cellTone);
    }
  }
}

export function rampChar(charset, value) {
  const len = charset.length;
  if (len <= 1) return charset[0] || '#';
  const idx = clamp(Math.floor(value * (len - 1) + 0.5), 0, len - 1);
  return charset[idx];
}

export function bufferToText(buf) {
  const rows = [];
  for (let r = 0; r < buf.rows; r++) {
    const off = r * buf.cols;
    rows.push(buf.chars.slice(off, off + buf.cols).join(''));
  }
  return rows.join('\n');
}
