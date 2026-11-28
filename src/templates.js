import {
  ASPECT,
  createPrng,
  posMod,
  clamp,
  clearBuffer,
  putCell,
  drawSprite,
  rampChar,
} from './prng.js';

const FISH_FRAMES = [
  [
    '        _____      ',
    '  \\\\  /     \\__    ',
    '   \\\\/  ___   o\\   ',
    '   //\\  ~~~    /   ',
    '  //  \\_____/      ',
  ],
  [
    '        _____      ',
    '   \\  /     \\__    ',
    '   =\\/  ___   o\\   ',
    '   =/\\  ~~~    /   ',
    '   /  \\_____/      ',
  ],
  [
    '        _____      ',
    '  /|  /     \\__    ',
    '  >|\\/  ___   o\\   ',
    '  >|/\\  ~~~    /   ',
    '  \\|  \\_____/      ',
  ],
  [
    '        _____      ',
    '   \\  /     \\__    ',
    '   =\\/  ___   o\\   ',
    '   =/\\  ~~~    /   ',
    '   /  \\_____/      ',
  ],
];

const BUTTERFLY_FRAMES = [
  [
    '  .---.   .---.  ',
    ' /  o  \\ /  o  \\ ',
    '|   *   Y   *   |',
    ' \\  .  / \\  .  / ',
    '  `---\'   `---\'  ',
  ],
  [
    '    .--. .--.    ',
    '   / o  Y  o \\   ',
    '  |  *  |  *  |  ',
    '   \\ .  |  . /   ',
    '    `--\' `--\'    ',
  ],
  [
    '      .   .      ',
    '     /|\\ /|\\     ',
    '     || Y ||     ',
    '     \\| | |/     ',
    '      \'   \'      ',
  ],
  [
    '    .--. .--.    ',
    '   / o  Y  o \\   ',
    '  |  *  |  *  |  ',
    '   \\ .  |  . /   ',
    '    `--\' `--\'    ',
  ],
];

const ROCKET_BODY = [
  '    /\\    ',
  '   /  \\   ',
  '  | /\\ |  ',
  '  |(oo)|  ',
  '  |    |  ',
  ' /| || |\\ ',
  '/_|_||_|_\\',
];

const CAR_BASE = [
  '      ________       ',
  '   __/  |  \\  \\__    ',
  '  |__   |   \\____\\__ ',
  ' [===|___________|==]',
  '     (o)       (o)   ',
];

const WHEEL_CHARS = ['o', '+', 'x', '*'];

