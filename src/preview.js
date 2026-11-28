import { ASPECT, DEFAULT_FPS, createBuffer, bufferToText } from './prng.js';
import { SIZE_PRESETS, COLOR_THEMES, CHARSETS } from './panel.js';

export function createSceneState(scene, config) {
  const preset = SIZE_PRESETS[config.size] || SIZE_PRESETS.medium;
  const charsetObj = CHARSETS[config.charset] || CHARSETS.classic;
  const cols = scene.id === 'image' && scene.imageData ? scene.imageData.cols : preset.cols;
  const rows = scene.id === 'image' && scene.imageData ? scene.imageData.rows : preset.rows;

  const buf = createBuffer(cols, rows);
  if (scene.type === 'image' || scene.useCellRgb) {
    buf.rgbs = new Array(cols * rows).fill(null);
  }

  return {
    buf,
    cols,
    rows,
    seed: config.seed ?? 1337,
    speed: Number(config.speed ?? 1.0),
    color: config.color || 'neon',
    charset: charsetObj.chars,
    charsetKey: config.charset || 'classic',
    direction: config.direction || 'right',
    reducedMotion: Boolean(config.reducedMotion),
    aspect: ASPECT,
    imageData: scene.imageData || null,
    ptr: {
      x: 0.5,
      y: 0.5,
      active: false,
      down: false,
      vx: 0,
      vy: 0,
      burst: 0,
    },
    init: false,
    initCols: 0,
    initRows: 0,
  };
}

export function renderSingleFrameText(scene, config, t = 0, dt = 1 / DEFAULT_FPS) {
  const state = createSceneState(scene, config);
  scene.render(t, dt, state.cols, state.rows, state);
  return bufferToText(state.buf);
}

