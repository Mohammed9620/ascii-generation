import {
  ASPECT,
  createPrng,
  posMod,
  clamp,
  smoothstep,
  clearBuffer,
  putCell,
  rampChar,
} from './prng.js';

// Shared anatomical profile helpers (mirrored identically in Python generator)
function koiHalfWidth(s) {
  if (s < 0.14) return 0.135 * Math.pow(Math.sin((s / 0.14) * (Math.PI * 0.5)), 0.62);
  if (s < 0.42) return 0.135 + 0.028 * Math.sin(((s - 0.14) / 0.28) * Math.PI);
  if (s < 0.80) return 0.135 - 0.102 * smoothstep(0.42, 0.80, s);
  return 0.033 + ((s - 0.80) / 0.20) * 0.145;
}

function rasterKoi(buf, cx, cy, len, heading, phase, depthTone, charset) {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  const reachX = Math.ceil(len * 0.85) + 2;
  const reachY = Math.ceil(len * ASPECT * 0.85) + 2;
  const x0 = Math.max(0, Math.floor(cx - reachX));
  const x1 = Math.min(buf.cols - 1, Math.ceil(cx + reachX));
  const y0 = Math.max(0, Math.floor(cy - reachY));
  const y1 = Math.min(buf.rows - 1, Math.ceil(cy + reachY));

  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ASPECT;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const along = dx * cosH + dy * sinH;
      const lat = -dx * sinH + dy * cosH;

      const s = 0.36 - along / len;
      if (s < -0.02 || s > 1.03) continue;

      const bend = Math.sin(phase - s * 5.6) * len * (0.018 + s * s * 0.165);
      const relLat = (lat - bend) / len;
      const absLat = Math.abs(relLat);
      const hw = koiHalfWidth(clamp(s, 0, 1));

      // Forked caudal tail cutout
      if (s > 0.89 && absLat < (s - 0.89) * 0.62) continue;

      // Swept pectoral fins
      let onFin = false;
      if (s > 0.22 && s < 0.46) {
        const ft = (s - 0.22) / 0.24;
        const finEdge = hw + Math.sin(ft * Math.PI) * 0.155;
        if (absLat > hw && absLat < finEdge) onFin = true;
      }

      if (absLat <= hw) {
        const cross = absLat / Math.max(0.01, hw);
        const ridge = 1 - cross * cross;
        const shimmer = 0.5 + 0.5 * Math.sin(s * 13 - phase * 1.3 + relLat * 10);
        const isEye = s > 0.08 && s < 0.16 && absLat > hw * 0.42 && absLat < hw * 0.92;
        if (isEye && depthTone >= 2) {
          putCell(buf, x, y, '@', 3);
        } else {
          const val = clamp(0.28 + ridge * 0.48 + shimmer * 0.24, 0.15, 0.98);
          const ch = rampChar(charset, val);
          const tone = depthTone >= 2 ? (ridge > 0.62 || shimmer > 0.84 ? 3 : 2) : (ridge > 0.5 ? 1 : 0);
          putCell(buf, x, y, ch, tone);
        }
      } else if (onFin) {
        putCell(buf, x, y, depthTone >= 2 ? '~' : ':', Math.max(0, depthTone - 1));
      } else if (absLat <= hw + 0.032 && depthTone >= 2) {
        putCell(buf, x, y, '.', 1);
      }
    }
  }
}

function rasterButterfly(buf, cx, cy, span, heading, flapPhase, depthTone, charset) {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  const flapOpen = 0.24 + 0.76 * Math.abs(Math.sin(flapPhase));
  const reachX = Math.ceil(span * 0.8) + 2;
  const reachY = Math.ceil(span * ASPECT * 0.8) + 2;
  const x0 = Math.max(0, Math.floor(cx - reachX));
  const x1 = Math.min(buf.cols - 1, Math.ceil(cx + reachX));
  const y0 = Math.max(0, Math.floor(cy - reachY));
  const y1 = Math.min(buf.rows - 1, Math.ceil(cy + reachY));

  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ASPECT;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const u = (dx * cosH + dy * sinH) / span;
      const v = (-dx * sinH + dy * cosH) / span;
      const vAbs = Math.abs(v);

      // Thorax & antennae
      if (vAbs < 0.055 && u > -0.36 && u < 0.32) {
        putCell(buf, x, y, u > 0.22 ? 'o' : '|', depthTone >= 2 ? 3 : 1);
        continue;
      }

      const uv = vAbs / flapOpen;
      // Forewing polar lobe
      const fu = u - 0.14;
      const fv = uv - 0.04;
      const fr = Math.hypot(fu * 1.15, fv * 0.86);
      const fAng = Math.atan2(fu, fv + 0.001);
      const fLim = 0.54 + 0.14 * Math.cos(fAng * 2.1 - 0.45) - 0.08 * Math.sin(fAng * 3.0);
      let hit = false;
      let margin = 1;
      if (fv >= 0 && fu > -0.22 && fr < fLim) {
        hit = true;
        margin = fr / fLim;
      } else {
        // Hindwing polar lobe
        const hu = u + 0.28;
        const hv = uv - 0.03;
        const hr = Math.hypot(hu * 1.1, hv * 1.02);
        const hAng = Math.atan2(hu, hv + 0.001);
        const hLim = 0.42 + 0.10 * Math.cos(hAng * 2.0 + 0.5);
        if (hv >= 0 && hu < 0.22 && hr < hLim) {
          hit = true;
          margin = hr / hLim;
        }
      }
      if (!hit) continue;

      const shimmer = 0.5 + 0.5 * Math.sin(uv * 11 + u * 8 - flapPhase * 1.4);
      const isSpot = margin > 0.72 && Math.sin(u * 24 + uv * 18) > 0.55;
      const shade = isSpot ? 0.96 : margin > 0.82 ? 0.78 : clamp(0.32 + shimmer * 0.52, 0.18, 0.92);
      const ch = isSpot ? '*' : rampChar(charset, shade);
      const tone = depthTone >= 2 ? (isSpot || shimmer > 0.74 ? 3 : margin > 0.82 ? 1 : 2) : (shimmer > 0.5 ? 1 : 0);
      putCell(buf, x, y, ch, tone);
    }
  }
}

