const ACTIVE_GLYPHS = '0123456789.:-+*/=<>{}#%';
const SOFT_GLYPHS = '.:;-=+*#%01';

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
  let fontSize = 13;
  let qualityTier = isWeakDevice ? 1 : 0; // 0 = normal, 1 = light, 2 = ultra-light

  let energy = new Float32Array(0);
  let charIdx = new Uint8Array(0);
  let phase = new Float32Array(0);
  let scrambleTick = new Float32Array(0);

  let running = false;
  let rafId = 0;
  let lastTs = 0;
  let frameAccumulator = 0;
  let frameTimeEma = 14;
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
    const baseSpacing = Math.max(22, Math.min(34, Math.ceil(minSpacing)));

    cellW = baseSpacing;
    cellH = Math.round(baseSpacing * 1.12);
    fontSize = Math.max(11, Math.min(15, Math.round(cellW * 0.52)));

    cols = Math.max(12, Math.ceil(width / cellW));
    rows = Math.max(8, Math.ceil(height / cellH));

    const total = cols * rows;
    energy = new Float32Array(total);
    charIdx = new Uint8Array(total);
    phase = new Float32Array(total);
    scrambleTick = new Float32Array(total);

    let s = 1337;
    for (let i = 0; i < total; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      charIdx[i] = s % ACTIVE_GLYPHS.length;
      phase[i] = (((s >>> 8) & 0xff) / 255) * Math.PI * 2;
      scrambleTick[i] = 0;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${fontSize}px "Cascadia Code", "JetBrains Mono", Consolas, monospace`;
  }

  function drawCellGrid() {
    // Crisp device-pixel architectural cell grid (inspired by soft ASCII canvas craft)
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = 'rgba(170, 210, 255, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const x = Math.round(c * cellW * dpr) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
    }
    for (let r = 0; r <= rows; r++) {
      const y = Math.round(r * cellH * dpr) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function computeAmbientField(nx, ny, tSec) {
    // Organic flowing aurora-like ASCII ribbon waves gliding behind the liquid glass
    const w1 = Math.sin(nx * 4.8 - ny * 2.4 + tSec * 0.34);
    const w2 = Math.cos(nx * 2.6 + ny * 4.2 - tSec * 0.27);
    const w3 = Math.sin((nx + ny) * 3.4 + Math.sin(tSec * 0.22 + nx * 2.1) * 1.15 - tSec * 0.24);
    const combined = (w1 * 0.42 + w2 * 0.33 + w3 * 0.25) * 0.5 + 0.5;

    // Gentle center-band bias so soft luminous ribbons pass smoothly behind the glass bar
    const band = Math.exp(-Math.pow((ny - 0.50) / 0.38, 2));
    const ridge = Math.max(0, (combined - 0.54) / 0.46);
    return Math.min(1, ridge * ridge * (0.55 + band * 0.65));
  }

  function disturbSegment(x0, y0, x1, y1, speedNorm) {
    if (reducedMotion || cols === 0 || rows === 0) return;

    const radius = 68 + speedNorm * 130;
    const radiusSq = radius * radius;
    const boost = 0.44 + speedNorm * 0.64;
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
          if (falloff > 0.25 && Math.random() < 0.22 + speedNorm * 0.34) {
            charIdx[idx] = (Math.random() * ACTIVE_GLYPHS.length) | 0;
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
    const bandRadius = 115 + (1 - p) * 155;
    const strength = Math.sin(p * Math.PI) * 0.85;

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
        if (f > 0.35 && Math.random() < 0.2) {
          charIdx[idx] = (Math.random() * ACTIVE_GLYPHS.length) | 0;
        }
      }
    }
  }

  function paintScene(tSec, dt, isStatic) {
    ctx.clearRect(0, 0, width, height);
    drawCellGrid();

    const decayRate = isStatic ? 1 : Math.exp(-dt * 2.2);
    const padX = 1.5;
    const padY = 1.5;
    const boxW = Math.max(4, cellW - padX * 2);
    const boxH = Math.max(4, cellH - padY * 2);

    const tileWhisper = [];
    const tileSoft = [];
    const tileBright = [];
    const glyphAmbient = [];
    const glyphMid = [];
    const glyphHigh = [];
    const glyphPeak = [];

    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * cellH;
      const cellTop = r * cellH + padY;
      const ny = (r + 0.5) / rows;
      const rowOffset = r * cols;

      for (let c = 0; c < cols; c++) {
        const idx = rowOffset + c;
        let e = isStatic ? 0 : energy[idx] * decayRate;
        if (e < 0.008) e = 0;
        energy[idx] = e;

        const x = (c + 0.5) * cellW;
        const cellLeft = c * cellW + padX;
        const nx = (c + 0.5) / cols;

        const amb = computeAmbientField(nx, ny, tSec);
        const total = Math.min(1, Math.max(e, amb * 0.80));

        if (!isStatic && e > 0.08) {
          scrambleTick[idx] += dt * (3 + e * 11);
          if (scrambleTick[idx] >= 1) {
            scrambleTick[idx] = 0;
            charIdx[idx] = (charIdx[idx] + 1 + ((Math.random() * 4) | 0)) % ACTIVE_GLYPHS.length;
          }
        }

        if (total < 0.08) {
          const gentle = Math.sin((isStatic ? 0 : tSec * 0.55) + phase[idx]);
          if (gentle > 0.48) {
            glyphAmbient.push(SOFT_GLYPHS[charIdx[idx] % 3], x, y);
          }
          continue;
        }

        if (e > 0.45 || total > 0.66) {
          tileBright.push(cellLeft, cellTop);
        } else if (total > 0.36) {
          tileSoft.push(cellLeft, cellTop);
        } else if (total > 0.16) {
          tileWhisper.push(cellLeft, cellTop);
        }

        const ch =
          e > 0.14
            ? ACTIVE_GLYPHS[charIdx[idx] % ACTIVE_GLYPHS.length]
            : SOFT_GLYPHS[(Math.floor(total * (SOFT_GLYPHS.length - 1)) + (charIdx[idx] % 2)) % SOFT_GLYPHS.length];

        if (e > 0.62 || total > 0.86) {
          glyphPeak.push(ch, x, y);
        } else if (e > 0.28 || total > 0.48) {
          glyphHigh.push(ch, x, y);
        } else {
          glyphMid.push(ch, x, y);
        }
      }
    }

    // Soft 3-tier tinted cell blocks for smooth luminous depth behind the liquid glass
    if (tileWhisper.length > 0) {
      ctx.fillStyle = 'rgba(56, 152, 236, 0.065)';
      for (let i = 0; i < tileWhisper.length; i += 2) {
        ctx.fillRect(tileWhisper[i], tileWhisper[i + 1], boxW, boxH);
      }
    }

    if (tileSoft.length > 0) {
      ctx.fillStyle = 'rgba(66, 174, 255, 0.145)';
      for (let i = 0; i < tileSoft.length; i += 2) {
        ctx.fillRect(tileSoft[i], tileSoft[i + 1], boxW, boxH);
      }
    }

    if (tileBright.length > 0) {
      ctx.fillStyle = 'rgba(92, 200, 255, 0.26)';
      for (let i = 0; i < tileBright.length; i += 2) {
        ctx.fillRect(tileBright[i], tileBright[i + 1], boxW, boxH);
      }
    }

    // Crisp layered ASCII glyphs
    if (glyphAmbient.length > 0) {
      ctx.fillStyle = 'rgba(155, 198, 245, 0.16)';
      for (let i = 0; i < glyphAmbient.length; i += 3) {
        ctx.fillText(glyphAmbient[i], glyphAmbient[i + 1], glyphAmbient[i + 2]);
      }
    }

    if (glyphMid.length > 0) {
      ctx.fillStyle = 'rgba(116, 196, 255, 0.46)';
      for (let i = 0; i < glyphMid.length; i += 3) {
        ctx.fillText(glyphMid[i], glyphMid[i + 1], glyphMid[i + 2]);
      }
    }

    if (glyphHigh.length > 0) {
      ctx.fillStyle = 'rgba(165, 228, 255, 0.78)';
      for (let i = 0; i < glyphHigh.length; i += 3) {
        ctx.fillText(glyphHigh[i], glyphHigh[i + 1], glyphHigh[i + 2]);
      }
    }

    if (glyphPeak.length > 0) {
      ctx.fillStyle = 'rgba(235, 249, 255, 0.96)';
      for (let i = 0; i < glyphPeak.length; i += 3) {
        ctx.fillText(glyphPeak[i], glyphPeak[i + 1], glyphPeak[i + 2]);
      }
    }
  }

  function drawStaticReduced() {
    paintScene(1.2, 0, true);
  }

  function renderFrame(ts, dt) {
    const startMs = performance.now();

    if (reducedMotion) {
      drawStaticReduced();
      return;
    }

    if (ts - pointer.lastMoveTs > 60) {
      pointer.speed *= Math.max(0, 1 - dt * 6);
    }

    applyGenerationPulse(dt);
    paintScene(ts * 0.001, dt, false);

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
    const instSpeed = (dist / dtMs) * 1000;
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
      paintScene(0, 0, false);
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
