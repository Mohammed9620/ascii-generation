const GLYPHS = '0123456789.:-+*/=<>{}[]#%@&$';
const BASE_GLYPHS = '01.:-+=';

export function createAsciiBackground(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const hwCores = navigator.hardwareConcurrency || 4;
  const devMem = navigator.deviceMemory || 8;
  const isWeakDevice = hwCores <= 4 || devMem <= 4;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let cols = 0;
  let rows = 0;
  let cellW = 24;
  let cellH = 26;
  let fontSize = 14;
  let qualityTier = isWeakDevice ? 1 : 0; // 0 = normal, 1 = light, 2 = ultra-light

  let energy = new Float32Array(0);
  let charIdx = new Uint8Array(0);
  let phase = new Float32Array(0);
  let scrambleTick = new Float32Array(0);

  let running = false;
  let rafId = 0;
  let lastTs = 0;
  let frameAccumulator = 0;
  let frameTimeEma = 16;
  let slowFrames = 0;
  let targetFps = isWeakDevice ? 30 : 45;
  let reducedMotion = reduceMotionQuery.matches;
  let panelOpen = false;

  const pointer = {
    x: -9999,
    y: -9999,
    prevX: -9999,
    prevY: -9999,
    speed: 0,
    active: false,
    lastMoveTs: 0,
  };

  const pulse = {
    active: false,
    progress: 0,
    duration: 0.78,
    originX: 0.5,
    originY: 0.5,
    targetX: 0.86,
    targetY: 0.5,
  };

  function getMaxCells() {
    if (qualityTier >= 2) return 750;
    if (qualityTier === 1) return 1250;
    return 2200;
  }

  function getDprCap() {
    if (qualityTier >= 2) return 1;
    if (qualityTier === 1) return 1.25;
    return 1.75;
  }

  function allocateGrid() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, getDprCap());

    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const maxCells = getMaxCells();
    const minSpacing = Math.sqrt((width * height) / maxCells);
    const baseSpacing = Math.max(22, Math.min(36, Math.ceil(minSpacing)));

    cellW = baseSpacing;
    cellH = Math.round(baseSpacing * 1.12);
    fontSize = Math.max(11, Math.min(16, Math.round(cellW * 0.56)));

    cols = Math.max(12, Math.ceil(width / cellW));
    rows = Math.max(8, Math.ceil(height / cellH));

    const total = cols * rows;
    energy = new Float32Array(total);
    charIdx = new Uint8Array(total);
    phase = new Float32Array(total);
    scrambleTick = new Float32Array(total);

    // Deterministic visual distribution across cells on resize
    let s = 1337;
    for (let i = 0; i < total; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      charIdx[i] = s % BASE_GLYPHS.length;
      phase[i] = ((s >>> 8) & 0xff) / 255 * Math.PI * 2;
      scrambleTick[i] = 0;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${fontSize}px "Cascadia Code", "JetBrains Mono", Consolas, monospace`;
  }

  function disturbSegment(x0, y0, x1, y1, speedNorm) {
    if (reducedMotion || cols === 0 || rows === 0) return;

    const radius = 64 + speedNorm * 140;
    const radiusSq = radius * radius;
    const boost = 0.42 + speedNorm * 0.72;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.min(10, Math.ceil(dist / (cellW * 0.85))));

    for (let s = 0; s <= steps; s++) {
      const f = steps === 0 ? 1 : s / steps;
      const px = x0 + dx * f;
      const py = y0 + dy * f;

      const minCol = Math.max(0, Math.floor((px - radius) / cellW));
      const maxCol = Math.min(cols - 1, Math.ceil((px + radius) / cellW));
      const minRow = Math.max(0, Math.floor((py - radius) / cellH));
      const maxRow = Math.min(rows - 1, Math.ceil((py + radius) / cellH));

      for (let r = minRow; r <= maxRow; r++) {
        const cy = (r + 0.5) * cellH;
        const ry = cy - py;
        const rySq = ry * ry;
        const rowOffset = r * cols;

        for (let c = minCol; c <= maxCol; c++) {
          const cx = (c + 0.5) * cellW;
          const rx = cx - px;
          const dSq = rx * rx + rySq;
          if (dSq >= radiusSq) continue;

          const falloff = 1 - Math.sqrt(dSq) / radius;
          const nextEnergy = falloff * falloff * boost;
          const idx = rowOffset + c;
          if (nextEnergy > energy[idx]) {
            energy[idx] = Math.min(1, nextEnergy);
          }
          if (falloff > 0.25 && Math.random() < 0.28 + speedNorm * 0.42) {
            charIdx[idx] = (Math.random() * GLYPHS.length) | 0;
          }
        }
      }
    }
  }

  function applyGenerationPulse(dt) {
    if (!pulse.active) return;
    pulse.progress += dt / pulse.duration;
    if (pulse.progress >= 1) {
      pulse.active = false;
      return;
    }

    const p = pulse.progress;
    const ease = 1 - Math.pow(1 - p, 3);
    const cx = (pulse.originX + (pulse.targetX - pulse.originX) * ease) * width;
    const cy = (pulse.originY + (pulse.targetY - pulse.originY) * ease) * height;
    const bandRadius = 110 + (1 - p) * 160;
    const strength = Math.sin(p * Math.PI) * 0.92;

    const minCol = Math.max(0, Math.floor((cx - bandRadius) / cellW));
    const maxCol = Math.min(cols - 1, Math.ceil((cx + bandRadius) / cellW));
    const minRow = Math.max(0, Math.floor((cy - bandRadius) / cellH));
    const maxRow = Math.min(rows - 1, Math.ceil((cy + bandRadius) / cellH));

    for (let r = minRow; r <= maxRow; r++) {
      const py = (r + 0.5) * cellH;
      const dy = py - cy;
      const rowOffset = r * cols;
      for (let c = minCol; c <= maxCol; c++) {
        const px = (c + 0.5) * cellW;
        const dx = px - cx;
        const d = Math.hypot(dx, dy);
        if (d > bandRadius) continue;
        const f = 1 - d / bandRadius;
        const idx = rowOffset + c;
        const nextE = f * strength;
        if (nextE > energy[idx]) {
          energy[idx] = Math.min(1, nextE);
        }
        if (f > 0.35 && Math.random() < 0.24) {
          charIdx[idx] = (Math.random() * GLYPHS.length) | 0;
        }
      }
    }
  }

  function drawStaticReduced() {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.085)';
    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * cellH;
      const rowOffset = r * cols;
      for (let c = 0; c < cols; c++) {
        const ch = BASE_GLYPHS[charIdx[rowOffset + c] % BASE_GLYPHS.length];
        ctx.fillText(ch, (c + 0.5) * cellW, y);
      }
    }
  }

  function renderFrame(ts, dt) {
    const startMs = performance.now();

    if (reducedMotion) {
      drawStaticReduced();
      return;
    }

    // Smooth decay of pointer speed when stationary
    if (ts - pointer.lastMoveTs > 60) {
      pointer.speed *= Math.max(0, 1 - dt * 6);
    }

    applyGenerationPulse(dt);

    ctx.clearRect(0, 0, width, height);

    const tSec = ts * 0.001;
    const decayRate = Math.exp(-dt * 2.65);

    // Batch base dim cells in one fillStyle pass, active cells in bright neon tiers
    ctx.fillStyle = 'rgba(38, 138, 214, 0.095)';
    const tierMid = [];
    const tierHigh = [];
    const tierPeak = [];

    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * cellH;
      const rowOffset = r * cols;

      for (let c = 0; c < cols; c++) {
        const idx = rowOffset + c;
        let e = energy[idx] * decayRate;
        if (e < 0.008) e = 0;
        energy[idx] = e;

        const x = (c + 0.5) * cellW;
        if (e === 0) {
          const shimmer = 0.5 + 0.5 * Math.sin(tSec * 0.75 + phase[idx]);
          if (shimmer > 0.22) {
            ctx.fillText(BASE_GLYPHS[charIdx[idx] % BASE_GLYPHS.length], x, y);
          }
          continue;
        }

        scrambleTick[idx] += dt * (4 + e * 14);
        if (scrambleTick[idx] >= 1) {
          scrambleTick[idx] = 0;
          charIdx[idx] = (charIdx[idx] + 1 + ((Math.random() * 5) | 0)) % GLYPHS.length;
        }

        const ch = GLYPHS[charIdx[idx] % GLYPHS.length];
        if (e > 0.68) {
          tierPeak.push(ch, x, y);
        } else if (e > 0.30) {
          tierHigh.push(ch, x, y);
        } else {
          tierMid.push(ch, x, y);
        }
      }
    }

    if (tierMid.length > 0) {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.34)';
      for (let i = 0; i < tierMid.length; i += 3) {
        ctx.fillText(tierMid[i], tierMid[i + 1], tierMid[i + 2]);
      }
    }

    if (tierHigh.length > 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.68)';
      for (let i = 0; i < tierHigh.length; i += 3) {
        ctx.fillText(tierHigh[i], tierHigh[i + 1], tierHigh[i + 2]);
      }
    }

    if (tierPeak.length > 0) {
      ctx.fillStyle = 'rgba(165, 243, 252, 0.94)';
      for (let i = 0; i < tierPeak.length; i += 3) {
        ctx.fillText(tierPeak[i], tierPeak[i + 1], tierPeak[i + 2]);
      }
    }

    // Adaptive downgrade on weak devices if render budget is exceeded
    const renderMs = performance.now() - startMs;
    frameTimeEma = frameTimeEma * 0.9 + renderMs * 0.1;
    if (frameTimeEma > 14 && qualityTier < 2) {
      slowFrames++;
      if (slowFrames > 25) {
        slowFrames = 0;
        qualityTier++;
        targetFps = Math.max(20, targetFps - 10);
        allocateGrid();
      }
    } else {
      slowFrames = Math.max(0, slowFrames - 1);
    }
  }

  function loop(ts) {
    if (!running) return;
    rafId = window.requestAnimationFrame(loop);

    if (lastTs === 0) {
      lastTs = ts;
      return;
    }

    const rawDt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    frameAccumulator += rawDt;

    const minFrameDt = 1 / targetFps;
    if (frameAccumulator < minFrameDt) return;

    const dt = Math.min(0.1, frameAccumulator);
    frameAccumulator = 0;
    renderFrame(ts, dt);
  }

  function handlePointer(clientX, clientY) {
    if (reducedMotion) return;
    const now = performance.now();
    const dtMs = Math.max(8, now - pointer.lastMoveTs);

    if (!pointer.active) {
      pointer.prevX = clientX;
      pointer.prevY = clientY;
      pointer.active = true;
    } else {
      pointer.prevX = pointer.x;
      pointer.prevY = pointer.y;
    }

    pointer.x = clientX;
    pointer.y = clientY;
    pointer.lastMoveTs = now;

    const dist = Math.hypot(pointer.x - pointer.prevX, pointer.y - pointer.prevY);
    const instSpeed = (dist / dtMs) * 1000; // px/sec
    pointer.speed = pointer.speed * 0.6 + instSpeed * 0.4;
    const speedNorm = Math.min(1, pointer.speed / 1400);

    disturbSegment(pointer.prevX, pointer.prevY, pointer.x, pointer.y, speedNorm);
  }

  function onPointerMove(e) {
    handlePointer(e.clientX, e.clientY);
  }

  function onTouchMove(e) {
    if (e.touches && e.touches.length > 0) {
      const t = e.touches[0];
      handlePointer(t.clientX, t.clientY);
    }
  }

  function onPointerLeave() {
    pointer.active = false;
    pointer.speed = 0;
  }

  let resizeTimer = 0;
  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      allocateGrid();
      if (reducedMotion) drawStaticReduced();
    }, 100);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopLoop();
    } else if (!reducedMotion && running) {
      lastTs = 0;
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function onReducedMotionChange(e) {
    reducedMotion = e.matches;
    if (reducedMotion) {
      stopLoop();
      drawStaticReduced();
    } else if (running && !document.hidden) {
      lastTs = 0;
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function start() {
    if (running) return;
    running = true;
    allocateGrid();

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reduceMotionQuery.addEventListener('change', onReducedMotionChange);

    if (reducedMotion) {
      drawStaticReduced();
    } else {
      lastTs = 0;
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function stop() {
    running = false;
    stopLoop();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    reduceMotionQuery.removeEventListener('change', onReducedMotionChange);
  }

  function triggerPulse() {
    if (reducedMotion) return;
    const isMobile = window.innerWidth <= 860;
    pulse.active = true;
    pulse.progress = 0;
    pulse.originX = panelOpen && !isMobile ? 0.34 : 0.5;
    pulse.originY = 0.48;
    pulse.targetX = isMobile ? 0.5 : 0.86;
    pulse.targetY = isMobile ? 0.82 : 0.5;
  }

  function setPanelOpen(open) {
    panelOpen = Boolean(open);
  }

  function getStats() {
    return {
      cols,
      rows,
      cellCount: cols * rows,
      dpr,
      targetFps,
      qualityTier,
      reducedMotion,
      running: running && !document.hidden && !reducedMotion,
    };
  }

  return { start, stop, triggerPulse, setPanelOpen, getStats };
}