export function mountPreview(container, scene, initialConfig) {
  const canvas = document.createElement('canvas');
  canvas.className = 'preview-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Animated ASCII preview of ${scene.name}`);
  container.innerHTML = '';
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d', { alpha: false });
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  let config = { ...initialConfig, reducedMotion: reduceMotionQuery.matches };
  let state = createSceneState(scene, config);
  let simTime = 0;
  let paused = false;
  let destroyed = false;
  let rafId = 0;
  let watchdogId = 0;
  let clockOrigin = 0;
  let pausedAt = 0;
  let hiddenAt = 0;
  let lastPaintNow = 0;
  let lastSimPainted = 0;
  let cellW = 7;
  let cellH = 14;
  let fontSize = 12;
  let dpr = 1;

  const fixedDt = 1 / DEFAULT_FPS;

  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxW = Math.max(260, container.clientWidth - 14);
    const desiredCellW = Math.max(4.5, Math.min(8.2, maxW / state.cols));
    cellW = desiredCellW;
    cellH = desiredCellW / ASPECT; // exact 0.5 aspect ratio matching terminal cells
    fontSize = Math.max(9, Math.round(cellH * 0.86));

    const cssW = Math.round(state.cols * cellW);
    const cssH = Math.round(state.rows * cellH);

    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${fontSize}px "Cascadia Code", "JetBrains Mono", Consolas, monospace`;
  }

  function paintBuffer() {
    const theme = COLOR_THEMES[state.color] || COLOR_THEMES.neon;
    const palette = theme.palette;
    const { cols, rows, chars, tones, rgbs } = state.buf;
    const cssW = cols * cellW;
    const cssH = rows * cellH;

    const solidBgRgb = scene.useCellRgb && state.buf.bgRgb ? state.buf.bgRgb : null;
    if (solidBgRgb) {
      ctx.fillStyle = theme.mode === 'mono' ? '#04060c' : `rgb(${solidBgRgb[0]},${solidBgRgb[1]},${solidBgRgb[2]})`;
      ctx.fillRect(0, 0, cssW, cssH);
    } else {
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, cssW, cssH);

      // Faint architectural cell grid inside preview scene
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = 'rgba(165, 208, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 0; c <= cols; c += 2) {
        const x = Math.round(c * cellW * dpr) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
      }
      for (let r = 0; r <= rows; r += 2) {
        const y = Math.round(r * cellH * dpr) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (rgbs) {
      if (scene.useCellRgb) {
        for (let r = 0; r < rows; r++) {
          const top = r * cellH;
          const off = r * cols;
          for (let c = 0; c < cols; c++) {
            const idx = off + c;
            const rgb = rgbs[idx];
            if (!rgb) continue;
            const ch = chars[idx];
            if (ch === ' ') {
              if (!solidBgRgb) {
                ctx.fillStyle =
                  theme.mode === 'mono'
                    ? 'rgb(4,6,12)'
                    : `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
                ctx.fillRect(c * cellW - 0.5, top - 0.5, cellW + 1.2, cellH + 1.2);
              }
            } else if (theme.mode !== 'mono') {
              const alpha = solidBgRgb
                ? (tones[idx] === 3 ? 0.28 : tones[idx] === 2 ? 0.18 : tones[idx] === 1 ? 0.09 : 0)
                : (tones[idx] === 3 ? 0.14 : tones[idx] === 2 ? 0.08 : 0);
              if (alpha > 0) {
                ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
                ctx.fillRect(c * cellW + 0.3, top + 0.4, Math.max(2, cellW - 0.6), Math.max(2, cellH - 0.8));
              }
            }
          }
        }
      }

      let lastFill = '';
      for (let r = 0; r < rows; r++) {
        const y = (r + 0.5) * cellH;
        const off = r * cols;
        for (let c = 0; c < cols; c++) {
          const idx = off + c;
          const ch = chars[idx];
          if (ch === ' ') continue;
          const rgb = rgbs[idx];
          const fill =
            theme.mode === 'mono' || !rgb
              ? `rgb(${palette[Math.max(0, Math.min(3, tones[idx]))].join(',')})`
              : `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          if (fill !== lastFill) {
            ctx.fillStyle = fill;
            lastFill = fill;
          }
          ctx.fillText(ch, (c + 0.5) * cellW, y);
        }
      }
      return;
    }

    // Soft tinted cell blocks on solid/bright body tones (tones 1..3) for lush silhouette depth
    const tileAlpha = [0, 0.07, 0.15, 0.24];
    const padX = 0.5;
    const padY = 0.8;
    const tileW = Math.max(2, cellW - padX * 2);
    const tileH = Math.max(2, cellH - padY * 2);

    for (let tBucket = 1; tBucket < 4; tBucket++) {
      const rgb = palette[tBucket];
      ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${tileAlpha[tBucket]})`;
      for (let r = 0; r < rows; r++) {
        const top = r * cellH + padY;
        const off = r * cols;
        for (let c = 0; c < cols; c++) {
          const idx = off + c;
          if (tones[idx] === tBucket && chars[idx] !== ' ') {
            ctx.fillRect(c * cellW + padX, top, tileW, tileH);
          }
        }
      }
    }

    // Crisp monochrome/palette glyphs batched by tone bucket
    for (let tBucket = 0; tBucket < 4; tBucket++) {
      const rgb = palette[tBucket];
      ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      for (let r = 0; r < rows; r++) {
        const y = (r + 0.5) * cellH;
        const off = r * cols;
        for (let c = 0; c < cols; c++) {
          const idx = off + c;
          if (tones[idx] === tBucket && chars[idx] !== ' ') {
            ctx.fillText(chars[idx], (c + 0.5) * cellW, y);
          }
        }
      }
    }
  }

  function isCanvasVisible() {
    if (document.hidden) return false;
    const rect = canvas.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function stepAndDraw(dt) {
    scene.render(simTime, dt, state.cols, state.rows, state);
    paintBuffer();
  }

  function syncWallClock(now) {
    if (!clockOrigin) {
      if (!isCanvasVisible()) return;
      // Anchor simTime = 0 strictly at the first visible painted Ready frame
      clockOrigin = now;
      lastPaintNow = now;
      lastSimPainted = 0;
      simTime = 0;
      return;
    }
    const nextSim = Math.max(0, (now - clockOrigin) / 1000);
    const realDt = Math.max(0, nextSim - lastSimPainted);
    if (realDt < fixedDt * 0.92) return;
    simTime = nextSim;
    lastSimPainted = nextSim;
    lastPaintNow = now;
    stepAndDraw(Math.min(0.1, realDt));
  }

  function loop() {
    if (destroyed) return;
    rafId = window.requestAnimationFrame(loop);
    if (paused || document.hidden) return;
    syncWallClock(performance.now());
  }

  function onVisibilityChange() {
    const now = performance.now();
    if (document.hidden) {
      if (!hiddenAt && clockOrigin && !paused) {
        hiddenAt = now;
      }
    } else if (hiddenAt) {
      if (clockOrigin && !paused) {
        clockOrigin += now - hiddenAt;
      }
      hiddenAt = 0;
      lastPaintNow = now;
    }
  }

  function updatePointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    state.ptr.vx = nx - state.ptr.x;
    state.ptr.vy = ny - state.ptr.y;
    state.ptr.x = nx;
    state.ptr.y = ny;
    state.ptr.active = true;
  }

  function onPointerMove(e) {
    updatePointer(e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    updatePointer(e.clientX, e.clientY);
    state.ptr.down = true;
    state.ptr.burst = 1;
    if (paused || reduceMotionQuery.matches) {
      stepAndDraw(fixedDt);
    }
  }

  function onPointerUp() {
    state.ptr.down = false;
  }

  function onPointerLeave() {
    state.ptr.active = false;
    state.ptr.down = false;
    state.ptr.vx = 0;
    state.ptr.vy = 0;
  }

  function onResize() {
    resizeCanvas();
    paintBuffer();
  }

  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
  canvas.addEventListener('pointerup', onPointerUp, { passive: true });
  canvas.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);

  resizeCanvas();
  scene.render(0, fixedDt, state.cols, state.rows, state);
  paintBuffer();
  simTime = 0;

  if (!reduceMotionQuery.matches) {
    rafId = window.requestAnimationFrame(loop);
    // Watchdog ensures active wall-clock progression even if rAF is throttled in an occluded/automated window
    watchdogId = window.setInterval(() => {
      if (destroyed || paused || document.hidden) return;
      const now = performance.now();
      if (!clockOrigin || now - lastPaintNow >= 220) {
        syncWallClock(now);
      }
    }, 250);
  }

  return {
    updateConfig(nextConfig) {
      const sizeChanged = nextConfig.size !== config.size;
      const seedChanged = nextConfig.seed !== config.seed;
      const imageRebaked = scene.id === 'image' && (sizeChanged || nextConfig.charset !== config.charset);
      config = { ...nextConfig, reducedMotion: reduceMotionQuery.matches };

      if (sizeChanged || seedChanged || imageRebaked) {
        state = createSceneState(scene, config);
        simTime = 0;
        clockOrigin = 0;
        pausedAt = 0;
        hiddenAt = 0;
        lastPaintNow = 0;
        lastSimPainted = 0;
        resizeCanvas();
      } else {
        const charsetObj = CHARSETS[config.charset] || CHARSETS.classic;
        state.speed = Number(config.speed ?? 1.0);
        state.color = config.color || 'neon';
        state.charset = charsetObj.chars;
        state.charsetKey = config.charset || 'classic';
        state.direction = config.direction || 'right';
        state.reducedMotion = Boolean(config.reducedMotion);
      }

      scene.render(simTime, fixedDt, state.cols, state.rows, state);
      paintBuffer();
    },
    togglePause() {
      const now = performance.now();
      paused = !paused;
      if (paused) {
        pausedAt = now;
      } else {
        if (pausedAt && clockOrigin) {
          clockOrigin += now - pausedAt;
        }
        pausedAt = 0;
        hiddenAt = 0;
        lastPaintNow = now;
      }
      return paused;
    },
    restart() {
      state = createSceneState(scene, config);
      simTime = 0;
      clockOrigin = 0;
      pausedAt = 0;
      hiddenAt = 0;
      lastPaintNow = 0;
      lastSimPainted = 0;
      paused = false;
      resizeCanvas();
      scene.render(0, fixedDt, state.cols, state.rows, state);
      paintBuffer();
    },
    getLastFrameText() {
      return bufferToText(state.buf);
    },
    destroy() {
      destroyed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (watchdogId) window.clearInterval(watchdogId);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.remove();
    },
  };
}