export const TEMPLATES = [
  {
    id: 'fish',
    name: 'Fish',
    category: 'template',
    type: 'entity',
    aliases: ['fish', 'fishes', 'goldfish', 'koi', 'swim', 'سمك', 'سمكة', 'سمكه'],
    supportsDirection: true,
    interactionHint: 'Move pointer to steer koi · click/tap for ripple & bubble burst',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Scene-filling articulated koi with travelling spinal tail wave, depth companions, curved heading steering, and rising bubbles.',
    interaction: 'Pointer smoothly steers the hero koi (fast swipe darts); click/tap spawns ripple & bubble burst.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.bubbles = Array.from({ length: 16 }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          vy: 2.6 + rng.next() * 3.8,
          wobble: rng.next() * Math.PI * 2,
          big: rng.next() > 0.52,
        }));
        state.companions = [
          { xOff: rng.next() * cols, yBase: 0.24, amp: 0.08, sp: 0.68, scale: 0.52, ph: rng.next() * 6.28 },
          { xOff: rng.next() * cols, yBase: 0.78, amp: 0.09, sp: 0.56, scale: 0.46, ph: rng.next() * 6.28 },
        ];
        state.extraBubbles = [];
        state.fishY = rows * 0.50;
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;
      const ptr = state.ptr;

      // Subtle animated water currents
      for (let r = 2; r < rows - 1; r += 5) {
        for (let c = 0; c < cols; c++) {
          const w = Math.sin(c * 0.18 - effT * 1.8 * dir + r * 0.85);
          if (w > 0.88) putCell(buf, c, r, w > 0.95 ? '~' : '-', 0);
        }
      }

      // Background depth companion koi (painter's order: far first)
      const heroLen = Math.max(18, cols * 0.46);
      for (let i = 0; i < state.companions.length; i++) {
        const cm = state.companions[i];
        const cLen = heroLen * cm.scale;
        const cSpan = cols + cLen * 1.1;
        const cx = posMod(cm.xOff + effT * 11.5 * cm.sp * dir, cSpan) - cLen * 0.55;
        const cy = rows * cm.yBase + Math.sin(effT * 1.05 + cm.ph) * (rows * cm.amp);
        const dyDt = Math.cos(effT * 1.05 + cm.ph) * (rows * cm.amp) * 1.05;
        const cHead = Math.atan2(dyDt, 11.5 * cm.sp * dir);
        rasterKoi(buf, cx, cy, cLen, cHead, effT * 5.2 + cm.ph, 1, state.charset);
      }

      // Staggered companion hero koi half a wrap cycle away so scene is always vibrantly populated
      const span = cols + heroLen * 1.1;
      const vx = 15.5 * dir;
      const hx2 = posMod(effT * vx + cols * 0.52 + span * 0.5, span) - heroLen * 0.55;
      const hy2 = rows * 0.58 + Math.sin(effT * 1.15 + 2.4) * (rows * 0.14);
      const vy2 = Math.cos(effT * 1.15 + 2.4) * (rows * 0.14) * 1.15;
      rasterKoi(buf, hx2, hy2, heroLen * 0.82, Math.atan2(vy2, vx), effT * 6.4 + 2.1, 2, state.charset);

      // Lead hero koi cruising boldly with sleek horizontal pitch (<= ~18 deg)
      const hx = posMod(effT * vx + cols * 0.52, span) - heroLen * 0.55;
      let targetY = rows * 0.48 + Math.sin(effT * 1.15) * (rows * 0.14);
      if (ptr && ptr.active) {
        targetY = targetY * 0.45 + clamp(ptr.y * rows, 4, rows - 4) * 0.55;
      }
      const prevY = state.fishY;
      state.fishY = prevY + (targetY - prevY) * Math.min(1, dt * 6 + (t === 0 ? 1 : 0));

      const vyWorld = Math.cos(effT * 1.15) * (rows * 0.14) * 1.15;
      const heading = Math.atan2(vyWorld, vx);

      const mouthX = hx + Math.cos(heading) * heroLen * 0.38;
      const mouthY = state.fishY + Math.sin(heading) * heroLen * 0.38 * ASPECT;

      if (ptr && ptr.burst > 0) {
        for (let k = 0; k < 6; k++) {
          state.extraBubbles.push({
            x: mouthX + (k - 2.5) * 1.6,
            y: mouthY + (k % 2) - 0.5,
            vy: 4.5 + k * 0.9,
            wobble: k * 1.2,
            life: 2.6,
          });
        }
        ptr.burst = 0;
      }

      // Deterministic rising bubbles
      for (let i = 0; i < state.bubbles.length; i++) {
        const b = state.bubbles[i];
        const by = posMod(b.y - effT * b.vy, rows);
        const bx = posMod(b.x + Math.sin(effT * 2.2 + b.wobble) * 1.4, cols);
        putCell(buf, bx, by, b.big ? (by < rows * 0.4 ? 'O' : 'o') : '.', b.big ? 3 : 1);
      }

      // Trailing wake dots behind hero tail
      for (let w = 1; w <= 5; w++) {
        const wx = hx - Math.cos(heading) * (heroLen * 0.55 + w * 2.6);
        const wy = state.fishY - Math.sin(heading) * (heroLen * 0.55 + w * 2.6) * ASPECT + Math.sin(effT * 6 - w) * 0.7;
        putCell(buf, wx, wy, w <= 2 ? 'o' : '.', w <= 2 ? 2 : 0);
      }

      // Mouth bubble synced deterministically
      const mp = posMod(effT * 2.2, 1);
      putCell(buf, mouthX + dir * 1.5, mouthY - 1 - mp * 6, mp < 0.45 ? 'o' : 'O', 3);

      rasterKoi(buf, hx, state.fishY, heroLen, heading, effT * 6.8, 2, state.charset);

      // Extra click-burst bubbles
      for (let i = state.extraBubbles.length - 1; i >= 0; i--) {
        const b = state.extraBubbles[i];
        b.y -= b.vy * dt;
        b.x += Math.sin(effT * 4.5 + b.wobble) * dt * 2.4;
        b.life -= dt;
        if (b.life <= 0 || b.y < 0) {
          state.extraBubbles.splice(i, 1);
          continue;
        }
        putCell(buf, b.x, b.y, b.life > 1.4 ? 'O' : 'o', 3);
      }
    },
  },

  {
    id: 'candle',
    name: 'Candle',
    category: 'template',
    type: 'entity',
    aliases: ['candle', 'candles', 'wax', 'flame', 'wick', 'شمعة', 'شمعه', 'شمع'],
    supportsDirection: false,
    interactionHint: 'Move pointer for wind gust · click/tap to extinguish or relight',
    defaults: { speed: 1.0, size: 'medium', color: 'amber', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Scene-filling volumetric burning candle: turbulent flame halo, dripping melting wax pillar, extinguish smoke plume, and ignition relight loop.',
    interaction: 'Pointer bends flame and smoke like wind; click/tap toggles extinguish/relight.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.seeds = Array.from({ length: 16 }, () => rng.next() * Math.PI * 2);
        state.manualOut = false;
        state.wind = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.manualOut = !state.manualOut;
        ptr.burst = 0;
      }
      const targetWind = ptr && ptr.active ? clamp((ptr.x - 0.5) * 6.5 + ptr.vx * 2.5, -4.5, 4.5) : 0;
      state.wind = state.wind + (targetWind - state.wind) * Math.min(1, dt * 8 + (t === 0 ? 1 : 0));

      const effT = t * state.speed;
      // 14s lifecycle: 0..9.2 burn & melt | 9.2..11.8 extinguish & curling smoke | 11.8..14.0 relight & restore
      const cycle = posMod(effT, 14.0);
      const autoOut = cycle >= 9.2 && cycle < 11.8;
      const isLit = !state.manualOut && !autoOut;
      const igniteScale = cycle >= 11.8 ? smoothstep(11.8, 12.7, cycle) : cycle > 8.6 && cycle < 9.2 ? 1 - smoothstep(8.6, 9.2, cycle) * 0.75 : 1.0;
      const meltProgress =
        cycle < 9.2
          ? cycle / 9.2
          : cycle < 11.8
            ? 1.0
            : 1.0 - smoothstep(11.8, 14.0, cycle);

      const cx = Math.floor(cols * 0.5);
      const baseY = rows - 2;

      const maxWaxH = Math.max(6, Math.floor(rows * 0.48));
      const minWaxH = Math.max(3, Math.floor(rows * 0.16));
      const waxH = Math.max(3, Math.floor(maxWaxH - meltProgress * (maxWaxH - minWaxH) + 0.5));
      const halfW = Math.max(5, Math.min(9, Math.floor(cols * 0.11)));
      const waxTop = baseY - waxH;
      const wickY = waxTop - 1;

      // Ambient radial warm illumination halo around flame
      if (isLit) {
        const flameMidY = wickY - Math.floor(rows * 0.19);
        const haloR = Math.max(9, Math.floor(rows * 0.52 * igniteScale));
        for (let y = 0; y < baseY; y++) {
          for (let x = 0; x < cols; x++) {
            const d = Math.hypot((x - cx) * ASPECT, y - flameMidY);
            if (d > 2.5 && d < haloR) {
              const glow = (1 - d / haloR) * (0.7 + 0.3 * Math.sin(effT * 8.5 + d * 0.6));
              if (glow > 0.24 && (x + y + Math.floor(effT * 6)) % 3 === 0) {
                putCell(buf, x, y, glow > 0.52 ? ':' : '.', 0);
              }
            }
          }
        }
      }

      // Reflective saucer plate & pool beneath candle
      const plateHalf = halfW + 6;
      for (let dx = -plateHalf; dx <= plateHalf; dx++) {
        const edge = Math.abs(dx) >= plateHalf - 1;
        putCell(buf, cx + dx, baseY, edge ? (dx < 0 ? '\\' : '/') : '=', Math.abs(dx) <= halfW + 1 && isLit ? 2 : 1);
        if (Math.abs(dx) <= plateHalf - 2) {
          putCell(buf, cx + dx, baseY + 1, '-', 0);
        }
      }

      // Wide sculpted 3D-shaded wax pillar + sliding molten drips
      for (let y = waxTop; y < baseY; y++) {
        const rowFromTop = y - waxTop;
        for (let dx = -halfW; dx <= halfW; dx++) {
          const normX = dx / halfW;
          const isEdge = Math.abs(dx) === halfW;
          let ch = ' ';
          let tone = 1;
          if (y === waxTop) {
            ch = isEdge ? '.' : Math.abs(dx) < halfW - 1 ? '_' : '-';
            tone = isLit ? 3 : 1;
          } else if (isEdge) {
            ch = '|';
            tone = 1;
          } else {
            // Molten wax drips flowing downward over melt cycle
            const dripL = Math.floor(1 + (meltProgress * 0.75 + posMod(effT * 0.25, 0.35)) * waxH);
            const dripR = Math.floor(1 + (meltProgress * 0.60 + posMod(effT * 0.18 + 0.2, 0.3)) * waxH);
            if ((dx === -halfW + 1 || dx === -halfW + 2) && rowFromTop <= dripL) {
              ch = rowFromTop === dripL ? 'o' : ':';
              tone = 2;
            } else if ((dx === halfW - 1 || dx === halfW - 2) && rowFromTop <= dripR) {
              ch = rowFromTop === dripR ? 'o' : ':';
              tone = 2;
            } else {
              // Cylindrical shading brighter near top pool and lit center
              const topGlow = isLit ? Math.max(0, 1 - rowFromTop / Math.max(3, waxH * 0.55)) * 0.45 : 0;
              const cyl = (1 - normX * normX) * 0.55 + topGlow;
              ch = rampChar(state.charset, clamp(cyl, 0.14, 0.85));
              tone = cyl > 0.68 && isLit ? 2 : cyl > 0.35 ? 1 : 0;
            }
          }
          putCell(buf, cx + dx, y, ch, tone);
        }
      }

      // Wick (glowing ember when just extinguished)
      putCell(buf, cx, wickY, isLit ? '|' : '*', isLit ? 3 : 2);

      if (isLit) {
        // Large volumetric turbulent flame (up to ~46% of canvas height!)
        const flameH = Math.max(6, Math.floor(rows * 0.44 * igniteScale));
        const maxFlameW = Math.max(3.2, Math.min(6.2, cols * 0.075)) * igniteScale;
        const swayBase =
          Math.sin(effT * 6.8 + state.seeds[0]) * 1.15 +
          Math.sin(effT * 12.4 + state.seeds[1]) * 0.52 +
          state.wind;

        for (let fy = 0; fy < flameH; fy++) {
          const nh = fy / Math.max(1, flameH - 1); // 0 base -> 1 tip
          const teardrop = Math.sin(Math.pow(nh, 0.62) * Math.PI);
          const halfSpan = maxFlameW * teardrop * (0.9 + 0.14 * Math.sin(effT * 14 - fy * 0.9));
          const bend = swayBase * nh * nh + Math.sin(effT * 10.5 - fy * 0.85 + state.seeds[2]) * 0.65 * nh;
          const py = wickY - 1 - fy;

          const spanInt = Math.ceil(halfSpan) + 1;
          for (let dx = -spanInt; dx <= spanInt; dx++) {
            const distX = Math.abs(dx) / Math.max(0.5, halfSpan);
            if (distX > 1.05) continue;
            const px = Math.floor(cx + bend + dx + 0.5);
            const turb = Math.sin(px * 0.7 - effT * 13 + fy * 0.9) * 0.15;
            const heat = clamp((1 - distX * distX) * (1 - nh * 0.42) + turb, 0.08, 1.0);
            let ch;
            let tone;
            if (nh > 0.86) {
              ch = heat > 0.45 ? '^' : '.';
              tone = 1;
            } else if (heat > 0.74 && nh < 0.58) {
              ch = heat > 0.86 ? '@' : '#';
              tone = 3;
            } else if (heat > 0.46) {
              ch = rampChar(state.charset, heat);
              tone = 2;
            } else {
              ch = heat > 0.28 ? '+' : ':';
              tone = 1;
            }
            putCell(buf, px, py, ch, tone);
          }
        }

        // Rising incandescent sparks above flame tip
        for (let sp = 0; sp < 4; sp++) {
          const life = posMod(effT * (1.5 + sp * 0.35) + state.seeds[sp + 3], 1.0);
          const sy = wickY - flameH - life * Math.max(4, rows * 0.22);
          const sx = cx + swayBase * (1 + life * 0.7) + Math.sin(effT * 5 + sp * 2) * (1.2 + life * 2.4);
          putCell(buf, sx, sy, life < 0.45 ? '*' : '.', life < 0.4 ? 3 : 1);
        }
      } else {
        // Thick curling volumetric smoke ribbon drifting upward & dissipating
        const smokeH = Math.max(8, wickY);
        for (let s = 1; s < smokeH; s++) {
          const ns = s / smokeH;
          const drift = Math.sin(effT * 2.8 - s * 0.42) * (1.0 + ns * 4.5) + state.wind * ns * 3.5;
          const spread = Math.floor(ns * 2.4);
          for (let dx = -spread; dx <= spread; dx++) {
            const density = (1 - ns * 0.82) * (1 - Math.abs(dx) / (spread + 1.4));
            if (density < 0.14) continue;
            const ch = density > 0.65 ? '@' : density > 0.45 ? 'S' : density > 0.30 ? '~' : density > 0.20 ? ':' : '.';
            putCell(buf, cx + drift + dx, wickY - s, ch, density > 0.5 ? 1 : 0);
          }
        }
      }
    },
  },

  {
    id: 'butterfly',
    name: 'Butterfly',
    category: 'template',
    type: 'entity',
    aliases: ['butterfly', 'butterflies', 'moth', 'wings', 'فراشة', 'فراشه'],
    supportsDirection: false,
    interactionHint: 'Move pointer to guide flight · click/tap for rapid flutter burst',
    defaults: { speed: 1.0, size: 'medium', color: 'rose', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Large polar-lobe flapping butterfly + companion curving along a figure-8 flight path with real wing foreshortening and shimmering dust wake.',
    interaction: 'Banks smoothly toward pointer; click/tap startles into fast wingbeat & sparkle trail.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.bx = cols * 0.5;
        state.by = rows * 0.5;
        state.startle = 0;
        state.dust = Array.from({ length: 18 }, (_, i) => ({
          lag: 0.08 + i * 0.11,
          ox: (rng.next() - 0.5) * 4.5,
          oy: (rng.next() - 0.5) * 2.5,
        }));
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.startle = 1.0;
        ptr.burst = 0;
      }
      state.startle = Math.max(0, state.startle - dt * 1.2);

      const effT = t * state.speed;
      // Distant companion butterfly
      const compSpan = Math.max(10, cols * 0.19);
      const cx2 = cols * 0.5 + Math.cos(effT * 0.85 + 1.8) * (cols * 0.34);
      const cy2 = rows * 0.5 + Math.sin(effT * 1.7 + 1.8) * (rows * 0.28);
      const dx2 = -Math.sin(effT * 0.85 + 1.8) * (cols * 0.34) * 0.85;
      const dy2 = Math.cos(effT * 1.7 + 1.8) * (rows * 0.28) * 1.7 / ASPECT;
      rasterButterfly(buf, cx2, cy2, compSpan, Math.atan2(dy2, dx2), effT * 7.5 + 1.2, 1, state.charset);

      // Hero butterfly figure-8 flight path with velocity-aligned heading
      let tx = cols * 0.5 + Math.sin(effT * 1.05) * (cols * 0.29);
      let ty = rows * 0.5 + Math.sin(effT * 2.10) * (rows * 0.22);
      if (ptr && ptr.active) {
        tx = tx * 0.35 + ptr.x * cols * 0.65;
        ty = ty * 0.35 + ptr.y * rows * 0.65;
      }
      const prevX = state.bx;
      const prevY = state.by;
      const follow = t === 0 ? 1 : Math.min(1, dt * 5.0);
      state.bx += (tx - prevX) * follow;
      state.by += (ty - prevY) * follow;

      const vx = Math.cos(effT * 1.05) * (cols * 0.29) * 1.05;
      const vy = Math.cos(effT * 2.10) * (rows * 0.22) * 2.10 / ASPECT;
      const heading = Math.atan2(vy, vx);

      // Shimmering dust wake trailing behind flight curve
      for (let i = 0; i < state.dust.length; i++) {
        const d = state.dust[i];
        const pastT = effT - d.lag;
        const px = cols * 0.5 + Math.sin(pastT * 1.05) * (cols * 0.29) + d.ox;
        const py = rows * 0.5 + Math.sin(pastT * 2.10) * (rows * 0.22) + d.oy + Math.sin(effT * 3 + i) * 0.5;
        putCell(buf, px, py, i < 5 ? '*' : i < 11 ? '+' : '.', i < 6 ? 3 : i < 12 ? 1 : 0);
      }

      const heroSpan = Math.max(16, cols * 0.36);
      const flapPhase = effT * (8.2 + state.startle * 10);
      rasterButterfly(buf, state.bx, state.by, heroSpan, heading, flapPhase, 2, state.charset);
    },
  },

  {
    id: 'eye',
    name: 'Eye',
    category: 'template',
    type: 'entity',
    useCellRgb: true,
    aliases: ['eye', 'eyes', 'iris', 'pupil', 'blink', 'عين', 'عيون'],
    supportsDirection: false,
    interactionHint: 'Move pointer for subtle highlight shimmer · click/tap to blink',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion:
      'Procedural scene-filling anatomical eye: opens from a narrow slit, performs a readable eyelid blink, zooms continuously through radial brown-gold iris into a centered solid black pupil with small central reflection, dissolves into a sparkling starfield with soft pink/red central glow, and loops smoothly.',
    interaction:
      'Pupil stays centered; pointer gently shifts only the specular highlight and decays back to center; click/tap triggers a natural blink.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      const lerpRgb = (a, b, f) => {
        const k = clamp(f, 0, 1);
        return [
          Math.floor(a[0] + (b[0] - a[0]) * k + 0.5),
          Math.floor(a[1] + (b[1] - a[1]) * k + 0.5),
          Math.floor(a[2] + (b[2] - a[2]) * k + 0.5),
        ];
      };
      const scaleRgb = (c, f) => [
        Math.floor(clamp(c[0] * f, 0, 255) + 0.5),
        Math.floor(clamp(c[1] * f, 0, 255) + 0.5),
        Math.floor(clamp(c[2] * f, 0, 255) + 0.5),
      ];

      const palettes = {
        neon: {
          skinDark: [78, 56, 46],
          skinMid: [148, 112, 92],
          skinHi: [188, 148, 124],
          lidRim: [58, 40, 34],
          scleraShadow: [128, 136, 152],
          scleraBright: [232, 236, 244],
          caruncle: [178, 114, 108],
          irisLimbal: [64, 34, 15],
          irisMid: [168, 92, 28],
          irisGold: [236, 154, 52],
          irisCore: [252, 188, 88],
          pupilVoid: [4, 6, 12],
          glint: [248, 252, 255],
          nebulaCore: [255, 138, 178],
          nebulaMid: [242, 76, 128],
          nebulaOuter: [176, 48, 98],
        },
        amber: {
          skinDark: [84, 54, 38],
          skinMid: [158, 114, 84],
          skinHi: [200, 152, 116],
          lidRim: [60, 38, 26],
          scleraShadow: [142, 134, 132],
          scleraBright: [240, 234, 224],
          caruncle: [188, 112, 98],
          irisLimbal: [78, 32, 10],
          irisMid: [204, 102, 22],
          irisGold: [250, 174, 48],
          irisCore: [255, 214, 96],
          pupilVoid: [4, 6, 12],
          glint: [255, 250, 238],
          nebulaCore: [255, 144, 138],
          nebulaMid: [242, 78, 106],
          nebulaOuter: [172, 46, 78],
        },
        matrix: {
          skinDark: [56, 68, 62],
          skinMid: [108, 124, 114],
          skinHi: [148, 166, 154],
          lidRim: [36, 50, 44],
          scleraShadow: [122, 146, 138],
          scleraBright: [222, 242, 232],
          caruncle: [146, 118, 116],
          irisLimbal: [18, 64, 36],
          irisMid: [34, 158, 84],
          irisGold: [102, 226, 142],
          irisCore: [182, 252, 204],
          pupilVoid: [4, 6, 12],
          glint: [238, 255, 244],
          nebulaCore: [255, 134, 174],
          nebulaMid: [226, 72, 124],
          nebulaOuter: [152, 48, 94],
        },
        rose: {
          skinDark: [82, 54, 60],
          skinMid: [152, 110, 112],
          skinHi: [194, 150, 148],
          lidRim: [58, 34, 40],
          scleraShadow: [140, 132, 144],
          scleraBright: [242, 234, 240],
          caruncle: [192, 108, 118],
          irisLimbal: [76, 20, 38],
          irisMid: [186, 54, 92],
          irisGold: [244, 118, 150],
          irisCore: [255, 178, 198],
          pupilVoid: [4, 6, 12],
          glint: [255, 246, 250],
          nebulaCore: [255, 148, 184],
          nebulaMid: [244, 76, 124],
          nebulaOuter: [176, 44, 92],
        },
        ice: {
          skinDark: [66, 74, 88],
          skinMid: [122, 134, 152],
          skinHi: [164, 178, 198],
          lidRim: [42, 50, 64],
          scleraShadow: [132, 148, 168],
          scleraBright: [236, 244, 252],
          caruncle: [164, 126, 134],
          irisLimbal: [32, 58, 86],
          irisMid: [82, 152, 208],
          irisGold: [146, 212, 248],
          irisCore: [212, 244, 255],
          pupilVoid: [4, 6, 12],
          glint: [248, 252, 255],
          nebulaCore: [255, 144, 186],
          nebulaMid: [234, 84, 142],
          nebulaOuter: [162, 54, 108],
        },
      };
      const pal = palettes[state.color] || palettes.neon;

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.irisWaves = [];
        for (let i = 0; i < 8; i++) {
          state.irisWaves.push({
            freq: 7 + Math.floor(rng.next() * 19),
            phase: rng.next() * Math.PI * 2,
            amp: 0.07 + rng.next() * 0.12,
            twist: (rng.next() - 0.5) * 2.2,
          });
        }
        const starCount = Math.max(88, Math.floor((cols * rows) / 16));
        state.stars = [];
        for (let i = 0; i < starCount; i++) {
          state.stars.push({
            ang: rng.next() * Math.PI * 2,
            rad: 0.08 + Math.pow(rng.next(), 0.72) * 1.65,
            depth: 0.35 + rng.next() * 0.95,
            phase: rng.next() * Math.PI * 2,
            freq: 2.0 + rng.next() * 4.5,
            appear: rng.next() * 0.78,
            tint: rng.next(),
            sparkle: rng.next(),
          });
        }
        state.hlOffX = 0;
        state.hlOffY = 0;
        state.lastPtrX = 0.5;
        state.lastPtrY = 0.5;
        state.ptrActivity = 0;
        state.manualBlink = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.manualBlink = 1.0;
        ptr.burst = 0;
      }
      if (state.manualBlink > 0) {
        state.manualBlink = Math.max(0, state.manualBlink - dt * 1.8);
      }

      const effT = t * state.speed;
      const cycle = posMod(effT, 18.0);

      let openness = 1.0;
      let zoom = 1.0;
      let spaceMix = 0.0;
      let spaceAlpha = 0.0;
      let eyeAlpha = 1.0;

      if (state.reducedMotion) {
        openness = 1.0;
        zoom = 1.0;
        spaceMix = 0.0;
        spaceAlpha = 0.0;
        eyeAlpha = 1.0;
      } else {
        // 0.0-0.55s narrow slit -> 0.55-2.05s open -> 3.15-4.25s readable 1.10s blink (descent/hold/reopen) -> reset at 16.0s
        if (cycle < 0.55) {
          openness = 0.07;
        } else if (cycle < 2.05) {
          openness = 0.07 + 0.93 * smoothstep(0.55, 2.05, cycle);
        } else if (cycle < 16.0) {
          openness = 1.0;
          if (cycle >= 3.15 && cycle < 3.55) {
            openness = 1.0 - 0.95 * smoothstep(3.15, 3.55, cycle);
          } else if (cycle >= 3.55 && cycle < 3.80) {
            openness = 0.05;
          } else if (cycle >= 3.80 && cycle <= 4.25) {
            openness = 0.05 + 0.95 * smoothstep(3.80, 4.25, cycle);
          }
        } else {
          openness = 0.07;
        }

        // 5.8-10.6s continuous exponential zoom: full eye -> iris fill (~8s) -> solid black pupil fill (10.6-11.6s)
        if (cycle < 5.8) {
          zoom = 1.0;
        } else if (cycle < 10.6) {
          const zp = smoothstep(5.8, 10.6, cycle);
          zoom = Math.pow(9.2, Math.pow(zp, 1.10));
        } else if (cycle < 16.4) {
          zoom = 9.2;
        } else {
          zoom = 1.0;
        }

        // 11.6-12.6s dissolve into space -> 12.6-16.0s full vivid space/stars/pink-red glow -> 16.0-17.85s clean fade/reset
        if (cycle < 11.6) {
          spaceMix = 0.0;
          spaceAlpha = 0.0;
          eyeAlpha = 1.0;
        } else if (cycle < 16.0) {
          spaceMix = smoothstep(11.6, 12.6, cycle);
          spaceAlpha = spaceMix;
          eyeAlpha = 1.0 - smoothstep(11.6, 12.35, cycle);
        } else {
          spaceMix = 1.0;
          spaceAlpha = 1.0 - smoothstep(16.0, 17.0, cycle);
          eyeAlpha = smoothstep(16.6, 17.85, cycle);
        }
      }

      if (state.manualBlink > 0 && eyeAlpha > 0.25 && zoom < 3.0) {
        const mbOpen = 0.05 + 0.95 * Math.abs(state.manualBlink * 2.0 - 1.0);
        openness = Math.min(openness, mbOpen);
      }

      // Pointer moves ONLY the specular highlight by a tight micro-offset and decays back to center when idle
      if (ptr && ptr.active) {
        if (Math.hypot(ptr.x - state.lastPtrX, ptr.y - state.lastPtrY) > 0.002) {
          state.ptrActivity = 1.0;
          state.lastPtrX = ptr.x;
          state.lastPtrY = ptr.y;
        } else {
          state.ptrActivity = Math.max(0, state.ptrActivity - dt * 1.4);
        }
      } else {
        state.ptrActivity = Math.max(0, state.ptrActivity - dt * 2.5);
      }
      const zoomDamp = 1.0 - smoothstep(1.6, 3.2, zoom);
      const targetHx = ptr ? clamp((ptr.x - 0.5) * 0.072, -0.036, 0.036) * state.ptrActivity * zoomDamp : 0;
      const targetHy = ptr ? clamp((ptr.y - 0.5) * 0.052, -0.026, 0.026) * state.ptrActivity * zoomDamp : 0;
      const ptrLerp = t === 0 ? 1 : Math.min(1, dt * 8);
      state.hlOffX += (targetHx - state.hlOffX) * ptrLerp;
      state.hlOffY += (targetHy - state.hlOffY) * ptrLerp;

      const cx = (cols - 1) * 0.5;
      const cy = (rows - 1) * 0.5;
      const baseScale = Math.max(6.5, rows * 0.48);
      const eyeRx = 1.18;
      const irisR = 0.52;
      const pupilBreath = state.reducedMotion ? 0 : 0.03 * Math.sin(effT * 1.4) * (1 - smoothstep(5.5, 8.8, cycle));
      const pupilR = 0.235 * (1.0 + pupilBreath);

      const centerPull = smoothstep(2.0, 5.8, zoom);
      const hlCenterX = (-0.085 + state.hlOffX) * (1.0 - centerPull);
      const hlCenterY = (-0.075 + state.hlOffY) * (1.0 - centerPull);
      const hlRadius = 0.044 * (1.0 - centerPull) + (0.115 / zoom) * centerPull;

      // Always keep deep black pupil/space void during pupil-fill and dissolve (eliminates dead-zone grid flash)
      if (zoom > 4.5 || spaceAlpha > 0.01) {
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            putCell(buf, x, y, ' ', 0, pal.pupilVoid);
          }
        }
      }

      // Pass 1: Space starfield, bright sparkles, and vivid soft pink/red central nebula glow
      if (spaceAlpha > 0.01) {
        const nebR = 0.13 + 0.56 * spaceMix;
        const nebPulse = 1.0 + 0.05 * Math.sin(effT * 1.9);
        const coreCol = lerpRgb(pal.glint, pal.nebulaCore, smoothstep(0.0, 0.55, spaceMix));

        // Background stars drawn first so dim stars never punch holes in the glowing nebula
        const spaceElapsed = Math.max(0, cycle - 11.6);
        for (let i = 0; i < state.stars.length; i++) {
          const st = state.stars[i];
          const vis = smoothstep(st.appear * 0.65, st.appear * 0.65 + 0.25, spaceMix) * spaceAlpha;
          if (vis < 0.10) continue;
          const rNow = posMod(st.rad + spaceElapsed * 0.075 * st.depth, 1.78) + 0.06;
          const aNow = st.ang + spaceElapsed * 0.04 * (st.depth - 0.5);
          const sx = cx + (Math.cos(aNow) * rNow * baseScale) / ASPECT;
          const sy = cy + Math.sin(aNow) * rNow * baseScale;
          const tw = 0.5 + 0.5 * Math.sin(effT * st.freq + st.phase);
          const baseCol =
            st.tint > 0.72 ? [255, 206, 236] : st.tint > 0.38 ? [220, 240, 255] : [255, 244, 214];
          const col = scaleRgb(baseCol, clamp(vis * (0.58 + 0.42 * tw), 0.25, 1.0));
          if (st.sparkle > 0.66 && tw > 0.54 && vis > 0.35) {
            putCell(buf, sx, sy, '*', 3, col);
            if (tw > 0.78) {
              const armCol = scaleRgb(baseCol, vis * 0.72);
              putCell(buf, sx - 1, sy, '-', 1, armCol);
              putCell(buf, sx + 1, sy, '-', 1, armCol);
            }
          } else if (tw > 0.44 && vis > 0.26) {
            putCell(buf, sx, sy, '+', 2, col);
          } else if (tw > 0.22) {
            putCell(buf, sx, sy, '.', 1, col);
          } else {
            putCell(buf, sx, sy, ',', 0, col);
          }
        }

        // Smooth organic soft pink/red central nebula glow (no text)
        for (let y = 0; y < rows; y++) {
          const vy = (y - cy) / baseScale;
          for (let x = 0; x < cols; x++) {
            const vx = ((x - cx) * ASPECT) / baseScale;
            const d = Math.hypot(vx, vy);
            const ang = Math.atan2(vy, vx);
            const wisp =
              0.08 * Math.sin(ang * 3.0 + effT * 0.65) +
              0.055 * Math.cos(ang * 5.0 - effT * 0.9) +
              0.04 * Math.sin(d * 8.0 - effT * 1.6);
            const dn = d / Math.max(0.08, nebR * (nebPulse + wisp));
            if (dn < 1.25) {
              const g = clamp(1.0 - dn / 1.25, 0, 1);
              const gPow = Math.pow(g, 1.28) * spaceAlpha;
              if (gPow > 0.06) {
                let rgb;
                let ch;
                let tone;
                if (dn < 0.34) {
                  rgb = scaleRgb(coreCol, 0.84 + 0.16 * gPow);
                  ch = gPow > 0.65 ? '@' : gPow > 0.40 ? '*' : '+';
                  tone = 3;
                } else if (dn < 0.72) {
                  const m = (dn - 0.34) / 0.38;
                  rgb = scaleRgb(lerpRgb(coreCol, pal.nebulaMid, m), 0.72 + 0.28 * gPow);
                  const sh = clamp(0.28 + gPow * 0.64 + 0.05 * Math.sin(ang * 6.0 - effT * 2.0), 0.18, 0.90);
                  ch = rampChar(state.charset, sh);
                  tone = 2;
                } else {
                  const m = (dn - 0.72) / 0.53;
                  rgb = scaleRgb(lerpRgb(pal.nebulaMid, pal.nebulaOuter, m), 0.62 + 0.38 * gPow);
                  ch = gPow > 0.18 ? '+' : gPow > 0.10 ? ':' : '.';
                  tone = 1;
                }
                putCell(buf, x, y, ch, tone, rgb);
              }
            }
          }
        }

        // Bright foreground sparkles twinkling cleanly over space & nebula
        for (let i = 0; i < state.stars.length; i++) {
          const st = state.stars[i];
          if (st.sparkle <= 0.76) continue;
          const vis = smoothstep(st.appear * 0.65, st.appear * 0.65 + 0.25, spaceMix) * spaceAlpha;
          if (vis < 0.42) continue;
          const tw = 0.5 + 0.5 * Math.sin(effT * st.freq + st.phase);
          if (tw <= 0.70) continue;
          const rNow = posMod(st.rad + spaceElapsed * 0.075 * st.depth, 1.78) + 0.06;
          const aNow = st.ang + spaceElapsed * 0.04 * (st.depth - 0.5);
          const sx = cx + (Math.cos(aNow) * rNow * baseScale) / ASPECT;
          const sy = cy + Math.sin(aNow) * rNow * baseScale;
          putCell(buf, sx, sy, '*', 3, scaleRgb(pal.glint, vis));
        }
      }

      // Pass 2: Procedural anatomical eye (slit -> open -> readable blink -> iris zoom -> solid centered pupil fill)
      if (eyeAlpha <= 0.02) return;

      const pixelStepY = 1.0 / (baseScale * zoom);
      const irisBlendFade = 1.0 - smoothstep(11.6, 12.35, cycle);
      const rimZoomFade = 1.0 - smoothstep(1.9, 3.2, zoom);

      for (let y = 0; y < rows; y++) {
        const vy = (y - cy) / baseScale;
        const ey = vy / zoom;
        for (let x = 0; x < cols; x++) {
          const vx = ((x - cx) * ASPECT) / baseScale;
          const ex = vx / zoom;

          const u = ex / eyeRx;
          const absU = Math.abs(u);
          const inHoriz = absU < 1.0;

          let yTop = 0.0;
          let yBot = 0.0;
          let archBase = 0.0;
          if (inHoriz) {
            archBase = Math.max(0, 1.0 - u * u);
            const upperCurve = Math.pow(archBase, 0.78) * (0.64 - 0.04 * u);
            const lowerCurve = Math.pow(archBase, 0.85) * (0.50 + 0.03 * u);
            const closeLine = 0.12 * archBase;
            yTop = closeLine - (closeLine + upperCurve) * openness;
            yBot = closeLine + (lowerCurve - closeLine) * openness;
          }

          const insideOpen = inHoriz && ey > yTop && ey < yBot;

          if (insideOpen) {
            // Pupil and iris remain strictly centered on (0, 0)
            const dx = ex;
            const dy = ey;
            const r = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx);

            const lidDistTop = ey - yTop;
            const lidDistBot = yBot - ey;
            const lidShadowTop = 0.56 + 0.44 * smoothstep(0.0, 0.20, lidDistTop);
            const lidShadowBot = 0.72 + 0.28 * smoothstep(0.0, 0.10, lidDistBot);
            const lidShadow = lidShadowTop * lidShadowBot;

            // Specular highlight / small centered pupil-fill reflection
            const dh1 = Math.hypot(dx - hlCenterX, dy - hlCenterY);
            if (dh1 <= hlRadius) {
              const normH = 1.0 - dh1 / Math.max(0.001, hlRadius);
              const hAlpha = eyeAlpha * (centerPull > 0.5 ? irisBlendFade : 1.0);
              if (hAlpha > 0.08) {
                const ch = normH > 0.52 ? '@' : normH > 0.24 ? '*' : normH > 0.10 ? '+' : '.';
                putCell(buf, x, y, ch, normH > 0.22 ? 3 : 2, scaleRgb(pal.glint, hAlpha * (0.60 + 0.40 * normH)));
              }
              continue;
            }

            // Solid centered pitch-black pupil void (no '@' ring)
            if (r <= pupilR) {
              if (spaceAlpha < 0.02) {
                putCell(buf, x, y, ' ', 0, pal.pupilVoid);
              }
              continue;
            }

            if (r <= irisR) {
              const rn = (r - pupilR) / Math.max(0.001, irisR - pupilR);
              let waveSum = 0.0;
              for (let w = 0; w < state.irisWaves.length; w++) {
                const iw = state.irisWaves[w];
                waveSum += Math.sin(ang * iw.freq + iw.phase + rn * iw.twist) * iw.amp;
              }
              const fineSpokes = 0.15 * Math.sin(ang * 32.0 + rn * 5.0 - (state.reducedMotion ? 0 : effT * 0.45));
              const fibers = clamp(0.52 + waveSum + fineSpokes, 0.0, 1.0);
              const collarette = Math.exp(-Math.pow((rn - 0.30) / 0.18, 2));
              const limbal = 1.0 - 0.70 * smoothstep(0.78, 1.0, rn);

              // Cap iris luminance at 0.85 so Classic charset never forms a bright '@' ring around the pupil
              const lum = clamp((0.28 + fibers * 0.38 + collarette * 0.24) * limbal * lidShadow, 0.14, 0.85);
              let rgb;
              if (rn > 0.78) {
                rgb = lerpRgb(pal.irisMid, pal.irisLimbal, smoothstep(0.78, 1.0, rn));
              } else if (collarette > 0.48) {
                rgb = lerpRgb(pal.irisGold, pal.irisCore, clamp(collarette * 0.80 + fibers * 0.2, 0, 1));
              } else {
                rgb = lerpRgb(pal.irisMid, pal.irisGold, clamp(fibers * 0.92, 0, 1));
              }
              rgb = scaleRgb(rgb, lidShadow * eyeAlpha);
              const ch = rampChar(state.charset, lum);
              const tone = rn > 0.84 ? 1 : collarette > 0.52 || fibers > 0.76 ? 3 : 2;
              putCell(buf, x, y, ch, tone, rgb);
              continue;
            }

            // Sclera (white/gray curved eyeball + subtle medial caruncle, cleanly tucked inside lids)
            const cornerShade = 1.0 - 0.44 * smoothstep(0.48, 1.0, absU);
            const vertShade = 1.0 - 0.24 * smoothstep(0.26, 0.62, Math.abs(ey));
            const scleraVal = clamp(0.90 * cornerShade * vertShade * lidShadow, 0.22, 0.92);
            let rgb = lerpRgb(pal.scleraShadow, pal.scleraBright, scleraVal);
            if (u < -0.82) {
              rgb = lerpRgb(rgb, pal.caruncle, smoothstep(-0.82, -0.98, u) * 0.72);
            }
            rgb = scaleRgb(rgb, eyeAlpha);
            const ch = rampChar(state.charset, clamp(scleraVal * 0.80, 0.16, 0.84));
            const nearRimEdge = lidDistBot < pixelStepY * 1.15 || lidDistTop < pixelStepY * 1.0;
            putCell(buf, x, y, ch, nearRimEdge ? 1 : scleraVal > 0.64 ? 3 : 2, rgb);
            continue;
          }

          // Outside open aperture: attached continuous eyelid rim, crease, and soft skin surround (no floating lashes)
          if (rimZoomFade <= 0.02) continue;

          const rimThickTop = pixelStepY * 1.18;
          const rimThickBot = pixelStepY * 0.95;

          if (inHoriz) {
            // Upper lash line tightly attached to yTop (thickened dark lash fullness, no detached strokes)
            if (ey <= yTop && ey >= yTop - rimThickTop) {
              const rimAlpha = eyeAlpha * rimZoomFade * (1.0 - 0.35 * smoothstep(0.82, 1.0, absU));
              const ch = openness < 0.16 ? '=' : absU > 0.76 ? '-' : '=';
              putCell(buf, x, y, ch, 1, scaleRgb(pal.lidRim, rimAlpha * 1.35));
              continue;
            }

            // Attached soft upper lash-root shadow right against the rim (zero gap, no floating slashes)
            if (openness > 0.22 && absU < 0.86 && ey < yTop - rimThickTop && ey >= yTop - rimThickTop - pixelStepY * 0.85) {
              const lashAlpha = eyeAlpha * rimZoomFade * (1.0 - smoothstep(0.68, 0.86, absU));
              putCell(buf, x, y, '-', 0, scaleRgb(pal.lidRim, lashAlpha * 1.15));
              continue;
            }

            // Lower eyelid contour tightly attached to yBot
            if (ey >= yBot && ey <= yBot + rimThickBot) {
              const rimAlpha = eyeAlpha * rimZoomFade * (1.0 - 0.35 * smoothstep(0.82, 1.0, absU));
              const ch = openness < 0.16 ? '-' : absU > 0.74 ? '-' : '_';
              putCell(buf, x, y, ch, 1, scaleRgb(pal.skinDark, rimAlpha * 1.15));
              continue;
            }
          }

          // Restrained warm skin & sculpted eyelid crease fading smoothly at preview edges
          const vig = Math.hypot(vx / 1.58, vy / 1.10);
          const edgeFade = (1.0 - smoothstep(0.66, 1.08, vig)) * rimZoomFade;
          if (edgeFade * eyeAlpha < 0.08) continue;

          const uCrease = ex / 1.22;
          const creaseArch = Math.max(0, 1.0 - uCrease * uCrease);
          const yCrease = -Math.pow(creaseArch, 0.72) * (0.74 - 0.04 * uCrease) - 0.06 * (1.0 - openness);
          const creaseDist = Math.abs(ey - yCrease);
          const onCrease = Math.abs(uCrease) < 0.92 && creaseDist < Math.max(0.045, pixelStepY * 0.85);

          const lowerFoldY = Math.pow(creaseArch, 0.85) * 0.66 + 0.12;
          const onUnderEye = Math.abs(uCrease) < 0.84 && Math.abs(ey - lowerFoldY) < Math.max(0.042, pixelStepY * 0.80);

          const orbital = Math.exp(-Math.pow(ex / 1.05, 2) - Math.pow((ey + 0.05) / 0.72, 2));
          const grain = 0.045 * Math.sin(x * 1.9 + y * 2.7);
          const skinShade = clamp((0.26 + orbital * 0.46 - ey * 0.12 + grain) * edgeFade, 0.05, 0.82);

          if (onCrease) {
            putCell(buf, x, y, creaseDist < 0.024 ? '~' : '-', 0, scaleRgb(pal.skinDark, eyeAlpha * edgeFade));
          } else if (onUnderEye) {
            putCell(buf, x, y, '.', 0, scaleRgb(pal.skinDark, eyeAlpha * edgeFade * 0.95));
          } else if (skinShade * eyeAlpha > 0.10) {
            const skinCol =
              skinShade > 0.48
                ? lerpRgb(pal.skinMid, pal.skinHi, (skinShade - 0.48) / 0.34)
                : lerpRgb(pal.skinDark, pal.skinMid, skinShade / 0.48);
            const ch = skinShade > 0.62 ? '+' : skinShade > 0.48 ? '=' : skinShade > 0.34 ? '-' : skinShade > 0.20 ? ':' : '.';
            putCell(buf, x, y, ch, skinShade > 0.45 ? 1 : 0, scaleRgb(skinCol, eyeAlpha));
          }
        }
      }
    },
  },

  {
    id: 'cat',
    name: 'Cat',
    category: 'template',
    type: 'entity',
    aliases: ['cat', 'cats', 'kitty', 'kitten', 'feline', 'meow', 'قط', 'قطة', 'قطه', 'بسة', 'بسه'],
    supportsDirection: false,
    interactionHint: 'Move pointer to guide eyes · click/tap for ear flick & slow blink',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Scene-filling sculpted sitting cat with breathing silhouette, ear twitch, tracking blinking eyes, whiskers, and thick waving spline tail.',
    interaction: 'Eyes track pointer; click/tap triggers ear flick and slow affectionate blink.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.twitch = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.twitch = 0.75;
        ptr.burst = 0;
      }
      state.twitch = Math.max(0, state.twitch - dt);

      const effT = t * state.speed;
      const cx = cols * 0.44;
      const groundY = rows - 2;
      const scale = Math.min(cols * ASPECT, rows) / 22.0;
      const breathe = Math.sin(effT * 2.2) * 0.35 * scale;

      const bodyCx = cx;
      const bodyCy = groundY - 5.2 * scale + breathe * 0.4;
      const bodyRx = 7.4 * scale / ASPECT;
      const bodyRy = 5.4 * scale;

      const headCx = cx;
      const headCy = groundY - 12.2 * scale + breathe;
      const headRx = 6.2 * scale / ASPECT;
      const headRy = 4.3 * scale;

      // Ground shadow
      for (let x = Math.floor(cx - bodyRx * 1.4); x <= Math.ceil(cx + bodyRx * 2.0); x++) {
        putCell(buf, x, groundY, x % 2 === 0 ? '-' : '.', 0);
      }

      // Thick articulated waving spine tail sweeping on the right
      const tailSegs = 22;
      for (let s = 0; s <= tailSegs; s++) {
        const u = s / tailSegs;
        const wave = Math.sin(effT * 3.1 - u * 4.4) * (1.2 + u * 4.2) * scale;
        const tx = bodyCx + bodyRx * 0.75 + u * 10.5 * scale / ASPECT + wave * 0.85;
        const ty = groundY - 1.2 * scale - Math.pow(u, 0.85) * 11.5 * scale + Math.cos(effT * 2.4 - u * 3.0) * 0.9 * scale;
        const thickness = u > 0.8 ? 1 : 2;
        for (let ox = -thickness; ox <= thickness; ox++) {
          const ch = u > 0.85 ? '@' : Math.abs(ox) === thickness ? ':' : '#';
          putCell(buf, tx + ox, ty, ch, u > 0.7 ? 3 : 2);
        }
      }

      // Sculpted seated body + paws
      for (let y = Math.max(0, Math.floor(bodyCy - bodyRy - 1)); y < groundY; y++) {
        for (let x = Math.max(0, Math.floor(bodyCx - bodyRx - 1)); x <= Math.min(cols - 1, Math.ceil(bodyCx + bodyRx + 1)); x++) {
          const nx = (x - bodyCx) / bodyRx;
          const ny = (y - bodyCy) / bodyRy;
          const d = nx * nx * (1 + ny * 0.22) + ny * ny;
          if (d <= 1.0) {
            const shade = clamp(0.85 - d * 0.55 - nx * 0.15, 0.18, 0.92);
            putCell(buf, x, y, rampChar(state.charset, shade), d > 0.82 ? 1 : 2);
          }
        }
      }

      // Pointed ears (left & right with dynamic flick on twitch)
      const earFlick = (state.twitch > 0.25 ? Math.sin(effT * 36) * 0.9 : 0) + (posMod(effT, 5.2) > 4.9 ? 0.8 : 0);
      for (const side of [-1, 1]) {
        const tipX = headCx + side * (headRx * 0.74) + (side === 1 ? earFlick : 0);
        const tipY = headCy - headRy * 1.65 + (side === 1 ? Math.abs(earFlick) * 0.4 : 0);
        const baseY = headCy - headRy * 0.45;
        for (let y = Math.max(0, Math.floor(tipY)); y <= Math.ceil(baseY); y++) {
          const frac = clamp((y - tipY) / Math.max(1, baseY - tipY), 0, 1);
          const halfSpan = frac * 2.8 * scale / ASPECT;
          const midX = tipX - side * frac * 1.4 * scale / ASPECT;
          for (let x = Math.floor(midX - halfSpan); x <= Math.ceil(midX + halfSpan); x++) {
            const inner = Math.abs(x - midX) < halfSpan * 0.48 && frac > 0.35;
            putCell(buf, x, y, inner ? ':' : '#', inner ? 3 : 2);
          }
        }
      }

      // Sculpted rounded head
      for (let y = Math.max(0, Math.floor(headCy - headRy - 1)); y <= Math.min(rows - 1, Math.ceil(headCy + headRy + 1)); y++) {
        for (let x = Math.max(0, Math.floor(headCx - headRx - 1)); x <= Math.min(cols - 1, Math.ceil(headCx + headRx + 1)); x++) {
          const nx = (x - headCx) / headRx;
          const ny = (y - headCy) / headRy;
          const d = nx * nx + ny * ny;
          if (d <= 1.0) {
            const shade = clamp(0.88 - d * 0.52, 0.22, 0.95);
            putCell(buf, x, y, rampChar(state.charset, shade), d > 0.84 ? 1 : 2);
          }
        }
      }

      // Expressive blinking/tracking eyes + nose + twitching whiskers
      const autoBlink = posMod(effT, 4.0) > 3.72;
      const happyBlink = state.twitch > 0.15;
      const gazeOff = ptr && ptr.active ? clamp((ptr.x - 0.45) * 2.2, -1, 1) : Math.sin(effT * 0.9) * 0.8;
      const eyeY = Math.floor(headCy - 0.5 * scale);
      const eyeSep = Math.max(3, Math.floor(headRx * 0.42));
      for (const side of [-1, 1]) {
        const ex = headCx + side * eyeSep + gazeOff;
        if (happyBlink) {
          putCell(buf, ex - 1, eyeY, '/', 3);
          putCell(buf, ex, eyeY - 1, '^', 3);
          putCell(buf, ex + 1, eyeY, '\\', 3);
        } else if (autoBlink) {
          putCell(buf, ex - 1, eyeY, '-', 3);
          putCell(buf, ex, eyeY, '-', 3);
          putCell(buf, ex + 1, eyeY, '-', 3);
        } else {
          putCell(buf, ex - 1, eyeY, '(', 3);
          putCell(buf, ex, eyeY, '@', 3);
          putCell(buf, ex + 1, eyeY, ')', 3);
        }
      }
      // Nose & mouth
      putCell(buf, headCx, eyeY + 2, 'v', 3);
      putCell(buf, headCx - 1, eyeY + 3, '\\', 1);
      putCell(buf, headCx + 1, eyeY + 3, '/', 1);

      // Whiskers
      const wBend = Math.sin(effT * 4.2) * 0.45;
      for (const side of [-1, 1]) {
        for (let k = 1; k <= 5; k++) {
          putCell(buf, headCx + side * (headRx * 0.72 + k), eyeY + 1 + wBend * (k / 5), '-', 1);
          putCell(buf, headCx + side * (headRx * 0.72 + k), eyeY + 2 + (k > 3 ? 1 : 0), '_', 1);
        }
      }
    },
  },

  {
    id: 'dog',
    name: 'Dog',
    category: 'template',
    type: 'entity',
    aliases: ['dog', 'dogs', 'puppy', 'pup', 'hound', 'woof', 'كلب', 'جرو'],
    supportsDirection: false,
    interactionHint: 'Hover to speed tail wag · click/tap for a playful hop',
    defaults: { speed: 1.0, size: 'medium', color: 'amber', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Scene-filling playful dog with bouncing floppy ears, animated panting tongue, spring hop motion, and wide high-speed wagging spline tail.',
    interaction: 'Hover accelerates tail wag; click/tap launches a joyful jump with bark sparks.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.hop = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.hop = 1.0;
        ptr.burst = 0;
      }
      state.hop = Math.max(0, state.hop - dt * 2.2);

      const effT = t * state.speed;
      const groundY = rows - 2;
      const scale = Math.min(cols * ASPECT, rows) / 22.0;
      const idleBounce = Math.abs(Math.sin(effT * 3.4)) * 0.8 * scale;
      const hopY = Math.sin(state.hop * Math.PI) * 4.2 * scale;
      const lift = idleBounce + hopY;

      const cx = cols * 0.45;
      const bodyCx = cx + 1.5 * scale / ASPECT;
      const bodyCy = groundY - 5.8 * scale - lift * 0.85;
      const bodyRx = 9.0 * scale / ASPECT;
      const bodyRy = 4.2 * scale;

      const headCx = cx - 6.2 * scale / ASPECT;
      const headCy = groundY - 11.4 * scale - lift;
      const headRx = 5.4 * scale / ASPECT;
      const headRy = 4.1 * scale;

      // Ground
      for (let x = 2; x < cols - 2; x++) {
        putCell(buf, x, groundY, x % 4 === 0 ? '_' : '.', 0);
      }

      // High-energy wagging spline tail sweeping rapidly behind body
      const wagRate = (ptr && ptr.active ? 18 : 11) * state.speed;
      const wagSwing = Math.sin(t * wagRate) * 0.95;
      for (let s = 0; s <= 14; s++) {
        const u = s / 14;
        const ang = -0.85 + wagSwing * (0.65 + u * 0.65);
        const tx = bodyCx + bodyRx * 0.86 + Math.cos(ang) * u * 7.5 * scale / ASPECT;
        const ty = bodyCy - 0.8 * scale + Math.sin(ang) * u * 7.5 * scale;
        putCell(buf, tx, ty, u > 0.7 ? '@' : '#', u > 0.55 ? 3 : 2);
        putCell(buf, tx + 1, ty, u > 0.7 ? '*' : '=', u > 0.55 ? 3 : 1);
      }

      // Legs
      for (const lxOff of [-0.58, -0.22, 0.34, 0.66]) {
        const lx = bodyCx + lxOff * bodyRx;
        const legBottom = Math.min(groundY - 1, bodyCy + bodyRy + 2.2 * scale - (lxOff < 0 ? hopY * 0.3 : 0));
        for (let y = Math.floor(bodyCy + bodyRy * 0.5); y <= Math.ceil(legBottom); y++) {
          putCell(buf, lx, y, '|', 1);
          putCell(buf, lx + 1, y, '#', 1);
        }
      }

      // Torso & collar
      for (let y = Math.max(0, Math.floor(bodyCy - bodyRy - 1)); y <= Math.min(groundY - 1, Math.ceil(bodyCy + bodyRy + 1)); y++) {
        for (let x = Math.max(0, Math.floor(bodyCx - bodyRx - 1)); x <= Math.min(cols - 1, Math.ceil(bodyCx + bodyRx + 1)); x++) {
          const nx = (x - bodyCx) / bodyRx;
          const ny = (y - bodyCy) / bodyRy;
          const d = nx * nx + ny * ny;
          if (d <= 1.0) {
            const isCollar = nx < -0.58 && nx > -0.78;
            putCell(buf, x, y, isCollar ? '=' : rampChar(state.charset, clamp(0.84 - d * 0.5, 0.2, 0.9)), isCollar ? 3 : 2);
          }
        }
      }

      // Sculpted head + snout
      for (let y = Math.max(0, Math.floor(headCy - headRy - 1)); y <= Math.min(groundY - 1, Math.ceil(headCy + headRy + 1)); y++) {
        for (let x = Math.max(0, Math.floor(headCx - headRx * 1.35)); x <= Math.min(cols - 1, Math.ceil(headCx + headRx + 1)); x++) {
          const nx = (x - headCx) / headRx;
          const ny = (y - headCy) / headRy;
          const dHead = nx * nx + ny * ny;
          const sx = (x - (headCx - headRx * 0.85)) / (headRx * 0.65);
          const sy = (y - (headCy + headRy * 0.22)) / (headRy * 0.52);
          const dSnout = sx * sx + sy * sy;
          if (dHead <= 1.0 || dSnout <= 1.0) {
            const d = Math.min(dHead, dSnout);
            putCell(buf, x, y, rampChar(state.charset, clamp(0.88 - d * 0.52, 0.22, 0.94)), d > 0.8 ? 1 : 2);
          }
        }
      }

      // Bouncing floppy ear
      const earLift = Math.sin(effT * 6.8) * 0.9 + (ptr && ptr.active ? -1.0 : 0);
      for (let ey = 0; ey < Math.max(4, Math.floor(5.2 * scale)); ey++) {
        const ex = headCx + headRx * 0.45 + ey * 0.35 + earLift * 0.3;
        const py = headCy - headRy * 0.5 + ey - Math.max(0, -earLift) * 0.4;
        putCell(buf, ex, py, '#', 1);
        putCell(buf, ex + 1, py, '%', 1);
        putCell(buf, ex + 2, py, ':', 0);
      }

      // Eye, nose, and panting tongue
      putCell(buf, headCx - headRx * 0.28, headCy - headRy * 0.22, '@', 3);
      putCell(buf, headCx - headRx * 1.38, headCy + headRy * 0.12, '@', 3);
      const pant = Math.sin(effT * 6.5) > -0.1;
      if (pant) {
        const tongueLen = Math.sin(effT * 6.5) > 0.55 ? 2 : 1;
        for (let tl = 1; tl <= tongueLen; tl++) {
          putCell(buf, headCx - headRx * 1.05, headCy + headRy * 0.65 + tl, tl === tongueLen ? 'U' : '|', 3);
        }
      }

      // Excitement bark sparks on hop
      if (state.hop > 0.2) {
        putCell(buf, headCx - headRx * 1.9, headCy - 3, '!', 3);
        putCell(buf, headCx - headRx * 2.2, headCy - 2, '*', 3);
      }
    },
  },

  {
    id: 'rocket',
    name: 'Rocket',
    category: 'template',
    type: 'entity',
    aliases: ['rocket', 'rockets', 'spaceship', 'ship', 'launch', 'space', 'صاروخ', 'مركبة'],
    supportsDirection: false,
    interactionHint: 'Move pointer to steer flight · click/tap for turbo afterburner',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Full-scene contoured launch rocket with ignition tremble, 32-particle billowing exhaust plume, parallax stars, and liftoff ascent loop.',
    interaction: 'Pointer steers horizontal bank; click/tap triggers immediate turbo afterburner boost.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.stars = Array.from({ length: 42 }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 5 + rng.next() * 18,
          bright: rng.next(),
        }));
        state.plume = Array.from({ length: 32 }, () => ({
          ageOff: rng.next(),
          spread: (rng.next() - 0.5) * 2.0,
          sp: 1.4 + rng.next() * 2.2,
        }));
        state.boost = 0;
        state.rx = cols * 0.5;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.boost = 1.0;
        ptr.burst = 0;
      }
      state.boost = Math.max(0, state.boost - dt * 0.7);

      const effT = t * state.speed;
      const cycle = posMod(effT, 10.0);
      const isLaunching = cycle > 2.8 || state.boost > 0.1;

      // Parallax streaking starfield
      const starMult = isLaunching ? 2.8 + state.boost * 2.4 : 0.65;
      for (let i = 0; i < state.stars.length; i++) {
        const st = state.stars[i];
        const sy = posMod(st.y + effT * st.sp * starMult, rows);
        const ch = isLaunching && st.sp > 14 ? '|' : st.bright > 0.7 ? '*' : '.';
        putCell(buf, st.x, sy, ch, st.bright > 0.75 ? 2 : 0);
      }

      let targetX = cols * 0.5 + Math.sin(effT * 1.15) * (cols * 0.10);
      if (ptr && ptr.active) {
        targetX = clamp(ptr.x * cols, 12, cols - 12);
      }
      state.rx += (targetX - state.rx) * (t === 0 ? 1 : Math.min(1, dt * 7));

      let ry;
      if (cycle < 2.8) {
        ry = rows * 0.50 + Math.sin(effT * 24) * 0.35;
      } else if (cycle < 7.0) {
        const p = (cycle - 2.8) / 4.2;
        ry = rows * 0.50 - p * p * (rows + 14);
      } else {
        const p = (cycle - 7.0) / 3.0;
        ry = rows + 10 - smoothstep(0, 1, p) * (rows * 0.50 + 10);
      }
      if (state.boost > 0.1) ry -= state.boost * 3.5;

      const jitterX = isLaunching ? Math.sin(effT * 46) * 0.65 : Math.sin(effT * 30) * 0.25;
      const cx = state.rx + jitterX;
      const rockH = Math.max(10, Math.floor(rows * 0.54));
      const rockHalfW = Math.max(3.6, cols * 0.068);
      const noseY = ry - rockH * 0.52;
      const tailY = ry + rockH * 0.48;

      // Roaring billowing particle exhaust plume
      const plumeLen = (isLaunching ? rows * 0.46 : rows * 0.24) * (1 + state.boost * 0.35);
      for (let i = 0; i < state.plume.length; i++) {
        const pl = state.plume[i];
        const age = posMod(effT * pl.sp + pl.ageOff, 1.0);
        const py = tailY + 0.5 + age * plumeLen;
        const spread = pl.spread * (rockHalfW * 0.42 + age * rockHalfW * 1.55);
        const px = cx + spread + Math.sin(effT * 18 + i) * 0.4;
        const ch = age < 0.25 ? '@' : age < 0.48 ? '#' : age < 0.72 ? '*' : age < 0.88 ? ':' : '.';
        const tone = age < 0.32 ? 3 : age < 0.65 ? 2 : age < 0.85 ? 1 : 0;
        putCell(buf, px, py, ch, tone);
      }

      // Sculpted rocket body, ogive nosecone, swept fins & glowing porthole
      for (let y = Math.floor(noseY); y <= Math.ceil(tailY); y++) {
        const ny = clamp((y - noseY) / Math.max(1, tailY - noseY), 0, 1);
        let halfW;
        if (ny < 0.32) {
          halfW = rockHalfW * Math.pow(ny / 0.32, 0.72);
        } else {
          halfW = rockHalfW * (1 - (ny - 0.32) * 0.12);
        }
        // Swept delta side fins on lower 35%
        const finExtra = ny > 0.62 ? ((ny - 0.62) / 0.38) * (rockHalfW * 1.05) : 0;
        const totalHalf = Math.ceil(halfW + finExtra);

        for (let dx = -totalHalf; dx <= totalHalf; dx++) {
          const adx = Math.abs(dx);
          if (adx <= halfW) {
            // Glowing cockpit porthole around ny = 0.44
            const pd = Math.hypot((dx * ASPECT) / (rockHalfW * 0.28), (ny - 0.44) / 0.11);
            if (pd < 1.0) {
              putCell(buf, cx + dx, y, pd < 0.55 ? 'O' : 'o', 3);
            } else {
              const cyl = 1 - Math.pow(adx / Math.max(0.5, halfW), 2);
              const ch = ny < 0.12 ? '^' : rampChar(state.charset, clamp(0.35 + cyl * 0.58, 0.2, 0.95));
              putCell(buf, cx + dx, y, ch, ny < 0.22 || cyl > 0.65 ? 3 : 2);
            }
          } else if (finExtra > 0 && adx <= halfW + finExtra) {
            putCell(buf, cx + dx, y, dx < 0 ? '/' : '\\', 1);
          }
        }
      }
    },
  },

  {
    id: 'heart',
    name: 'Heart',
    category: 'template',
    type: 'entity',
    aliases: ['heart', 'hearts', 'love', 'pulse', 'heartbeat', 'قلب', 'حب'],
    supportsDirection: false,
    interactionHint: 'Hover to intensify radiance · click/tap for shockwave pulse',
    defaults: { speed: 1.0, size: 'medium', color: 'rose', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Full-scene 3D-shaded volumetric beating heart with realistic lub-dub cardiac pulse and radiating pulse shockwave rings.',
    interaction: 'Hover amplifies core radiance; click/tap launches an immediate expanding pulse ring.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.kick = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.kick = 1.0;
        ptr.burst = 0;
      }
      state.kick = Math.max(0, state.kick - dt * 2.0);

      const effT = t * state.speed;
      const beatP = posMod(effT * 1.15, 1.0);
      const lub = Math.exp(-Math.pow((beatP - 0.14) / 0.065, 2));
      const dub = 0.68 * Math.exp(-Math.pow((beatP - 0.32) / 0.075, 2));
      const pulse = lub + dub + state.kick * 0.95;
      const scale = 1.0 + pulse * 0.18;

      const hoverBoost = ptr && ptr.active ? 0.18 : 0;
      const cx = cols * 0.5;
      const cy = rows * 0.52;
      const radius = Math.min(cols * ASPECT, rows) * 0.44 * scale;

      // Radiating shockwave pulse ring expanding cleanly across the background
      const waveExpand = beatP * 1.55;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const nx = ((x - cx) * ASPECT) / radius;
          const ny = -(y - cy) / radius;
          const a = nx * nx + ny * ny - 1;
          const val = a * a * a - nx * nx * ny * ny * ny;

          if (val <= 0) {
            // Directional 3D specular shading (brighter toward upper-left lobe)
            const depth = Math.pow(-val, 0.26);
            const light = clamp(depth * 0.72 + (-nx * 0.24 + ny * 0.28) + pulse * 0.24 + hoverBoost, 0.14, 1.0);
            const ch = rampChar(state.charset, light);
            const tone = light > 0.78 ? 3 : light > 0.46 ? 2 : 1;
            putCell(buf, x, y, ch, tone);
          } else {
            // Concentric expanding cardiac pulse wave
            const ringScale = 1.0 + waveExpand;
            const rnx = nx / ringScale;
            const rny = ny / ringScale;
            const ra = rnx * rnx + rny * rny - 1;
            const rVal = ra * ra * ra - rnx * rnx * rny * rny * rny;
            if (Math.abs(rVal) < 0.18 && beatP > 0.08 && beatP < 0.88) {
              putCell(buf, x, y, beatP < 0.42 ? ':' : '.', beatP < 0.38 ? 1 : 0);
            } else if (val < 0.20 + pulse * 0.28) {
              putCell(buf, x, y, val < 0.08 ? '+' : '.', 1);
            }
          }
        }
      }
    },
  },

  {
    id: 'tree',
    name: 'Tree',
    category: 'template',
    type: 'entity',
    aliases: ['tree', 'trees', 'forest', 'oak', 'pine', 'leaf', 'leaves', 'شجرة', 'شجره', 'شجر'],
    supportsDirection: true,
    interactionHint: 'Move pointer for wind gust · click/tap for falling leaf shower',
    defaults: { speed: 1.0, size: 'medium', color: 'matrix', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Full-scene sculpted wind-swept tree with flexing trunk/branches, volumetric multi-lobe canopy, and 24 tumbling falling leaves.',
    interaction: 'Pointer controls wind direction/strength; click/tap shakes loose a sudden leaf shower.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.leaves = Array.from({ length: 24 }, () => ({
          x: cols * (0.20 + rng.next() * 0.60),
          y: rows * (0.12 + rng.next() * 0.72),
          vy: 1.8 + rng.next() * 2.6,
          phase: rng.next() * Math.PI * 2,
          ch: rng.next() > 0.55 ? '*' : rng.next() > 0.3 ? ',' : '~',
        }));
        state.gust = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.gust = 1.0;
        ptr.burst = 0;
      }
      state.gust = Math.max(0, state.gust - dt * 1.1);

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;
      const ptrWind = ptr && ptr.active ? (ptr.x - 0.5) * 4.5 : dir * 1.3;
      const wind = ptrWind + Math.sin(effT * 1.6) * 0.95 + state.gust * 2.6 * dir;

      const cx = cols * 0.5;
      const groundY = rows - 2;

      // Rolling grass horizon
      for (let x = 0; x < cols; x++) {
        const hill = Math.sin(x * 0.14) > 0.45 ? 1 : 0;
        putCell(buf, x, groundY - hill, x % 3 === 0 ? ',' : '_', 0);
        if (hill) putCell(buf, x, groundY, '.', 0);
      }

      // Flexing curved trunk + 3 main branches
      const trunkTop = Math.floor(rows * 0.48);
      for (let y = trunkTop; y < groundY; y++) {
        const hRatio = (groundY - y) / Math.max(1, groundY - trunkTop);
        const sway = wind * 0.55 * hRatio * hRatio;
        const half = y >= groundY - 2 ? 3 : y >= groundY - 5 ? 2 : 1;
        for (let dx = -half; dx <= half; dx++) {
          const ch = Math.abs(dx) === half ? '|' : '#';
          putCell(buf, cx + sway + dx, y, ch, Math.abs(dx) === 0 ? 1 : 0);
        }
      }

      // Volumetric multi-lobe swaying canopy (3 overlapping organic clouds)
      const lobes = [
        { ox: 0.0, oy: -0.22, rx: 0.24, ry: 0.26 },
        { ox: -0.15, oy: -0.09, rx: 0.19, ry: 0.21 },
        { ox: 0.15, oy: -0.10, rx: 0.19, ry: 0.21 },
      ];
      const baseCy = rows * 0.50;

      for (let y = 1; y < trunkTop + 3; y++) {
        const hFactor = clamp((groundY - y) / rows, 0, 1);
        const rowSway = Math.sin(effT * 2.2 + y * 0.32) * 0.95 + wind * hFactor * 1.85;
        for (let x = 1; x < cols - 1; x++) {
          let bestD = 9;
          for (let l = 0; l < lobes.length; l++) {
            const lb = lobes[l];
            const nx = (x - (cx + lb.ox * cols + rowSway)) / (cols * lb.rx);
            const ny = (y - (baseCy + lb.oy * rows)) / (rows * lb.ry);
            const d = nx * nx + ny * ny + Math.sin(x * 0.65 + y * 1.05 - effT * 1.8) * 0.13;
            if (d < bestD) bestD = d;
          }
          if (bestD < 1.0) {
            const light = clamp(1.05 - bestD * 0.78 - ((y / rows) * 0.22) + Math.sin(effT * 2.8 + x * 0.35) * 0.10, 0.16, 0.98);
            const ch = rampChar(state.charset, light);
            const tone = light > 0.72 ? 3 : light > 0.42 ? 2 : 1;
            putCell(buf, x, y, ch, tone);
          }
        }
      }

      // 24 tumbling falling leaves drifting in wind gusts
      const fallMult = 1 + state.gust * 2.0;
      const topLeafY = Math.floor(rows * 0.18);
      const spanY = Math.max(4, groundY - topLeafY);
      for (let i = 0; i < state.leaves.length; i++) {
        const lf = state.leaves[i];
        const ly = topLeafY + posMod(lf.y + effT * lf.vy * fallMult, spanY);
        const lx = posMod(lf.x + effT * wind * 2.6 + Math.sin(effT * 2.8 + lf.phase) * 2.8, cols);
        putCell(buf, lx, ly, lf.ch, i % 3 === 0 ? 3 : 2);
      }
    },
  },

  {
    id: 'car',
    name: 'Car',
    category: 'template',
    type: 'entity',
    aliases: ['car', 'cars', 'auto', 'vehicle', 'drive', 'race', 'سيارة', 'سياره'],
    supportsDirection: true,
    interactionHint: 'Click/tap to toggle high-beam headlights & turbo surge',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Full-scene aerodynamic night-drive car with spinning multi-spoke wheels, volumetric headlight beam cone, scrolling skyline, highway dashes, and exhaust puffs.',
    interaction: 'Click/tap toggles high-beam light cone & turbo speed surge.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.highBeam = true;
        state.turbo = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.highBeam = !state.highBeam;
        state.turbo = 1.0;
        ptr.burst = 0;
      }
      state.turbo = Math.max(0, state.turbo - dt * 1.0);

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed * (1 + state.turbo * 0.85);
      const roadY = rows - 3;

      // Scrolling night skyline & stars
      for (let x = 0; x < cols; x++) {
        const worldX = Math.floor(posMod(x + effT * 4.5 * dir, 120));
        const bHeight = ((worldX * 7 + 3) % 13 < 4) ? 2 + ((Math.floor(worldX / 5) * 3) % 5) : 0;
        for (let h = 1; h <= bHeight; h++) {
          const sy = roadY - 7 - h;
          if (sy >= 1) putCell(buf, x, sy, h === bHeight ? '_' : '|', 0);
        }
      }
      for (let i = 0; i < 16; i++) {
        const sx = posMod(i * 11.7 - effT * 2.2 * dir, cols);
        const sy = 1 + (i * 3) % Math.max(3, roadY - 10);
        putCell(buf, sx, sy, i % 4 === 0 ? '+' : '.', 0);
      }

      // High-speed scrolling highway & dashed lane stripes
      for (let x = 0; x < cols; x++) {
        putCell(buf, x, roadY + 1, '_', 0);
        const dash = Math.floor(posMod(x + effT * 30 * dir, 10));
        if (dash < 5) putCell(buf, x, roadY, '=', 1);
      }

      const carLen = Math.max(24, Math.min(38, Math.floor(cols * 0.48)));
      const halfL = carLen * 0.5;
      const carX = cols * (0.44 - dir * 0.04) + Math.sin(effT * 1.25) * (cols * 0.08);
      const bounce = Math.sin(effT * 18) > 0.7 ? -0.45 : 0;
      const wheelY = roadY - 1.4;
      const bodyBaseY = roadY - 2.4 + bounce;
      const bodyH = Math.max(6, Math.floor(rows * 0.34));

      // Sweeping volumetric headlight cone ahead of the car
      if (state.highBeam) {
        const beamLen = Math.floor(cols * (state.turbo > 0.1 ? 0.36 : 0.28));
        const frontX = carX + dir * (halfL + 1);
        for (let d = 0; d < beamLen; d++) {
          const bx = frontX + d * dir;
          const spread = 0.5 + (d / beamLen) * 3.8;
          for (let dy = -Math.ceil(spread); dy <= Math.ceil(spread); dy++) {
            const distN = Math.abs(dy) / (spread + 0.5);
            if (distN > 1) continue;
            const inten = (1 - d / beamLen) * (1 - distN * 0.65);
            const ch = inten > 0.65 ? '=' : inten > 0.38 ? '-' : '.';
            putCell(buf, bx, bodyBaseY - 1.5 + dy, ch, inten > 0.55 ? 3 : inten > 0.25 ? 1 : 0);
          }
        }
      }

      // Exhaust smoke puffs trailing behind rear bumper
      for (let p = 0; p < 6; p++) {
        const age = posMod(effT * 3.8 + p * 0.166, 1.0);
        const ex = carX - dir * (halfL + 1.5 + age * 14);
        const ey = bodyBaseY - age * 2.8 + Math.sin(effT * 7 + p) * 0.45;
        putCell(buf, ex, ey, age < 0.3 ? 'o' : age < 0.65 ? 'O' : '.', age < 0.35 ? 2 : 0);
      }

      // Sculpted aerodynamic car silhouette (lower chassis + sleek fastback cabin)
      for (let dx = -Math.ceil(halfL); dx <= Math.ceil(halfL); dx++) {
        // Normalize s along car: -1 rear -> +1 front (mirrored cleanly by dir!)
        const s = (dx * dir) / halfL;
        if (Math.abs(s) > 1.0) continue;

        let roofFrac = 0.46;
        if (s > -0.68 && s < 0.46) {
          // Cabin dome
          const ct = (s + 0.68) / 1.14;
          roofFrac = 0.46 + Math.sin(ct * Math.PI) * 0.54;
        } else if (s >= 0.46) {
          // Tapered sporty hood
          roofFrac = 0.46 * (1 - ((s - 0.46) / 0.54) * 0.38);
        }
        const topY = Math.floor(bodyBaseY - bodyH * roofFrac);
        for (let y = topY; y <= Math.floor(bodyBaseY); y++) {
          const isCabinWindow = s > -0.46 && s < 0.28 && y < bodyBaseY - bodyH * 0.46;
          const isHeadlight = s > 0.86 && y >= bodyBaseY - 2 && y <= bodyBaseY - 1;
          const isTaillight = s < -0.88 && y >= bodyBaseY - 2 && y <= bodyBaseY - 1;
          if (isHeadlight) {
            putCell(buf, carX + dx, y, '@', 3);
          } else if (isTaillight) {
            putCell(buf, carX + dx, y, '*', 3);
          } else if (isCabinWindow) {
            putCell(buf, carX + dx, y, y === topY ? '_' : '/', 3);
          } else {
            const shade = clamp(0.85 - Math.abs(s) * 0.35 - ((bodyBaseY - y) / bodyH) * 0.2, 0.25, 0.94);
            putCell(buf, carX + dx, y, rampChar(state.charset, shade), y === topY ? 3 : 2);
          }
        }
      }

      // Rotating multi-spoke wheels
      const wheelR = Math.max(1.5, Math.min(2.3, rows * 0.095));
      const spokeAngle = effT * 14 * dir;
      for (const wSign of [-0.56, 0.56]) {
        const wx = carX + wSign * halfL;
        for (let dy = -Math.ceil(wheelR); dy <= Math.ceil(wheelR); dy++) {
          for (let dx = -Math.ceil(wheelR / ASPECT); dx <= Math.ceil(wheelR / ASPECT); dx++) {
            const d = Math.hypot(dx * ASPECT, dy);
            if (d > wheelR + 0.15) continue;
            if (d > wheelR - 0.55) {
              putCell(buf, wx + dx, wheelY + dy, 'O', 2);
            } else if (d < 0.55) {
              putCell(buf, wx + dx, wheelY + dy, '@', 3);
            } else {
              const ang = Math.atan2(dy, dx * ASPECT) - spokeAngle;
              const onSpoke = Math.abs(Math.sin(ang * 2)) < 0.42;
              putCell(buf, wx + dx, wheelY + dy, onSpoke ? '+' : '.', onSpoke ? 3 : 1);
            }
          }
        }
      }
    },
  },
];
