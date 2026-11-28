// Living ASCII landing scene: undulating koi fish & fluttering butterflies crossing
// a soft slate-dark ASCII grid behind the floating Dia-style liquid-glass search bar.
// Features multi-depth parallax/fog, diffusing trails, pointer steering/wake,
// click/tap ripples, generation surge, DPR/cell caps, weak-device adaptation,
// hidden-tab pause, and calm near-static reduced-motion mode.

const DENSITY_GLYPHS = '.:;-=+*#%@';
const WAKE_GLYPHS = '.:+*';
const INTERACT_GLYPHS = '0123456789.:-+*/=<>{}#%';
const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// Continuous koi half-width along body parameter s (0 = snout .. 1 = tail tip)
function koiHalfWidth(s) {
  if (s < 0.14) return 0.125 * Math.pow(Math.sin((s / 0.14) * (Math.PI * 0.5)), 0.65);
  if (s < 0.42) return 0.125 + 0.024 * Math.sin(((s - 0.14) / 0.28) * Math.PI);
  if (s < 0.80) return 0.125 - 0.095 * smoothstep(0.42, 0.80, s);
  return 0.030 + ((s - 0.80) / 0.20) * 0.125;
}

// Continuous morpho-style butterfly wing silhouette in unfolded body coordinates (u forward, v lateral)
function butterflyWingHit(u, vAbs) {
  // Forewing (upper lobe)
  const fu = u - 0.14;
  const fv = vAbs - 0.04;
  const fr = Math.hypot(fu * 1.18, fv * 0.88);
  const fAng = Math.atan2(fu, fv + 0.001);
  const fLimit = 0.52 + 0.14 * Math.cos(fAng * 2.1 - 0.45) - 0.08 * Math.sin(fAng * 3.0);
  if (fv >= 0 && fu > -0.22 && fr < fLimit) {
    return { hit: true, margin: fr / fLimit, lobe: 0 };
  }
  // Hindwing (lower trailing lobe)
  const hu = u + 0.28;
  const hv = vAbs - 0.03;
  const hr = Math.hypot(hu * 1.12, hv * 1.05);
  const hAng = Math.atan2(hu, hv + 0.001);
  const hLimit = 0.40 + 0.09 * Math.cos(hAng * 2.0 + 0.5);
  if (hv >= 0 && hu < 0.22 && hr < hLimit) {
    return { hit: true, margin: hr / hLimit, lobe: 1 };
  }
  return { hit: false, margin: 1, lobe: -1 };
}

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
  let cellW = 16;
  let cellH = 22;
  let fontSize = 13;
  let qualityTier = isWeakDevice ? 1 : 0; // 0 = normal, 1 = light, 2 = ultra-light

  // Per-cell buffers (flat typed arrays -> zero GC churn per frame)
  let trail = new Float32Array(0);
  let pointerGlow = new Float32Array(0);
  let cellFlag = new Uint8Array(0); // 0 empty, 1 body tile+glyph, 2 soft glyph
  let cellGlyph = new Uint8Array(0);
  let cellTier = new Uint8Array(0); // 0..4 color/depth intensity tier
  let cellAccent = new Uint8Array(0); // 0 sky-blue, 1 cyan-mint, 2 ice-white

  let entities = [];
  let ripples = [];

  let running = false;
  let rafId = 0;
  let lastTs = 0;
  let simTime = 0;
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

  const surge = {
    active: false,
    progress: 0,
    duration: 0.9,
    targetX: 0.85,
    targetY: 0.5,
  };

  function getMaxCells() {
    if (qualityTier >= 2) return 1800;
    if (qualityTier === 1) return 3400;
    return 6200;
  }

  function getDprCap() {
    if (qualityTier >= 2) return 1;
    if (qualityTier === 1) return 1.25;
    return 1.75;
  }

  function seededRand(seedState) {
    seedState.s = (Math.imul(seedState.s, 1664525) + 1013904223) >>> 0;
    return seedState.s / 4294967296;
  }

  function spawnEntities() {
    const rng = { s: 4242 };
    const isNarrow = width < 700;
    const koiCount = qualityTier >= 2 ? 3 : isNarrow ? 3 : 5;
    const flyCount = qualityTier >= 2 ? 2 : isNarrow ? 3 : 5;
    const list = [];

    // Spawn undulating ASCII koi crossing smoothly through the scene & behind the glass bar
    for (let i = 0; i < koiCount; i++) {
      const depth = 0.45 + (i / Math.max(1, koiCount - 1)) * 0.55;
      const baseAngle = i % 2 === 0 ? -0.14 + (seededRand(rng) - 0.5) * 0.24 : Math.PI + 0.14 + (seededRand(rng) - 0.5) * 0.24;
      const yNorm = i < 2 ? 0.42 + i * 0.14 : 0.16 + seededRand(rng) * 0.68;
      const xNorm = i < 2 ? 0.30 + i * 0.38 : seededRand(rng);
      const speed = (44 + seededRand(rng) * 26) * (0.68 + depth * 0.48);
      list.push({
        kind: 'koi',
        x: xNorm * width,
        y: yNorm * height,
        heading: baseAngle,
        baseHeading: baseAngle,
        speed,
        depth,
        span: (isNarrow ? 155 : 235) * (0.62 + depth * 0.48),
        phase: seededRand(rng) * TAU,
        meanderFreq: 0.42 + seededRand(rng) * 0.38,
        meanderSeed: seededRand(rng) * TAU,
        accent: i % 3 === 0 ? 1 : 0,
        startle: 0,
      });
    }

    // Spawn fluttering morpho-style ASCII butterflies gliding across the scene
    for (let i = 0; i < flyCount; i++) {
      const depth = 0.48 + (i / Math.max(1, flyCount - 1)) * 0.52;
      const baseAngle = -0.32 + (seededRand(rng) - 0.5) * 0.5;
      const xNorm = i === 0 ? 0.62 : i === 1 ? 0.24 : seededRand(rng);
      const yNorm = i === 0 ? 0.47 : i === 1 ? 0.34 : 0.16 + seededRand(rng) * 0.68;
      const speed = (38 + seededRand(rng) * 22) * (0.72 + depth * 0.42);
      list.push({
        kind: 'butterfly',
        x: xNorm * width,
        y: yNorm * height,
        heading: baseAngle,
        baseHeading: baseAngle,
        speed,
        depth,
        span: (isNarrow ? 102 : 148) * (0.65 + depth * 0.46),
        phase: seededRand(rng) * TAU,
        flapSpeed: 5.8 + seededRand(rng) * 2.2,
        meanderFreq: 0.72 + seededRand(rng) * 0.5,
        meanderSeed: seededRand(rng) * TAU,
        accent: i % 2 === 0 ? 0 : 1,
        startle: 0,
      });
    }

    list.sort((a, b) => a.depth - b.depth);
    entities = list;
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
    const aspect = 1.44;
    const minW = Math.sqrt((width * height) / (maxCells * aspect));
    cellW = Math.max(11, Math.min(20, Math.ceil(minW)));
    cellH = Math.round(cellW * aspect);
    fontSize = Math.max(9, Math.min(14, Math.round(cellW * 0.86)));

    cols = Math.max(16, Math.ceil(width / cellW));
    rows = Math.max(12, Math.ceil(height / cellH));

    const total = cols * rows;
    trail = new Float32Array(total);
    pointerGlow = new Float32Array(total);
    cellFlag = new Uint8Array(total);
    cellGlyph = new Uint8Array(total);
    cellTier = new Uint8Array(total);
    cellAccent = new Uint8Array(total);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${fontSize}px "Cascadia Code", "JetBrains Mono", Consolas, monospace`;

    spawnEntities();
  }

  function drawCellGrid() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = 'rgba(170, 212, 255, 0.048)';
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

  function addTrail(px, py, amount) {
    const c = Math.floor(px / cellW);
    const r = Math.floor(py / cellH);
    if (c < 0 || c >= cols || r < 0 || r >= rows) return;
    const idx = r * cols + c;
    trail[idx] = Math.min(1, trail[idx] + amount);
  }

  function plotEntityCell(c, r, glyphIdx, tier, accent, solid) {
    if (c < 0 || c >= cols || r < 0 || r >= rows) return;
    const idx = r * cols + c;
    if (!solid && cellFlag[idx] === 1) return;
    cellFlag[idx] = solid ? 1 : 2;
    cellGlyph[idx] = glyphIdx;
    cellTier[idx] = tier;
    cellAccent[idx] = accent;
  }

  function rasterizeKoi(e) {
    const len = e.span;
    const cosH = Math.cos(e.heading);
    const sinH = Math.sin(e.heading);
    const reach = len * 0.72;
    const minC = Math.max(0, Math.floor((e.x - reach) / cellW));
    const maxC = Math.min(cols - 1, Math.ceil((e.x + reach) / cellW));
    const minR = Math.max(0, Math.floor((e.y - reach) / cellH));
    const maxR = Math.min(rows - 1, Math.ceil((e.y + reach) / cellH));

    const depthTier = Math.min(4, Math.max(1, Math.round(e.depth * 3.8)));

    for (let r = minR; r <= maxR; r++) {
      const py = (r + 0.5) * cellH;
      const dy = py - e.y;
      for (let c = minC; c <= maxC; c++) {
        const px = (c + 0.5) * cellW;
        const dx = px - e.x;

        // Project onto heading frame: along > 0 is forward toward snout, lat is perpendicular
        const along = dx * cosH + dy * sinH;
        const lat = -dx * sinH + dy * cosH;

        // Body parameter s: 0 at snout (front), 1 at tail tip (rear)
        const s = 0.36 - along / len;
        if (s < -0.02 || s > 1.03) continue;

        // Travelling spinal wave grows smoothly from head toward tail
        const bend = Math.sin(e.phase - s * 5.6) * len * (0.015 + s * s * 0.145);
        const relLat = (lat - bend) / len;
        const absLat = Math.abs(relLat);
        const hw = koiHalfWidth(clamp(s, 0, 1));

        // Swept pectoral fins near s = 0.24..0.44
        let onFin = false;
        if (s > 0.23 && s < 0.45) {
          const finT = (s - 0.23) / 0.22;
          const finSpan = hw + Math.sin(finT * Math.PI) * 0.145;
          if (absLat > hw && absLat < finSpan) onFin = true;
        }

        // Caudal fork notch at very tip
        if (s > 0.90 && absLat < (s - 0.90) * 0.55) continue;

        if (absLat <= hw) {
          const cross = absLat / Math.max(0.01, hw);
          const ridge = 1 - cross * cross;
          const shimmer = 0.5 + 0.5 * Math.sin(s * 14 - e.phase * 1.4 + relLat * 12);
          const isEye = s > 0.08 && s < 0.15 && absLat > hw * 0.45 && absLat < hw * 0.92;
          if (isEye) {
            plotEntityCell(c, r, 9, 4, 2, true); // bright eye glint '@'
          } else {
            const dens = clamp(0.32 + ridge * 0.48 + shimmer * 0.22, 0.1, 0.98);
            const gIdx = Math.min(DENSITY_GLYPHS.length - 1, Math.floor(dens * DENSITY_GLYPHS.length));
            const tier = clamp(Math.round(depthTier + (ridge > 0.65 ? 1 : 0)), 1, 4);
            plotEntityCell(c, r, gIdx, tier, shimmer > 0.78 ? 2 : e.accent, cross < 0.84);
          }
        } else if (onFin) {
          const gIdx = 2 + ((c + r) & 1); // soft ';' / '-' translucent fin
          plotEntityCell(c, r, gIdx, Math.max(1, depthTier - 1), 1, false);
        } else if (absLat <= hw + 0.032) {
          plotEntityCell(c, r, 1, Math.max(1, depthTier - 1), e.accent, false);
        }
      }
    }
  }

  function rasterizeButterfly(e) {
    const span = e.span;
    const cosH = Math.cos(e.heading);
    const sinH = Math.sin(e.heading);
    const flapOpen = 0.26 + 0.74 * Math.abs(Math.sin(e.phase));
    const reach = span * 0.72;
    const minC = Math.max(0, Math.floor((e.x - reach) / cellW));
    const maxC = Math.min(cols - 1, Math.ceil((e.x + reach) / cellW));
    const minR = Math.max(0, Math.floor((e.y - reach) / cellH));
    const maxR = Math.min(rows - 1, Math.ceil((e.y + reach) / cellH));

    const depthTier = Math.min(4, Math.max(1, Math.round(e.depth * 3.8)));

    for (let r = minR; r <= maxR; r++) {
      const py = (r + 0.5) * cellH;
      const dy = py - e.y;
      for (let c = minC; c <= maxC; c++) {
        const px = (c + 0.5) * cellW;
        const dx = px - e.x;

        const u = (dx * cosH + dy * sinH) / span;
        const v = (-dx * sinH + dy * cosH) / span;
        const vAbs = Math.abs(v);

        // Slender thorax body along center axis
        if (vAbs < 0.055 && u > -0.34 && u < 0.30) {
          plotEntityCell(c, r, 7, Math.min(4, depthTier + 1), 2, true);
          continue;
        }

        // Unfold lateral coordinate by wing opening to achieve real 3D foreshortened flapping
        const unfoldedV = vAbs / flapOpen;
        const hit = butterflyWingHit(u, unfoldedV);
        if (!hit.hit) continue;

        const shimmer = 0.5 + 0.5 * Math.sin(unfoldedV * 12 + u * 8 - e.phase * 1.5);
        const isMargin = hit.margin > 0.78;
        const isSpot = isMargin && Math.sin(u * 26 + unfoldedV * 18) > 0.65;
        const dens = isSpot ? 0.92 : isMargin ? 0.72 : 0.38 + shimmer * 0.42;
        const gIdx = Math.min(DENSITY_GLYPHS.length - 1, Math.floor(dens * DENSITY_GLYPHS.length));
        const tier = clamp(Math.round(depthTier + (isSpot ? 1 : 0)), 1, 4);
        plotEntityCell(c, r, gIdx, tier, isSpot ? 2 : e.accent, hit.margin < 0.88);
      }
    }
  }

  function stepEntities(dt) {
    const pad = 160;
    const surgeActive = surge.active;
    if (surgeActive) {
      surge.progress += dt / surge.duration;
      if (surge.progress >= 1) surge.active = false;
    }

    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      e.startle = Math.max(0, e.startle - dt * 1.2);

      // Gentle organic meander around base course
      let desired =
        e.baseHeading +
        Math.sin(simTime * e.meanderFreq + e.meanderSeed) * (e.kind === 'koi' ? 0.34 : 0.52);

      // Pointer attraction / fast-swipe startle
      if (pointer.active) {
        const dx = pointer.x - e.x;
        const dy = pointer.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 240 && dist > 8) {
          const toPtr = Math.atan2(dy, dx);
          if (pointer.speed > 750) {
            desired = toPtr + Math.PI;
            e.startle = Math.max(e.startle, 0.75);
          } else {
            const pull = (1 - dist / 240) * 0.65;
            desired = e.heading + wrapAngle(toPtr - e.heading) * pull;
          }
        }
      }

      // Click/tap ripples draw nearby creatures gracefully
      for (let k = 0; k < ripples.length; k++) {
        const rp = ripples[k];
        const dx = rp.x - e.x;
        const dy = rp.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 280 && d > 18) {
          const toRp = Math.atan2(dy, dx);
          desired = e.heading + wrapAngle(toRp - e.heading) * 0.55;
        }
      }

      // Generation convergence surge toward opening side panel
      if (surgeActive) {
        const tx = surge.targetX * width;
        const ty = surge.targetY * height;
        const toPanel = Math.atan2(ty - e.y, tx - e.x);
        desired = e.heading + wrapAngle(toPanel - e.heading) * 0.7;
        e.startle = Math.max(e.startle, Math.sin(surge.progress * Math.PI) * 0.8);
      }

      const turnRate = (e.kind === 'koi' ? 2.4 : 3.2) * (1 + e.startle);
      e.heading += wrapAngle(desired - e.heading) * Math.min(1, dt * turnRate);

      const curSpeed = e.speed * (1 + e.startle * 1.15);
      e.x += Math.cos(e.heading) * curSpeed * dt;
      e.y += Math.sin(e.heading) * curSpeed * dt;

      if (e.kind === 'koi') {
        e.phase += dt * (4.6 + e.startle * 5.2);
        // Shed soft wake trail behind tail
        const tailX = e.x - Math.cos(e.heading) * e.span * 0.52;
        const tailY = e.y - Math.sin(e.heading) * e.span * 0.52;
        addTrail(tailX, tailY, 0.24 * e.depth);
      } else {
        e.phase += dt * (e.flapSpeed + e.startle * 5.5);
        addTrail(e.x, e.y, 0.16 * e.depth);
      }

      // Seamless edge wrapping
      if (e.x < -pad) e.x = width + pad;
      if (e.x > width + pad) e.x = -pad;
      if (e.y < -pad) e.y = height + pad;
      if (e.y > height + pad) e.y = -pad;
    }

    // Age click/tap ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].age += dt;
      if (ripples[i].age > 1.6) ripples.splice(i, 1);
    }
  }

  function disturbPointerSegment(x0, y0, x1, y1, speedNorm) {
    if (reducedMotion || cols === 0 || rows === 0) return;
    const radius = 56 + speedNorm * 115;
    const radiusSq = radius * radius;
    const boost = 0.38 + speedNorm * 0.62;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.min(8, Math.ceil(dist / (cellW * 0.9))));

    for (let s = 0; s <= steps; s++) {
      const f = steps === 0 ? 1 : s / steps;
      const px = x0 + dx * f;
      const py = y0 + dy * f;
      const minC = Math.max(0, Math.floor((px - radius) / cellW));
      const maxC = Math.min(cols - 1, Math.ceil((px + radius) / cellW));
      const minR = Math.max(0, Math.floor((py - radius) / cellH));
      const maxR = Math.min(rows - 1, Math.ceil((py + radius) / cellH));

      for (let r = minR; r <= maxR; r++) {
        const cy = (r + 0.5) * cellH;
        const ry = cy - py;
        const rySq = ry * ry;
        const off = r * cols;
        for (let c = minC; c <= maxC; c++) {
          const cx = (c + 0.5) * cellW;
          const rx = cx - px;
          const dSq = rx * rx + rySq;
          if (dSq >= radiusSq) continue;
          const falloff = 1 - Math.sqrt(dSq) / radius;
          const next = falloff * falloff * boost;
          const idx = off + c;
          if (next > pointerGlow[idx]) pointerGlow[idx] = Math.min(1, next);
        }
      }
    }
  }

  function paintFrame(dt, isStatic) {
    ctx.clearRect(0, 0, width, height);
    drawCellGrid();

    cellFlag.fill(0);

    // Rasterize all living entities in painter's depth order
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (e.kind === 'koi') rasterizeKoi(e);
      else rasterizeButterfly(e);
    }

    // Paint expanding click ripples into soft layer
    for (let k = 0; k < ripples.length; k++) {
      const rp = ripples[k];
      const rad = 24 + rp.age * 165;
      const fade = Math.max(0, 1 - rp.age / 1.6);
      const count = 28;
      for (let a = 0; a < count; a++) {
        const ang = (a / count) * TAU + rp.age * 0.5;
        const c = Math.floor((rp.x + Math.cos(ang) * rad) / cellW);
        const r = Math.floor((rp.y + Math.sin(ang) * rad) / cellH);
        const tier = fade > 0.55 ? 3 : 1;
        plotEntityCell(c, r, fade > 0.5 ? 2 : 0, tier, 1, false);
      }
    }

    const trailDecay = isStatic ? 1 : Math.exp(-dt * 1.45);
    const ptrDecay = isStatic ? 1 : Math.exp(-dt * 2.5);
    const padX = 1;
    const padY = 1;
    const boxW = Math.max(4, cellW - padX * 2);
    const boxH = Math.max(4, cellH - padY * 2);

    // Batch tile fills and glyphs by intensity tier for ultra-low draw overhead
    const tileBuckets = [[], [], [], [], []];
    const glyphBuckets = [[], [], [], [], [], []]; // 0 trail, 1..4 depth tiers, 5 bright white/peak

    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * cellH;
      const top = r * cellH + padY;
      const off = r * cols;

      for (let c = 0; c < cols; c++) {
        const idx = off + c;
        const x = (c + 0.5) * cellW;
        const left = c * cellW + padX;

        let tr = trail[idx] * trailDecay;
        if (tr < 0.015) tr = 0;
        trail[idx] = tr;

        let pg = pointerGlow[idx] * ptrDecay;
        if (pg < 0.015) pg = 0;
        pointerGlow[idx] = pg;

        const flag = cellFlag[idx];
        if (flag > 0) {
          const tier = cellTier[idx];
          const acc = cellAccent[idx];
          if (flag === 1) {
            tileBuckets[tier].push(left, top);
          }
          const ch = DENSITY_GLYPHS[cellGlyph[idx] % DENSITY_GLYPHS.length];
          const gb = acc === 2 ? 5 : clamp(tier, 1, 4);
          glyphBuckets[gb].push(ch, x, y);
        } else if (pg > 0.08) {
          if (pg > 0.34) tileBuckets[2].push(left, top);
          const ch = INTERACT_GLYPHS[(idx + Math.floor(simTime * 8)) % INTERACT_GLYPHS.length];
          glyphBuckets[pg > 0.62 ? 5 : pg > 0.28 ? 3 : 1].push(ch, x, y);
        } else if (tr > 0.06) {
          const wIdx = Math.min(WAKE_GLYPHS.length - 1, Math.floor(tr * WAKE_GLYPHS.length));
          glyphBuckets[0].push(WAKE_GLYPHS[wIdx], x, y);
        }
      }
    }

    // Soft depth-graded cell blocks behind solid creature silhouettes
    const tileStyles = [
      'rgba(46, 130, 224, 0.07)',
      'rgba(52, 148, 238, 0.14)',
      'rgba(56, 172, 248, 0.22)',
      'rgba(74, 194, 255, 0.30)',
      'rgba(116, 218, 255, 0.38)',
    ];
    for (let t = 0; t < tileBuckets.length; t++) {
      const arr = tileBuckets[t];
      if (arr.length === 0) continue;
      ctx.fillStyle = tileStyles[t];
      for (let i = 0; i < arr.length; i += 2) {
        ctx.fillRect(arr[i], arr[i + 1], boxW, boxH);
      }
    }

    // Crisp depth-graded glyphs
    const glyphStyles = [
      'rgba(145, 195, 248, 0.26)',
      'rgba(112, 182, 248, 0.44)',
      'rgba(118, 202, 255, 0.66)',
      'rgba(154, 224, 255, 0.84)',
      'rgba(198, 240, 255, 0.94)',
      'rgba(242, 250, 255, 0.98)',
    ];
    for (let g = 0; g < glyphBuckets.length; g++) {
      const arr = glyphBuckets[g];
      if (arr.length === 0) continue;
      ctx.fillStyle = glyphStyles[g];
      for (let i = 0; i < arr.length; i += 3) {
        ctx.fillText(arr[i], arr[i + 1], arr[i + 2]);
      }
    }
  }

  function drawStaticReduced() {
    paintFrame(0, true);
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

    simTime += dt;
    stepEntities(dt);
    paintFrame(dt, false);

    // Adaptive downgrade on weak devices if render budget is exceeded
    const renderMs = performance.now() - startMs;
    frameTimeEma = frameTimeEma * 0.9 + renderMs * 0.1;
    if (frameTimeEma > 15 && qualityTier < 2) {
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

    disturbPointerSegment(pointer.prevX, pointer.prevY, pointer.x, pointer.y, speedNorm);
  }

  function onPointerMove(e) {
    handlePointer(e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    handlePointer(e.clientX, e.clientY);
    if (!reducedMotion && !e.target?.closest?.('.glass-bar, .side-panel')) {
      ripples.push({ x: e.clientX, y: e.clientY, age: 0 });
      if (ripples.length > 4) ripples.shift();
    }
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
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reduceMotionQuery.addEventListener('change', onReducedMotionChange);

    if (reducedMotion) {
      drawStaticReduced();
    } else {
      paintFrame(0, false);
      lastTs = 0;
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function stop() {
    running = false;
    stopLoop();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    reduceMotionQuery.removeEventListener('change', onReducedMotionChange);
  }

  function triggerPulse() {
    if (reducedMotion) return;
    const isMobile = window.innerWidth <= 860;
    surge.active = true;
    surge.progress = 0;
    surge.targetX = isMobile ? 0.5 : 0.86;
    surge.targetY = isMobile ? 0.82 : 0.5;
    ripples.push({
      x: (panelOpen && !isMobile ? 0.34 : 0.5) * width,
      y: 0.48 * height,
      age: 0,
    });
  }

  function setPanelOpen(open) {
    panelOpen = Boolean(open);
  }

  function getStats() {
    return {
      cols,
      rows,
      cellCount: cols * rows,
      entityCount: entities.length,
      dpr,
      targetFps,
      qualityTier,
      reducedMotion,
      running: running && !document.hidden && !reducedMotion,
    };
  }

  return { start, stop, triggerPulse, setPanelOpen, getStats };
}