export const TEMPLATES = [
  {
    id: 'fish',
    name: 'Fish',
    category: 'template',
    type: 'sprite',
    aliases: ['fish', 'fishes', 'goldfish', 'koi', 'swim', 'سمك', 'سمكة', 'سمكه'],
    supportsDirection: true,
    interactionHint: 'Move pointer to guide fish · click/tap for bubble burst',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    frames: FISH_FRAMES,
    motion: 'Horizontal swim path with sinusoidal bobbing, 4-frame sweeping tail fin, and rising bubbles.',
    interaction: 'Pointer guides swimming depth/speed; click/tap spawns extra rising bubbles.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.bubbles = Array.from({ length: 10 }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          vy: 2.2 + rng.next() * 3.0,
          wobble: rng.next() * Math.PI * 2,
          big: rng.next() > 0.55,
        }));
        state.extraBubbles = [];
        state.fishY = rows * 0.5;
      }

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed;

      // Ambient water current bands
      for (let r = 2; r < rows - 1; r += 5) {
        for (let c = 0; c < cols; c++) {
          const wave = Math.sin(c * 0.19 - effT * 1.6 * dir + r * 0.9);
          if (wave > 0.86) {
            putCell(buf, c, r, wave > 0.94 ? '~' : '-', 0);
          }
        }
      }

      const span = cols + 22;
      const baseX = posMod(effT * 11 * dir + cols * 0.45, span) - 11;
      const ptr = state.ptr;
      let targetY = rows * 0.5 + Math.sin(effT * 2.1) * (rows * 0.16);
      if (ptr && ptr.active) {
        const py = ptr.y * rows;
        targetY = targetY * 0.55 + py * 0.45;
      }
      state.fishY = state.fishY + (targetY - state.fishY) * Math.min(1, dt * 6 + (t === 0 ? 1 : 0));

      const frameIdx = Math.floor(effT * 7) % FISH_FRAMES.length;
      const mouthX = baseX + (dir === 1 ? 9 : -9);

      if (ptr && ptr.burst > 0) {
        for (let k = 0; k < 4; k++) {
          state.extraBubbles.push({
            x: mouthX + (k - 1.5) * 1.4,
            y: state.fishY - 0.5 + (k % 2),
            vy: 4.5 + k * 0.9,
            wobble: k * 1.1,
            life: 2.8,
          });
        }
        ptr.burst = 0;
      }

      // Deterministic bubbles rising from mouth / water column
      for (let i = 0; i < state.bubbles.length; i++) {
        const b = state.bubbles[i];
        const by = posMod(b.y - effT * b.vy, rows);
        const bx = posMod(b.x + Math.sin(effT * 2.2 + b.wobble) * 1.3, cols);
        const ch = b.big ? (by < rows * 0.35 ? 'O' : 'o') : '.';
        putCell(buf, bx, by, ch, b.big ? 3 : 1);
      }

      // Extra click-burst bubbles (web interaction)
      for (let i = state.extraBubbles.length - 1; i >= 0; i--) {
        const b = state.extraBubbles[i];
        b.y -= b.vy * dt;
        b.x += Math.sin(effT * 4 + b.wobble) * dt * 2.2;
        b.life -= dt;
        if (b.life <= 0 || b.y < 0) {
          state.extraBubbles.splice(i, 1);
          continue;
        }
        putCell(buf, b.x, b.y, b.life > 1.5 ? 'O' : 'o', 3);
      }

      // Mouth trail bubble synced deterministically
      const trailPhase = posMod(effT * 1.8, 1);
      putCell(buf, mouthX + dir * 1.5, state.fishY - 1 - trailPhase * 5, trailPhase < 0.5 ? 'o' : 'O', 3);

      drawSprite(buf, FISH_FRAMES[frameIdx], baseX, state.fishY, 2, dir === -1, 'o');
    },
  },

  {
    id: 'candle',
    name: 'Candle',
    category: 'template',
    type: 'procedural',
    aliases: ['candle', 'candles', 'wax', 'flame', 'wick', 'شمعة', 'شمعه', 'شمع'],
    supportsDirection: false,
    interactionHint: 'Move pointer for wind · click/tap to extinguish or relight',
    defaults: { speed: 1.0, size: 'medium', color: 'amber', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Layered flickering flame, gradual wax melting cycle, extinguish smoke wisps, and seamless relight.',
    interaction: 'Horizontal pointer movement bends flame like wind; click/tap toggles extinguished/lit state.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.flickerSeeds = Array.from({ length: 12 }, () => rng.next() * Math.PI * 2);
        state.manualOut = false;
        state.wind = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.manualOut = !state.manualOut;
        ptr.burst = 0;
      }
      const targetWind = ptr && ptr.active ? clamp((ptr.x - 0.5) * 4.2 + ptr.vx * 1.6, -3.2, 3.2) : 0;
      state.wind = state.wind + (targetWind - state.wind) * Math.min(1, dt * 8 + (t === 0 ? 1 : 0));

      const effT = t * state.speed;
      const cycle = posMod(effT, 18.0);
      const cx = Math.floor(cols * 0.5);
      const baseY = rows - 2;

      // Melt down from 0..14.5s, extinguish & smoke 14.5..17.0s, relight 17.0..18.0s
      const autoOut = cycle >= 14.5 && cycle < 17.0;
      const isLit = !state.manualOut && !autoOut;
      const meltProgress = cycle < 14.5 ? cycle / 14.5 : cycle < 17.0 ? 1.0 : 1.0 - (cycle - 17.0);

      const maxWaxH = Math.max(4, Math.floor(rows * 0.44));
      const minWaxH = Math.max(2, Math.floor(rows * 0.16));
      const waxH = Math.max(2, Math.floor(maxWaxH - meltProgress * (maxWaxH - minWaxH) + 0.5));
      const waxW = Math.max(6, Math.min(10, Math.floor(cols * 0.14)));
      const halfW = Math.floor(waxW / 2);
      const waxTop = baseY - waxH;

      // Candle holder plate
      for (let dx = -halfW - 3; dx <= halfW + 3; dx++) {
        putCell(buf, cx + dx, baseY, Math.abs(dx) === halfW + 3 ? '\'' : '=', 0);
      }

      // Candle wax body + slow wax drips
      for (let y = waxTop; y < baseY; y++) {
        const isTop = y === waxTop;
        for (let dx = -halfW; dx <= halfW; dx++) {
          let ch = ' ';
          let tone = 1;
          if (dx === -halfW || dx === halfW) {
            ch = '|';
            tone = 1;
          } else if (isTop) {
            ch = '_';
            tone = 2;
          } else if (dx === -halfW + 1 && y - waxTop <= 1 + Math.floor(meltProgress * 3)) {
            ch = ':';
            tone = 2;
          } else if (dx === halfW - 1 && y - waxTop <= Math.floor(meltProgress * 2.5)) {
            ch = '.';
            tone = 2;
          } else {
            ch = y === waxTop + 1 ? '~' : ' ';
            tone = 0;
          }
          if (ch !== ' ') putCell(buf, cx + dx, y, ch, tone);
        }
      }

      // Wick
      const wickY = waxTop - 1;
      putCell(buf, cx, wickY, '|', isLit ? 2 : 0);

      if (isLit) {
        const flameH = Math.max(4, Math.min(7, Math.floor(rows * 0.28)));
        const fSway =
          Math.sin(effT * 7.5 + state.flickerSeeds[0]) * 0.55 +
          Math.sin(effT * 13.2 + state.flickerSeeds[1]) * 0.28 +
          state.wind;

        for (let fy = 0; fy < flameH; fy++) {
          const normH = fy / (flameH - 1);
          const halfSpan = Math.max(0, Math.floor((1 - Math.abs(normH - 0.35) * 1.45) * 2.6 + 0.5));
          const offsetX = fSway * normH * normH;
          const py = wickY - 1 - fy;

          for (let dx = -halfSpan; dx <= halfSpan; dx++) {
            const px = Math.floor(cx + offsetX + dx + 0.5);
            let ch = '*';
            let tone = 2;
            if (fy === flameH - 1) {
              ch = normH > 0.85 ? '^' : '.';
              tone = 1;
            } else if (Math.abs(dx) === 0 && fy <= 2) {
              ch = fy === 0 ? '@' : '#';
              tone = 3;
            } else if (Math.abs(dx) <= 1 && fy <= 3) {
              ch = rampChar(state.charset, 0.72 - fy * 0.08);
              tone = 2;
            } else {
              ch = Math.sin(effT * 11 + fy + dx) > 0 ? '+' : ':';
              tone = 1;
            }
            putCell(buf, px, py, ch, tone);
          }
        }

        // Subtle warm halo sparkles
        const sparkY = wickY - flameH - 1 - Math.floor(posMod(effT * 3.2, 3));
        const sparkX = cx + Math.floor(fSway * 1.4 + Math.sin(effT * 6) + 0.5);
        putCell(buf, sparkX, sparkY, '.', 1);
      } else {
        // Rising curling smoke wisps when extinguished
        for (let s = 1; s <= 6; s++) {
          const sy = wickY - s - Math.floor(posMod(effT * 2.6, 1.5));
          const sx = cx + Math.floor(Math.sin(effT * 3.5 + s * 0.8) * (0.8 + s * 0.35) + state.wind * s * 0.25 + 0.5);
          const ch = s < 3 ? '~' : s < 5 ? 's' : '.';
          putCell(buf, sx, sy, ch, 0);
        }
      }
    },
  },

  {
    id: 'butterfly',
    name: 'Butterfly',
    category: 'template',
    type: 'sprite',
    aliases: ['butterfly', 'butterflies', 'moth', 'wings', 'فراشة', 'فراشه'],
    supportsDirection: false,
    interactionHint: 'Move pointer to guide flight · click/tap for sparkle burst',
    defaults: { speed: 1.0, size: 'medium', color: 'rose', charset: 'classic', direction: 'right', seed: 1337 },
    frames: BUTTERFLY_FRAMES,
    motion: '4-frame flapping wings along a smooth figure-8 Lissajous flight path with trailing sparkles.',
    interaction: 'Drifts gracefully toward pointer; click/tap startles into rapid flap + dust sparkles.',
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
        state.dust = Array.from({ length: 12 }, (_, i) => ({
          phase: i * 0.42 + rng.next() * 0.5,
          ox: (rng.next() - 0.5) * 6,
          oy: (rng.next() - 0.5) * 3,
        }));
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.startle = 1.0;
        ptr.burst = 0;
      }
      state.startle = Math.max(0, state.startle - dt * 1.4);

      const effT = t * state.speed;
      let tx = cols * 0.5 + Math.sin(effT * 1.15) * (cols * 0.28);
      let ty = rows * 0.5 + Math.sin(effT * 2.3) * (rows * 0.22);

      if (ptr && ptr.active) {
        tx = tx * 0.35 + ptr.x * cols * 0.65;
        ty = ty * 0.35 + ptr.y * rows * 0.65;
      }

      const follow = t === 0 ? 1 : Math.min(1, dt * 4.5);
      state.bx += (tx - state.bx) * follow;
      state.by += (ty - state.by) * follow;

      // Trailing sparkles behind flight curve
      for (let i = 0; i < state.dust.length; i++) {
        const d = state.dust[i];
        const age = effT - d.phase * 0.32;
        const dx = cols * 0.5 + Math.sin(age * 1.15) * (cols * 0.28) + d.ox;
        const dy = rows * 0.5 + Math.sin(age * 2.3) * (rows * 0.22) + d.oy + Math.sin(effT * 2 + i) * 0.6;
        putCell(buf, dx, dy, i % 3 === 0 ? '*' : '.', i % 2 === 0 ? 1 : 0);
      }

      const flapRate = 9 + state.startle * 11;
      const frameIdx = Math.floor(effT * flapRate) % BUTTERFLY_FRAMES.length;
      drawSprite(buf, BUTTERFLY_FRAMES[frameIdx], state.bx, state.by, 2, false, 'o*Y');
    },
  },

  {
    id: 'eye',
    name: 'Eye',
    category: 'template',
    type: 'procedural',
    aliases: ['eye', 'eyes', 'iris', 'pupil', 'blink', 'عين', 'عيون'],
    supportsDirection: false,
    interactionHint: 'Move pointer to track gaze · click/tap to blink',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Procedural almond eyelids with periodic natural blinking and smooth iris/pupil gaze tracking.',
    interaction: 'Pupil tracks pointer/touch in real time; click/tap triggers an immediate blink.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.gazeX = 0;
        state.gazeY = 0;
        state.manualBlink = 0;
      }

      const ptr = state.ptr;
      if (ptr && ptr.burst > 0) {
        state.manualBlink = 1.0;
        ptr.burst = 0;
      }
      if (state.manualBlink > 0) {
        state.manualBlink = Math.max(0, state.manualBlink - dt * 4.5);
      }

      const effT = t * state.speed;
      const blinkCycle = posMod(effT, 3.6);
      let openness = 1.0;
      if (blinkCycle > 3.25) {
        const bp = (blinkCycle - 3.25) / 0.35;
        openness = Math.abs(Math.cos(bp * Math.PI));
      }
      if (state.manualBlink > 0) {
        openness = Math.min(openness, Math.abs(state.manualBlink * 2 - 1));
      }

      // Autonomous scanning gaze when pointer inactive (great for Python parity!)
      let targetGx = Math.sin(effT * 0.9) * 0.45;
      let targetGy = Math.sin(effT * 0.55) * 0.25;
      if (ptr && ptr.active) {
        targetGx = clamp((ptr.x - 0.5) * 1.8, -0.75, 0.75);
        targetGy = clamp((ptr.y - 0.5) * 1.4, -0.5, 0.5);
      }
      const lerpK = t === 0 ? 1 : Math.min(1, dt * 10);
      state.gazeX += (targetGx - state.gazeX) * lerpK;
      state.gazeY += (targetGy - state.gazeY) * lerpK;

      const cx = cols * 0.5;
      const cy = rows * 0.5;
      const rx = Math.max(10, cols * 0.34);
      const ry = Math.max(4, rows * 0.36) * Math.max(0.08, openness);
      const irisR = Math.max(3, Math.min(rx * ASPECT * 0.52, rows * 0.26));
      const pupilR = irisR * 0.44;
      const irisCx = cx + state.gazeX * (rx * 0.32);
      const irisCy = cy + state.gazeY * (rows * 0.16);

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const nx = (x - cx) / rx;
          if (Math.abs(nx) > 1.04) continue;

          // Almond eyelid boundary
          const lidH = Math.max(0, 1 - nx * nx) * ry;
          const dy = y - cy;
          const absDy = Math.abs(dy);

          if (Math.abs(absDy - lidH) < 0.72) {
            const ch = openness < 0.2 ? '-' : dy < 0 ? (nx < -0.35 ? '/' : nx > 0.35 ? '\\' : '-') : (nx < -0.35 ? '\\' : nx > 0.35 ? '/' : '_');
            putCell(buf, x, y, ch, 2);
            continue;
          }

          if (absDy < lidH) {
            const idx = (x - irisCx) * ASPECT;
            const idy = y - irisCy;
            const d = Math.hypot(idx, idy);

            if (d <= pupilR) {
              const isGlint = idx < -pupilR * 0.2 && idy < -pupilR * 0.1 && d > pupilR * 0.2;
              putCell(buf, x, y, isGlint ? '*' : '@', isGlint ? 3 : 0);
            } else if (d <= irisR) {
              const radial = 1 - (d - pupilR) / Math.max(0.1, irisR - pupilR);
              const ch = rampChar(state.charset, 0.35 + radial * 0.55);
              putCell(buf, x, y, ch, radial > 0.55 ? 3 : 2);
            } else {
              putCell(buf, x, y, '.', 0);
            }
          }
        }
      }
    },
  },

  {
    id: 'cat',
    name: 'Cat',
    category: 'template',
    type: 'sprite',
    aliases: ['cat', 'cats', 'kitty', 'kitten', 'feline', 'meow', 'قط', 'قطة', 'قطه', 'بسة', 'بسه'],
    supportsDirection: false,
    interactionHint: 'Move pointer to guide eyes · click/tap for slow blink & ear twitch',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Sitting ASCII cat with periodic eye blinks, subtle breathing, ear twitch, and sinuous swaying tail.',
    interaction: 'Eyes glance toward pointer; click/tap triggers ear twitch and affectionate slow blink.',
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
        state.twitch = 0.65;
        ptr.burst = 0;
      }
      state.twitch = Math.max(0, state.twitch - dt);

      const effT = t * state.speed;
      const cx = Math.floor(cols * 0.48);
      const cy = Math.floor(rows * 0.54);

      const autoBlink = posMod(effT, 4.0) > 3.72;
      const happyBlink = state.twitch > 0.15;
      const lookLeft = ptr && ptr.active && ptr.x < 0.38;
      const lookRight = ptr && ptr.active && ptr.x > 0.62;

      const eyeStr = happyBlink
        ? '^   ^'
        : autoBlink
          ? '-   -'
          : lookLeft
            ? 'o  o '
            : lookRight
              ? ' o  o'
              : 'o   o';

      const earRow = state.twitch > 0.3 ? '  /\\_/\\~  ' : '  /\\_/\\   ';
      const catLines = [
        earRow,
        ` ( ${eyeStr} ) `,
        ' =( ^ )=  ',
        '  /   \\   ',
        ' (|   |)  ',
        '  \\___/   ',
      ];

      const breatheY = Math.sin(effT * 2.1) > 0.7 ? -0.3 : 0;
      drawSprite(buf, catLines, cx, cy + breatheY, 2, false, 'o^');

      // Procedurally curling/swaying tail beside the cat
      const tailBaseX = cx + 5;
      const tailBaseY = cy + 2;
      for (let s = 0; s < 6; s++) {
        const sway = Math.sin(effT * 2.8 - s * 0.55) * (0.7 + s * 0.28);
        const tx = tailBaseX + s * 0.85 + sway * 0.6;
        const ty = tailBaseY - s * 0.75 + Math.cos(effT * 2.2 + s * 0.4) * 0.35;
        const ch = s === 5 ? '~' : s % 2 === 0 ? ')' : '(';
        putCell(buf, tx, ty, ch, s >= 4 ? 3 : 1);
      }

      // Ground shadow line
      for (let dx = -6; dx <= 8; dx++) {
        putCell(buf, cx + dx, cy + 4, dx % 2 === 0 ? '-' : '.', 0);
      }
    },
  },

  {
    id: 'dog',
    name: 'Dog',
    category: 'template',
    type: 'sprite',
    aliases: ['dog', 'dogs', 'puppy', 'pup', 'hound', 'woof', 'كلب', 'جرو'],
    supportsDirection: false,
    interactionHint: 'Hover to speed tail wag · click/tap for a happy jump',
    defaults: { speed: 1.0, size: 'medium', color: 'amber', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Lively wagging tail, cheerful head bobbing, panting tongue, and playful bounce.',
    interaction: 'Hover excites faster tail wag; click/tap triggers a happy hop with bark marks.',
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
      state.hop = Math.max(0, state.hop - dt * 2.4);

      const effT = t * state.speed;
      const wagRate = (ptr && ptr.active ? 16 : 9) * state.speed;
      const wagIdx = Math.floor(t * wagRate) % 4;
      const tails = ['\\', '|', '/', '|'];
      const tailCh = tails[wagIdx];
      const tailTip = wagIdx === 0 ? '\\' : wagIdx === 2 ? '/' : '^';

      const pant = Math.sin(effT * 5.0) > 0.15;
      const headBob = Math.sin(effT * 3.4) > 0.35 ? -1 : 0;
      const hopY = -Math.sin(state.hop * Math.PI) * 3.2;

      const cx = Math.floor(cols * 0.5);
      const baseY = Math.floor(rows * 0.58);
      const dogY = baseY + hopY;

      const head = [
        '   /^-----^\\  ',
        '  /  o   o  \\ ',
        ' ( ==  Y  == )',
        pant ? '   \\   U   /  ' : '   \\  ---  /  ',
      ];
      const body = [
        '    /====\\    ',
        '   /|    |\\   ',
        '  / |____| \\  ',
        '    ||  ||    ',
      ];

      drawSprite(buf, head, cx - 2, dogY - 3 + headBob * 0.4, 2, false, 'oU');
      drawSprite(buf, body, cx - 2, dogY + 1, 1, false, '=');

      // Animated wagging tail on right side
      putCell(buf, cx + 4, dogY + 1, tailCh, 3);
      putCell(buf, cx + 5 + (wagIdx === 2 ? 1 : wagIdx === 0 ? -1 : 0), dogY, tailTip, 3);

      // Happy bark marks on jump
      if (state.hop > 0.25) {
        putCell(buf, cx - 10, dogY - 5, '!', 3);
        putCell(buf, cx - 12, dogY - 4, '!', 2);
      }

      // Ground line
      for (let dx = -10; dx <= 10; dx++) {
        putCell(buf, cx + dx, baseY + 4, dx % 3 === 0 ? '_' : '.', 0);
      }
    },
  },

  {
    id: 'rocket',
    name: 'Rocket',
    category: 'template',
    type: 'sprite',
    aliases: ['rocket', 'rockets', 'spaceship', 'ship', 'launch', 'space', 'صاروخ', 'مركبة'],
    supportsDirection: false,
    interactionHint: 'Move pointer to steer · click/tap for turbo launch',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Idle ignition hover, roaring flame exhaust plume, starfield parallax, and full liftoff launch loop.',
    interaction: 'Horizontal pointer steers the rocket; click/tap fires turbo launch boost.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.stars = Array.from({ length: 28 }, () => ({
          x: rng.next() * cols,
          y: rng.next() * rows,
          sp: 4 + rng.next() * 12,
          ch: rng.next() > 0.6 ? '*' : '.',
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
      const isLaunching = cycle > 3.2 || state.boost > 0.1;

      const starSpeedMult = isLaunching ? 2.6 + state.boost * 2.0 : 0.7;
      for (let i = 0; i < state.stars.length; i++) {
        const st = state.stars[i];
        const sy = posMod(st.y + effT * st.sp * starSpeedMult, rows);
        putCell(buf, st.x, sy, isLaunching && st.sp > 11 ? '|' : st.ch, st.ch === '*' ? 1 : 0);
      }

      let targetX = cols * 0.5 + Math.sin(effT * 1.4) * (cols * 0.08);
      if (ptr && ptr.active) {
        targetX = clamp(ptr.x * cols, 8, cols - 8);
      }
      state.rx += (targetX - state.rx) * (t === 0 ? 1 : Math.min(1, dt * 7));

      let ry;
      if (cycle < 3.2) {
        // Hover & ignition tremble
        ry = rows * 0.6 + Math.sin(effT * 18) * 0.35;
      } else if (cycle < 7.2) {
        // Ascent
        const p = (cycle - 3.2) / 4.0;
        ry = rows * 0.6 - p * p * (rows + 10);
      } else {
        // Re-entry descent into hover
        const p = (cycle - 7.2) / 2.8;
        ry = rows + 6 - p * (rows * 0.4 + 6);
      }
      if (state.boost > 0.1) {
        ry -= state.boost * 4.0;
      }

      const jitterX = isLaunching ? Math.sin(effT * 42) * 0.6 : 0;
      const cx = state.rx + jitterX;

      // Exhaust plume underneath nozzle
      const flameLen = isLaunching ? 6 : 3;
      const flameChars = ['V', 'v', '*', '^', ':'];
      for (let f = 0; f < flameLen; f++) {
        const spread = Math.max(0, 2 - Math.floor(f * 0.45));
        for (let dx = -spread; dx <= spread; dx++) {
          const flick = Math.sin(effT * 24 + f * 1.9 + dx * 2.3);
          if (flick > -0.35 || f < 2) {
            const ch = flameChars[(f + Math.floor(effT * 16 + Math.abs(dx))) % flameChars.length];
            putCell(buf, cx + dx, ry + 4 + f, ch, f < 2 ? 3 : f < 4 ? 2 : 1);
          }
        }
      }

      drawSprite(buf, ROCKET_BODY, cx, ry, 2, false, 'o/\\');
    },
  },

  {
    id: 'heart',
    name: 'Heart',
    category: 'template',
    type: 'procedural',
    aliases: ['heart', 'hearts', 'love', 'pulse', 'heartbeat', 'قلب', 'حب'],
    supportsDirection: false,
    interactionHint: 'Hover for radiant glow · click/tap for strong pulse',
    defaults: { speed: 1.0, size: 'medium', color: 'rose', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Mathematical implicit heart surface with realistic double-beat cardiac lub-dub pulse.',
    interaction: 'Hover intensifies inner radiance; click/tap launches a shockwave beat.',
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
      state.kick = Math.max(0, state.kick - dt * 2.2);

      const effT = t * state.speed;
      // Double-beat lub-dub pulse curve
      const beatP = posMod(effT * 1.15, 1.0);
      const lub = Math.exp(-Math.pow((beatP - 0.14) / 0.065, 2));
      const dub = 0.65 * Math.exp(-Math.pow((beatP - 0.32) / 0.075, 2));
      const pulse = lub + dub + state.kick * 0.9;
      const scale = 1.0 + pulse * 0.16;

      const hoverBoost = ptr && ptr.active ? 0.18 : 0;
      const cx = cols * 0.5;
      const cy = rows * 0.52;
      const radius = Math.min(cols * ASPECT, rows) * 0.38 * scale;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const nx = ((x - cx) * ASPECT) / radius;
          const ny = -(y - cy) / radius;
          const a = nx * nx + ny * ny - 1;
          const val = a * a * a - nx * nx * ny * ny * ny;

          if (val <= 0) {
            const depth = clamp(Math.pow(-val, 0.25) + pulse * 0.25 + hoverBoost, 0.1, 1);
            const ch = rampChar(state.charset, depth);
            const tone = depth > 0.76 ? 3 : depth > 0.48 ? 2 : 1;
            putCell(buf, x, y, ch, tone);
          } else if (val < 0.22 + pulse * 0.26) {
            putCell(buf, x, y, val < 0.08 ? ':' : '.', 0);
          }
        }
      }
    },
  },

  {
    id: 'tree',
    name: 'Tree',
    category: 'template',
    type: 'procedural',
    aliases: ['tree', 'trees', 'forest', 'oak', 'pine', 'leaf', 'leaves', 'شجرة', 'شجره', 'شجر'],
    supportsDirection: true,
    interactionHint: 'Move pointer for wind gust · click/tap for falling leaf burst',
    defaults: { speed: 1.0, size: 'medium', color: 'matrix', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Height-weighted swaying foliage canopy with textured trunk and gently falling leaves.',
    interaction: 'Pointer controls wind direction/strength; click/tap shakes loose a burst of leaves.',
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      if (!state.init || state.initCols !== cols || state.initRows !== rows) {
        const rng = createPrng(state.seed);
        state.init = true;
        state.initCols = cols;
        state.initRows = rows;
        state.leaves = Array.from({ length: 14 }, () => ({
          x: cols * (0.28 + rng.next() * 0.44),
          y: rows * (0.15 + rng.next() * 0.65),
          vy: 1.6 + rng.next() * 2.0,
          phase: rng.next() * Math.PI * 2,
          ch: rng.next() > 0.5 ? ',' : '*',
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
      const ptrWind = ptr && ptr.active ? (ptr.x - 0.5) * 3.5 : dir * 1.1;
      const wind = ptrWind + Math.sin(effT * 1.7) * 0.8 + state.gust * 2.2 * dir;

      const cx = Math.floor(cols * 0.5);
      const groundY = rows - 2;

      // Ground
      for (let x = 2; x < cols - 2; x++) {
        putCell(buf, x, groundY, x % 5 === 0 ? ',' : '_', 0);
      }

      // Trunk
      const trunkTop = Math.floor(rows * 0.55);
      for (let y = trunkTop; y < groundY; y++) {
        const hRatio = (groundY - y) / Math.max(1, groundY - trunkTop);
        const sway = Math.floor(wind * 0.25 * hRatio + 0.5);
        const half = y >= groundY - 2 ? 2 : 1;
        for (let dx = -half; dx <= half; dx++) {
          const ch = dx === -half ? '|' : dx === half ? '|' : '#';
          putCell(buf, cx + sway + dx, y, ch, 1);
        }
      }

      // Swaying canopy lobes
      const canopyCy = Math.floor(rows * 0.36);
      const canopyRx = Math.max(8, Math.floor(cols * 0.22));
      const canopyRy = Math.max(4, Math.floor(rows * 0.26));
      for (let y = 1; y < trunkTop + 2; y++) {
        const heightFactor = clamp((groundY - y) / rows, 0, 1);
        const rowSway = Math.sin(effT * 2.1 + y * 0.35) * 0.8 + wind * heightFactor * 1.4;
        for (let x = 1; x < cols - 1; x++) {
          const nx = (x - (cx + rowSway)) / canopyRx;
          const ny = (y - canopyCy) / canopyRy;
          const d = nx * nx + ny * ny + Math.sin(x * 0.7 + y * 1.1) * 0.14;
          if (d < 1.0) {
            const shade = clamp(1 - d * 0.75 + Math.sin(effT * 3 + x * 0.4) * 0.1, 0.15, 1);
            const ch = rampChar(state.charset, shade);
            const tone = shade > 0.72 ? 3 : shade > 0.42 ? 2 : 1;
            putCell(buf, x, y, ch, tone);
          }
        }
      }

      // Falling leaves drifting in sine arcs
      const fallMult = 1 + state.gust * 1.8;
      for (let i = 0; i < state.leaves.length; i++) {
        const lf = state.leaves[i];
        const spanY = Math.max(4, groundY - Math.floor(rows * 0.22));
        const ly = Math.floor(rows * 0.22) + posMod(lf.y + effT * lf.vy * fallMult, spanY);
        const lx = posMod(lf.x + effT * wind * 2.1 + Math.sin(effT * 2.5 + lf.phase) * 2.4, cols);
        putCell(buf, lx, ly, lf.ch, i % 3 === 0 ? 3 : 2);
      }
    },
  },

  {
    id: 'car',
    name: 'Car',
    category: 'template',
    type: 'sprite',
    aliases: ['car', 'cars', 'auto', 'vehicle', 'drive', 'race', 'سيارة', 'سياره'],
    supportsDirection: true,
    interactionHint: 'Click/tap to toggle high-beam headlights & turbo boost',
    defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
    motion: 'Side-profile car cruising with spinning wheel spokes, scrolling dashed road, exhaust puffs, and headlight beams.',
    interaction: 'Click/tap toggles high-beam headlight cone + turbo boost.',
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
      state.turbo = Math.max(0, state.turbo - dt * 1.1);

      const dir = state.direction === 'left' ? -1 : 1;
      const effT = t * state.speed * (1 + state.turbo * 0.8);
      const roadY = rows - 3;

      // Distant stars / skyline dots scrolling slowly
      for (let i = 0; i < 14; i++) {
        const sx = posMod(i * 11.7 - effT * 3.5 * dir, cols);
        const sy = 2 + (i * 3) % Math.max(3, roadY - 7);
        putCell(buf, sx, sy, i % 4 === 0 ? '+' : '.', 0);
      }

      // Scrolling dashed highway
      for (let x = 0; x < cols; x++) {
        putCell(buf, x, roadY + 1, '_', 0);
        const dash = Math.floor(posMod(x + effT * 24 * dir, 8));
        if (dash < 4) putCell(buf, x, roadY, '=', 1);
      }

      const carX = cols * 0.5 + Math.sin(effT * 1.4) * (cols * 0.1);
      const bounce = Math.floor(effT * 14) % 4 === 0 ? -0.35 : 0;
      const carY = roadY - 3 + bounce;

      // Animated wheel spokes
      const spoke = WHEEL_CHARS[Math.floor(effT * 16) % WHEEL_CHARS.length];
      const frames = CAR_BASE.map((line, idx) => (idx === 4 ? line.replace(/o/g, spoke) : line));

      // Headlight beam cone
      if (state.highBeam) {
        const beamStart = carX + dir * 11;
        const beamLen = state.turbo > 0.1 ? 16 : 11;
        for (let d = 0; d < beamLen; d++) {
          const bx = beamStart + d * dir;
          const spread = Math.floor(d / 4);
          for (let dy = -spread; dy <= spread; dy++) {
            const ch = d < 4 ? '=' : d < 8 ? '-' : '.';
            putCell(buf, bx, carY + 1 + dy, ch, d < 5 ? 3 : 1);
          }
        }
      }

      // Exhaust puffs behind tailpipe
      for (let p = 0; p < 4; p++) {
        const age = posMod(effT * 3.5 + p * 0.25, 1.0);
        const ex = carX - dir * (11 + age * 10);
        const ey = carY + 2 - age * 2.2 + Math.sin(effT * 6 + p) * 0.4;
        putCell(buf, ex, ey, age < 0.35 ? 'o' : age < 0.7 ? 'O' : '.', age < 0.4 ? 1 : 0);
      }

      drawSprite(buf, frames, carX, carY, 2, dir === -1, spoke);
    },
  },
];
