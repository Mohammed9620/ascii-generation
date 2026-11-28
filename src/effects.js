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
    interactionHint: 'Move pointer to whip flames & launch sparks',
    defaults: { speed: 1.0, size: 'medium', color: 'amber', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Full-canvas turbulent rising inferno with multi-octave upward advecting flame tongues and 26 buoyant flying embers.',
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
        state.embers = Array.from({ length: 26 }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 5 + rng.next() * 9,
          phase: rng.next() * Math.PI * 2,
          big: rng.next() > 0.55,
        }));
      }

      const effT = t * state.speed;
      const ptr = state.ptr;
      const wind = ptr && ptr.active ? (ptr.x - 0.5) * 6.0 : Math.sin(effT * 1.1) * 1.1;
      const denom = Math.max(1, rows - 1);

      for (let y = 0; y < rows; y++) {
        const ny = y / denom; // 0 top, 1 bottom
        const heatBase = Math.pow(ny, 1.28);
        for (let x = 0; x < cols; x++) {
          const sx = x + wind * (1 - ny) * 3.0;
          const n1 = Math.sin(sx * 0.25 + effT * 4.8 + state.colPhase[x] * 0.3);
          const n2 = Math.sin(sx * 0.52 - effT * 8.4 + y * 0.48);
          const n3 = Math.cos(sx * 0.16 + y * 0.72 + effT * 6.4);
          const tongue = Math.sin(sx * 0.11 - effT * 2.2) * 0.16;
          const turb = (n1 * 0.42 + n2 * 0.36 + n3 * 0.22) * 0.34 + tongue;

          let ptrBoost = 0;
          if (ptr && ptr.active) {
            const d = Math.hypot((x - ptr.x * cols) * 0.55, y - ptr.y * rows);
            if (d < 7) ptrBoost = (1 - d / 7) * 0.5;
          }

          const intensity = clamp(heatBase * 1.22 + turb - (1 - ny) * 0.18 + ptrBoost, 0, 1);
          if (intensity > 0.14) {
            const ch = rampChar(state.charset, intensity);
            const tone = intensity > 0.80 ? 3 : intensity > 0.54 ? 2 : intensity > 0.30 ? 1 : 0;
            putCell(buf, x, y, ch, tone);
          }
        }
      }

      for (let i = 0; i < state.embers.length; i++) {
        const em = state.embers[i];
        const ey = posMod(em.y - effT * em.sp, rows);
        const ex = posMod(em.x + Math.sin(effT * 3.4 + em.phase) * 2.8 + wind * 1.5, cols);
        if (ey < rows * 0.78) {
          putCell(buf, ex, ey, em.big ? '*' : '.', em.big ? 3 : 2);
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
    interactionHint: 'Move pointer horizontally to bend storm wind',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: '3-layer parallax rainstorm with velocity-slanted streaks, expanding ground splash ripples, and distant lightning.',
    interaction: 'Horizontal pointer dynamically tilts wind angle and storm intensity.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        const count = Math.max(54, Math.floor((cols * rows) / 20));
        state.drops = Array.from({ length: count }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 14 + rng.next() * 22,
          depth: rng.next(),
        }));
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;
      const ptr = state.ptr;
      const wind = ptr && ptr.active ? (ptr.x - 0.5) * 16 : dir * 4.8;
      const dropChar = wind > 1.8 ? '\\' : wind < -1.8 ? '/' : '|';
      const stepX = wind > 1.8 ? 1 : wind < -1.8 ? -1 : 0;

      const groundY = rows - 1;
      for (let x = 0; x < cols; x++) {
        putCell(buf, x, groundY, '_', 0);
      }

      for (let i = 0; i < state.drops.length; i++) {
        const d = state.drops[i];
        const y = posMod(d.y + effT * d.sp, rows);
        const x = posMod(d.x + effT * wind * (0.55 + d.depth * 0.65), cols);

        if (y >= groundY - 1.1) {
          // Multi-cell expanding splash crown at puddle surface
          putCell(buf, x - 2, groundY, '.', 1);
          putCell(buf, x - 1, groundY, '(', 2);
          putCell(buf, x, groundY, d.depth > 0.5 ? 'o' : 'v', 3);
          putCell(buf, x + 1, groundY, ')', 2);
          putCell(buf, x + 2, groundY, '.', 1);
        } else {
          const ch = d.depth > 0.62 ? dropChar : d.depth > 0.28 ? '\'' : '.';
          const tone = d.depth > 0.72 ? 3 : d.depth > 0.34 ? 2 : 1;
          putCell(buf, x, y, ch, tone);
          if (d.depth > 0.68 && y >= 1) {
            putCell(buf, posMod(x - stepX, cols), y - 1, dropChar, 2);
          }
          if (d.depth > 0.85 && y >= 2) {
            putCell(buf, posMod(x - stepX * 2, cols), y - 2, ':', 1);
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
    interactionHint: 'Click/tap water to send expanding concentric ripples',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Multi-crest rolling ocean swell with curling foam caps, rising sea spray, deep shaded troughs, and interactive ripples.',
    interaction: 'Clicks launch expanding interference ripples across the ocean swell.',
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

      // Distant background swell line
      for (let x = 0; x < cols; x++) {
        const bgY = rows * 0.26 + Math.sin(x * 0.13 - effT * 1.1 * dir) * (rows * 0.06);
        putCell(buf, x, bgY, '~', 0);
      }

      // Main volumetric ocean surface + curling foam & deep troughs
      for (let x = 0; x < cols; x++) {
        const w1 = Math.sin(x * 0.15 - effT * 2.4 * dir) * (rows * 0.14);
        const w2 = Math.sin(x * 0.29 + effT * 1.5 * dir) * (rows * 0.07);
        const w3 = Math.cos(x * 0.08 - effT * 0.95 * dir) * (rows * 0.08);
        const surfaceY = rows * 0.42 + w1 + w2 + w3;

        // Sea spray above highest wave crests
        if (w1 < -rows * 0.10 && (x + Math.floor(effT * 8)) % 4 === 0) {
          putCell(buf, x, surfaceY - 1.5, '.', 3);
        }

        for (let y = 0; y < rows; y++) {
          let ripple = 0;
          for (let r = 0; r < state.ripples.length; r++) {
            const rp = state.ripples[r];
            const age = t - rp.birth;
            if (age > 3.5) continue;
            const d = Math.hypot((x - rp.x) * 0.5, y - rp.y);
            const ring = Math.exp(-Math.pow((d - age * 11) / 2.2, 2));
            ripple += Math.sin(d * 1.8 - age * 12) * ring * (1 - age / 3.5);
          }

          const depth = y - (surfaceY + ripple * 2.6);
          if (depth < -0.5) continue;

          if (depth < 0.95) {
            putCell(buf, x, y, Math.abs(w1) > rows * 0.08 ? '^' : '~', 3);
          } else {
            const norm = clamp(1 - depth / (rows * 0.68), 0.12, 0.94);
            const shimmer = Math.sin(x * 0.22 - effT * 2.8 * dir + y * 0.85) * 0.16;
            const ch = rampChar(state.charset, clamp(norm + shimmer, 0.1, 0.96));
            const tone = depth < 3.2 ? 2 : depth < 7.8 ? 1 : 0;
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
    interactionHint: 'Glide pointer across the cosmos to flare nearby stars',
    defaults: { speed: 1.0, size: 'medium', color: 'ice', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Multi-depth parallax twinkling starfield with luminous flares and periodic diagonally streaking shooting meteors.',
    interaction: 'Pointer flares and illuminates nearby stars as it passes.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        const count = Math.max(85, Math.floor((cols * rows) / 13));
        state.stars = Array.from({ length: count }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          phase: rng.next() * Math.PI * 2,
          freq: 1.5 + rng.next() * 4.2,
          drift: 0.45 + rng.next() * 2.2,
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
          if (d < 9) bright = Math.min(1, bright + (1 - d / 9) * 0.95);
        }

        if (bright > 0.88 && s.tier > 0.52) {
          putCell(buf, sx, sy, '*', 3);
          if (bright > 0.94 && s.tier > 0.78) {
            putCell(buf, sx - 1, sy, '-', 1);
            putCell(buf, sx + 1, sy, '-', 1);
          }
        } else if (bright > 0.66 && s.tier > 0.28) {
          putCell(buf, sx, sy, '+', 2);
        } else if (bright > 0.40) {
          putCell(buf, sx, sy, '.', 1);
        } else {
          putCell(buf, sx, sy, ',', 0);
        }
      }

      // Periodic diagonally streaking meteor with glowing fading tail
      const shootCycle = posMod(effT, 3.8);
      if (shootCycle < 0.85) {
        const p = shootCycle / 0.85;
        const sx = cols * 0.12 + p * cols * 0.76;
        const sy = rows * 0.12 + p * rows * 0.48;
        putCell(buf, sx, sy, '@', 3);
        putCell(buf, sx - 1.2, sy - 0.6, '*', 3);
        putCell(buf, sx - 2.6, sy - 1.3, '=', 2);
        putCell(buf, sx - 4.0, sy - 2.0, '-', 1);
        putCell(buf, sx - 5.4, sy - 2.7, '.', 0);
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
    interactionHint: 'Sweep pointer across streams to brighten & surge glyphs',
    defaults: { speed: 1.0, size: 'medium', color: 'matrix', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Full-column cascading digital rain streams with glowing head glyphs, long phosphor trails, and live glyph cycling.',
    interaction: 'Pointer intensifies and highlights nearby glyph columns.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.streams = Array.from({ length: cols }, () => ({
          offset: rng.next() * (rows + 16),
          speed: 7 + rng.next() * 15,
          len: 6 + Math.floor(rng.next() * Math.max(7, rows * 0.62)),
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
          const tick = Math.floor(effT * 9 + y * 3 + st.glyphSeed);
          const ch = glyphPool[posMod(tick + x * 7, glyphPool.length)];
          let tone = k === 0 ? 3 : k < st.len * 0.34 ? 2 : k < st.len * 0.72 ? 1 : 0;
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
    interactionHint: 'Move pointer through flakes for a gentle snow swirl',
    defaults: { speed: 1.0, size: 'medium', color: 'ice', charset: 'classic', direction: 'right', seed: 1337 },
    motion: '3-depth drifting snowfall with harmonic wind gusts, gently rolling snowdrifts at the base, and pointer vortex swirl.',
    interaction: 'Pointer swirls nearby flakes in a soft air vortex.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        const count = Math.max(56, Math.floor((cols * rows) / 20));
        state.flakes = Array.from({ length: count }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 2.6 + rng.next() * 5.0,
          sway: 1.4 + rng.next() * 3.0,
          phase: rng.next() * Math.PI * 2,
          size: rng.next(),
        }));
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;
      const ptr = state.ptr;

      // Rolling snowdrift along bottom
      for (let x = 0; x < cols; x++) {
        const mound = Math.sin(x * 0.16 + 1.0) > 0.1 ? 2 : 1;
        for (let m = 0; m < mound; m++) {
          putCell(buf, x, rows - 1 - m, m === mound - 1 ? '_' : '.', m === mound - 1 ? 2 : 1);
        }
      }

      for (let i = 0; i < state.flakes.length; i++) {
        const f = state.flakes[i];
        let fy = posMod(f.y + effT * f.sp, rows - 1);
        let fx = posMod(f.x + effT * dir * 1.8 + Math.sin(effT * 1.6 + f.phase) * f.sway, cols);

        if (ptr && ptr.active) {
          const dx = fx - ptr.x * cols;
          const dy = fy - ptr.y * rows;
          const d = Math.hypot(dx * 0.6, dy);
          if (d < 9 && d > 0.1) {
            const swirl = (1 - d / 9) * 3.8;
            fx = posMod(fx + (-dy / d) * swirl, cols);
            fy = clamp(fy + (dx / d) * swirl * 0.4, 0, rows - 2);
          }
        }

        const ch = f.size > 0.72 ? '*' : f.size > 0.42 ? '+' : f.size > 0.2 ? 'o' : '.';
        const tone = f.size > 0.7 ? 3 : f.size > 0.35 ? 2 : 1;
        putCell(buf, fx, fy, ch, tone);
      }
    },
  },
];
