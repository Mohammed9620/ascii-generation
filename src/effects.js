import {
  createPrng,
  posMod,
  clamp,
  clearBuffer,
  putCell,
  rampChar,
} from './prng.js';

const MATRIX_GLYPHS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$%&*+-=<>';

export const EFFECTS = [
  {
    id: 'fire',
    name: 'Fire',
    category: 'effect',
    type: 'effect',
    aliases: ['fire', 'flames', 'bonfire', 'inferno', 'burn', 'نار', 'لهب', 'حريق'],
    supportsDirection: false,
    interactionHint: 'Move pointer for sparks & wind draft',
    defaults: { speed: 1.0, size: 'medium', color: 'amber', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Turbulent upward-advecting multi-harmonic fire field with glowing core and rising embers.',
    interaction: 'Pointer injects wind shear and bright sparks near the cursor.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.colPhase = Array.from({ length: cols }, () => rng.next() * Math.PI * 2);
        state.embers = Array.from({ length: 14 }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 4 + rng.next() * 7,
          phase: rng.next() * Math.PI * 2,
        }));
      }

      const effT = t * state.speed;
      const ptr = state.ptr;
      const wind = ptr && ptr.active ? (ptr.x - 0.5) * 4.5 : 0;

      for (let y = 0; y < rows; y++) {
        const ny = y / Math.max(1, rows - 1); // 0 top, 1 bottom
        const heatBase = Math.pow(ny, 1.45);
        for (let x = 0; x < cols; x++) {
          const sx = x + wind * (1 - ny) * 2.5;
          const n1 = Math.sin(sx * 0.28 + effT * 4.2 + state.colPhase[x] * 0.25);
          const n2 = Math.sin(sx * 0.55 - effT * 7.4 + y * 0.42);
          const n3 = Math.cos(sx * 0.17 + y * 0.65 + effT * 5.8);
          const turb = (n1 * 0.45 + n2 * 0.35 + n3 * 0.2) * 0.32;

          let ptrBoost = 0;
          if (ptr && ptr.active) {
            const dx = x - ptr.x * cols;
            const dy = y - ptr.y * rows;
            const d = Math.hypot(dx * 0.6, dy);
            if (d < 6) ptrBoost = (1 - d / 6) * 0.45;
          }

          const intensity = clamp(heatBase * 1.15 + turb - (1 - ny) * 0.22 + ptrBoost, 0, 1);
          if (intensity > 0.14) {
            const ch = rampChar(state.charset, intensity);
            const tone = intensity > 0.8 ? 3 : intensity > 0.55 ? 2 : intensity > 0.32 ? 1 : 0;
            putCell(buf, x, y, ch, tone);
          }
        }
      }

      // Rising ember sparks
      for (let i = 0; i < state.embers.length; i++) {
        const em = state.embers[i];
        const ey = posMod(em.y - effT * em.sp, rows);
        const ex = posMod(em.x + Math.sin(effT * 3 + em.phase) * 2.4 + wind * 1.2, cols);
        if (ey < rows * 0.72) {
          putCell(buf, ex, ey, i % 2 === 0 ? '*' : '.', 3);
        }
      }
    },
  },

  {
    id: 'rain',
    name: 'Rain',
    category: 'effect',
    type: 'effect',
    aliases: ['rain', 'raining', 'rainstorm', 'storm', 'drizzle', 'drops', 'مطر', 'امطار', 'أمطار'],
    supportsDirection: true,
    interactionHint: 'Move pointer horizontally to bend wind angle',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Multi-depth parallax falling rain streaks with directional wind slant and animated ground splashes.',
    interaction: 'Horizontal pointer position dynamically tilts wind angle.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        const count = Math.max(36, Math.floor((cols * rows) / 28));
        state.drops = Array.from({ length: count }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 14 + rng.next() * 18,
          depth: rng.next(),
        }));
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;
      const ptr = state.ptr;
      const wind = ptr && ptr.active ? (ptr.x - 0.5) * 14 : dir * 4.2;
      const dropChar = wind > 1.8 ? '\\' : wind < -1.8 ? '/' : '|';

      const groundY = rows - 1;
      for (let x = 0; x < cols; x++) {
        putCell(buf, x, groundY, '_', 0);
      }

      for (let i = 0; i < state.drops.length; i++) {
        const d = state.drops[i];
        const y = posMod(d.y + effT * d.sp, rows);
        const x = posMod(d.x + effT * wind * (0.6 + d.depth * 0.6), cols);

        if (y >= groundY - 0.9) {
          // Animated splash ring at ground
          putCell(buf, x - 1, groundY, '.', 2);
          putCell(buf, x, groundY, d.depth > 0.5 ? 'o' : 'v', 3);
          putCell(buf, x + 1, groundY, '.', 2);
        } else {
          const ch = d.depth > 0.65 ? dropChar : d.depth > 0.3 ? '\'' : '.';
          const tone = d.depth > 0.72 ? 3 : d.depth > 0.35 ? 2 : 1;
          putCell(buf, x, y, ch, tone);
          if (d.depth > 0.75 && y >= 1) {
            putCell(buf, posMod(x - (wind > 1.8 ? 1 : wind < -1.8 ? -1 : 0), cols), y - 1, ':', 1);
          }
        }
      }
    },
  },

  {
    id: 'waves',
    name: 'Waves',
    category: 'effect',
    type: 'effect',
    aliases: ['waves', 'wave', 'ocean', 'sea', 'water', 'tide', 'موج', 'امواج', 'أمواج', 'بحر'],
    supportsDirection: true,
    interactionHint: 'Move or click over water to create expanding ripples',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Superimposed multi-layer ocean sine waves with crest foam and depth shading.',
    interaction: 'Pointer movement or clicks spawn expanding interference ripples.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.ripples = [];
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.ripples.push({ x: ptr.x * cols, y: ptr.y * rows, birth: t });
        if (state.ripples.length > 5) state.ripples.shift();
        ptr.burst = 0;
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;

      for (let x = 0; x < cols; x++) {
        const w1 = Math.sin(x * 0.16 - effT * 2.2 * dir) * (rows * 0.12);
        const w2 = Math.sin(x * 0.31 + effT * 1.4 * dir) * (rows * 0.06);
        const w3 = Math.cos(x * 0.09 - effT * 0.9 * dir) * (rows * 0.08);
        const surfaceY = rows * 0.44 + w1 + w2 + w3;

        for (let y = 0; y < rows; y++) {
          let ripple = 0;
          for (let r = 0; r < state.ripples.length; r++) {
            const rp = state.ripples[r];
            const age = t - rp.birth;
            if (age > 3.5) continue;
            const d = Math.hypot((x - rp.x) * 0.5, y - rp.y);
            const ring = Math.exp(-Math.pow((d - age * 10) / 2.2, 2));
            ripple += Math.sin(d * 1.8 - age * 12) * ring * (1 - age / 3.5);
          }

          const depth = y - (surfaceY + ripple * 2.4);
          if (depth < -0.5) continue;

          if (depth < 0.85) {
            putCell(buf, x, y, Math.abs(w1) > rows * 0.08 ? '^' : '~', 3);
          } else {
            const norm = clamp(1 - depth / (rows * 0.65), 0.12, 0.92);
            const shimmer = Math.sin(x * 0.24 - effT * 2.6 * dir + y * 0.8) * 0.14;
            const ch = rampChar(state.charset, clamp(norm + shimmer, 0.1, 0.95));
            const tone = depth < 3.0 ? 2 : depth < 7.5 ? 1 : 0;
            putCell(buf, x, y, ch, tone);
          }
        }
      }
    },
  },

  {
    id: 'stars',
    name: 'Stars',
    category: 'effect',
    type: 'effect',
    aliases: ['stars', 'star', 'starfield', 'galaxy', 'cosmos', 'night', 'sky', 'نجوم', 'نجمة', 'نجمه', 'فضاء'],
    supportsDirection: false,
    interactionHint: 'Glide pointer across the sky to brighten nearby stars',
    defaults: { speed: 1.0, size: 'medium', color: 'ice', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Multi-depth twinkling starfield with parallax drift and occasional shooting stars.',
    interaction: 'Pointer glides across the sky brightening and flaring nearby stars.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        const count = Math.max(42, Math.floor((cols * rows) / 24));
        state.stars = Array.from({ length: count }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          phase: rng.next() * Math.PI * 2,
          freq: 1.4 + rng.next() * 3.8,
          drift: 0.3 + rng.next() * 1.4,
          tier: rng.next(),
        }));
      }

      const effT = t * state.speed;
      const ptr = state.ptr;

      for (let i = 0; i < state.stars.length; i++) {
        const s = state.stars[i];
        const sx = posMod(s.x - effT * s.drift, cols);
        const sy = s.y;
        let bright = 0.5 + 0.5 * Math.sin(effT * s.freq + s.phase);

        if (ptr && ptr.active) {
          const d = Math.hypot((sx - ptr.x * cols) * 0.55, sy - ptr.y * rows);
          if (d < 8) bright = Math.min(1, bright + (1 - d / 8) * 0.9);
        }

        let ch = '.';
        let tone = 0;
        if (bright > 0.88 && s.tier > 0.55) {
          ch = '*';
          tone = 3;
        } else if (bright > 0.68 && s.tier > 0.3) {
          ch = '+';
          tone = 2;
        } else if (bright > 0.42) {
          ch = '.';
          tone = 1;
        } else {
          ch = ',';
          tone = 0;
        }
        putCell(buf, sx, sy, ch, tone);
      }

      // Deterministic shooting star every ~4.5s
      const shootCycle = posMod(effT, 4.5);
      if (shootCycle < 0.75) {
        const p = shootCycle / 0.75;
        const sx = cols * 0.15 + p * cols * 0.7;
        const sy = rows * 0.14 + p * rows * 0.38;
        putCell(buf, sx, sy, '*', 3);
        putCell(buf, sx - 1, sy - 0.5, '-', 2);
        putCell(buf, sx - 2, sy - 1.0, '.', 1);
      }
    },
  },

  {
    id: 'matrix',
    name: 'Matrix',
    category: 'effect',
    type: 'effect',
    aliases: ['matrix', 'digital rain', 'cyber', 'hack', 'hacker', 'code', 'ماتريكس', 'مصفوفة'],
    supportsDirection: false,
    interactionHint: 'Move pointer across columns to surge and brighten glyphs',
    defaults: { speed: 1.0, size: 'medium', color: 'matrix', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Falling digital rain streams with bright head glyphs, fading phosphor trails, and live glyph cycling.',
    interaction: 'Pointer brightens and intensifies nearby digital streams.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.streams = Array.from({ length: cols }, () => ({
          offset: rng.next() * (rows + 14),
          speed: 6 + rng.next() * 14,
          len: 5 + Math.floor(rng.next() * Math.max(6, rows * 0.55)),
          glyphSeed: Math.floor(rng.next() * 997),
        }));
      }

      const effT = t * state.speed;
      const ptr = state.ptr;
      const useCustomChars = state.charset && state.charset.length >= 2 && state.charset !== ' .:-=+*#%@';
      const glyphPool = useCustomChars ? state.charset.trim() || MATRIX_GLYPHS : MATRIX_GLYPHS;

      for (let x = 0; x < cols; x++) {
        const st = state.streams[x];
        const cycle = rows + st.len + 4;
        const headY = posMod(st.offset + effT * st.speed, cycle) - 2;
        const nearPtr = ptr && ptr.active && Math.abs(x - ptr.x * cols) < 5;

        for (let k = 0; k < st.len; k++) {
          const y = Math.floor(headY) - k;
          if (y < 0 || y >= rows) continue;
          const tick = Math.floor(effT * 8 + y * 3 + st.glyphSeed);
          const ch = glyphPool[posMod(tick + x * 7, glyphPool.length)];
          let tone = k === 0 ? 3 : k < st.len * 0.32 ? 2 : k < st.len * 0.7 ? 1 : 0;
          if (nearPtr && tone < 3) tone++;
          putCell(buf, x, y, ch, tone);
        }
      }
    },
  },

  {
    id: 'snow',
    name: 'Snow',
    category: 'effect',
    type: 'effect',
    aliases: ['snow', 'snowing', 'snowfall', 'winter', 'blizzard', 'flakes', 'ثلج', 'ثلوج'],
    supportsDirection: true,
    interactionHint: 'Move pointer through flakes for a soft swirl',
    defaults: { speed: 1.0, size: 'medium', color: 'ice', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Multi-depth drifting snowflakes with individual sine flutter and drifted snowline at the base.',
    interaction: 'Pointer creates a gentle swirling air current around nearby flakes.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        const count = Math.max(40, Math.floor((cols * rows) / 26));
        state.flakes = Array.from({ length: count }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 2.2 + rng.next() * 4.2,
          sway: 1.2 + rng.next() * 2.6,
          phase: rng.next() * Math.PI * 2,
          size: rng.next(),
        }));
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;
      const ptr = state.ptr;

      // Drifted snow mound along bottom row
      for (let x = 0; x < cols; x++) {
        const mound = Math.sin(x * 0.18 + 1.2) > 0.25 ? 2 : 1;
        for (let m = 0; m < mound; m++) {
          putCell(buf, x, rows - 1 - m, m === 0 ? '_' : '.', m === 0 ? 1 : 2);
        }
      }

      for (let i = 0; i < state.flakes.length; i++) {
        const f = state.flakes[i];
        let fy = posMod(f.y + effT * f.sp, rows - 1);
        let fx = posMod(f.x + effT * dir * 1.4 + Math.sin(effT * 1.5 + f.phase) * f.sway, cols);

        if (ptr && ptr.active) {
          const dx = fx - ptr.x * cols;
          const dy = fy - ptr.y * rows;
          const d = Math.hypot(dx * 0.6, dy);
          if (d < 8 && d > 0.1) {
            const swirl = (1 - d / 8) * 3.2;
            fx = posMod(fx + (-dy / d) * swirl, cols);
            fy = clamp(fy + (dx / d) * swirl * 0.4, 0, rows - 2);
          }
        }

        const ch = f.size > 0.72 ? '*' : f.size > 0.4 ? '+' : f.size > 0.2 ? 'o' : '.';
        const tone = f.size > 0.7 ? 3 : f.size > 0.35 ? 2 : 1;
        putCell(buf, fx, fy, ch, tone);
      }
    },
  },
];
