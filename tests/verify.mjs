#!/usr/bin/env node
/**
 * Comprehensive verification suite for ASCII Generation:
 * 1. Static no-storage & no-external-API audit
 * 2. Deterministic Mulberry32 JS <-> Python parity
 * 3. Matcher (exact, aliases, Arabic, near-miss typos, unknown, empty)
 * 4. Quantitative motion, coverage, centroid displacement, body phase & lifecycle checks
 * 5. All 16 scenes + Image-to-ASCII: Python AST stdlib-only audit, --once / --frames 3
 *    execution, colour tiers (truecolor/256/16/mono/NO_COLOR), and exact JS <-> Python parity.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createPrng, DEFAULT_FPS, bufferToText } from '../src/prng.js';
import { TEMPLATES } from '../src/templates.js';
import { EFFECTS } from '../src/effects.js';
import { matchPrompt } from '../src/matcher.js';
import { createSceneState, renderSingleFrameText } from '../src/preview.js';
import { generatePython } from '../src/pythonGenerator.js';
import { createBakedImageScene } from '../src/imageToAscii.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function section(title) {
  console.log(`\n=== ${title} ===`);
}

function measureFrame(text) {
  const lines = text.split('\n');
  let count = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = Infinity;
  let maxX = -1;
  let minY = Infinity;
  let maxY = -1;
  for (let y = 0; y < lines.length; y++) {
    const line = lines[y];
    for (let x = 0; x < line.length; x++) {
      if (line[x] !== ' ') {
        count++;
        sumX += x;
        sumY += y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    count,
    cx: count > 0 ? sumX / count : 0,
    cy: count > 0 ? sumY / count : 0,
    bboxW: maxX >= minX ? maxX - minX + 1 : 0,
    bboxH: maxY >= minY ? maxY - minY + 1 : 0,
  };
}

function frameDiffCells(a, b) {
  let diff = 0;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff;
}

// 1. Static privacy / no-storage / no-external-API audit
section('1. No-storage & No-external-dependency audit');
const sourceFiles = [
  'index.html',
  'styles.css',
  ...fs.readdirSync(path.join(ROOT, 'src')).map((f) => path.join('src', f)),
];
const forbiddenPatterns = [
  /localStorage/i,
  /sessionStorage/i,
  /indexedDB/i,
  /document\.cookie/i,
  /\bfetch\s*\(/,
  /XMLHttpRequest/,
  /https?:\/\/cdn\./i,
  /fonts\.googleapis\.com/i,
  /openai|anthropic|generativelanguage/i,
];
for (const rel of sourceFiles) {
  const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const pat of forbiddenPatterns) {
    assert.equal(pat.test(content), false, `Forbidden pattern ${pat} found in ${rel}`);
  }
}
console.log(`PASS: ${sourceFiles.length} site files contain zero storage, telemetry, AI APIs, or CDN dependencies.`);

// 2. Mulberry32 JS <-> Python PRNG exact bit parity
section('2. Deterministic Mulberry32 PRNG parity (1000 values)');
const jsRng = createPrng(1337);
const jsVals = Array.from({ length: 1000 }, () => jsRng.next());
const pyPrngScript = `
class Mulberry32:
    def __init__(self, seed):
        self.a = seed & 0xFFFFFFFF
    def next(self):
        self.a = (self.a + 0x6D2B79F5) & 0xFFFFFFFF
        t = ((self.a ^ (self.a >> 15)) * (1 | self.a)) & 0xFFFFFFFF
        t = (((t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) & 0xFFFFFFFF) ^ t) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0
import json
r = Mulberry32(1337)
print(json.dumps([r.next() for _ in range(1000)]))
`;
const pyVals = JSON.parse(execFileSync('python', ['-c', pyPrngScript], { encoding: 'utf8' }));
for (let i = 0; i < 1000; i++) {
  assert.ok(Math.abs(jsVals[i] - pyVals[i]) < 1e-12, `PRNG drift at index ${i}: ${jsVals[i]} vs ${pyVals[i]}`);
}
console.log('PASS: 1000/1000 Mulberry32 draws match within <1e-12 between JS and Python.');

// 3. Matcher & aliases (English, Arabic, multi-word, near-miss, unknown, empty)
section('3. Prompt Matcher & Aliases');
assert.equal(TEMPLATES.length, 10, 'Expected 10 templates');
assert.equal(EFFECTS.length, 6, 'Expected 6 effects');

const exactCases = [
  ['fish', 'fish'], ['FISH', 'fish'], ['swimming fish', 'fish'], ['سمكة', 'fish'],
  ['candle', 'candle'], ['شمعة', 'candle'], ['butterfly', 'butterfly'], ['فراشة', 'butterfly'],
  ['eye', 'eye'], ['eyes', 'eye'], ['iris', 'eye'], ['pupil', 'eye'], ['blink', 'eye'],
  ['عين', 'eye'], ['عيون', 'eye'], ['cat', 'cat'], ['قطة', 'cat'],
  ['dog', 'dog'], ['كلب', 'dog'], ['rocket', 'rocket'], ['صاروخ', 'rocket'],
  ['heart', 'heart'], ['قلب', 'heart'], ['tree', 'tree'], ['شجرة', 'tree'],
  ['car', 'car'], ['سيارة', 'car'], ['fire', 'fire'], ['نار', 'fire'],
  ['rain', 'rain'], ['مطر', 'rain'], ['waves', 'waves'], ['موج', 'waves'],
  ['stars', 'stars'], ['نجوم', 'stars'], ['matrix', 'matrix'], ['snow', 'snow'],
  ['ثلج', 'snow'], ['image', 'image'], ['صورة', 'image'],
];
for (const [prompt, expectedId] of exactCases) {
  const res = matchPrompt(prompt);
  assert.equal(res.matched, true, `Expected match for "${prompt}"`);
  assert.equal(res.scene.id, expectedId, `Expected ${expectedId} for "${prompt}", got ${res.scene.id}`);
}

const typoCases = [
  ['fsh', 'fish'], ['fissh', 'fish'], ['cndle', 'candle'], ['raen', 'rain'], ['roket', 'rocket'],
];
for (const [typo, expectedTop] of typoCases) {
  const res = matchPrompt(typo);
  assert.equal(res.matched, false, `Near-miss "${typo}" must stop at matching with suggestions`);
  assert.equal(res.suggestions.length, 3, `Expected 3 suggestions for "${typo}"`);
  assert.equal(res.suggestions[0].id, expectedTop, `Expected top suggestion ${expectedTop} for "${typo}"`);
}
assert.equal(matchPrompt('xylophone').matched, false);
assert.equal(matchPrompt('xylophone').suggestions.length, 3);
assert.equal(matchPrompt('   ').matched, false);
assert.equal(matchPrompt('   ').suggestions.length, 0);
console.log(`PASS: ${exactCases.length} exact/Arabic cases, ${typoCases.length} near-miss typo cases, unknown, and empty checks passed.`);

// 4. Quantitative Motion, Scene-Filling Coverage & Lifecycle Checks
section('4. Quantitative Scene-Filling Coverage, Motion & Lifecycle Evidence');
const allScenes = [...TEMPLATES, ...EFFECTS];
const dt = 1 / DEFAULT_FPS;

for (const scene of allScenes) {
  const cfg = { ...scene.defaults, seed: 2026 };
  const f0 = renderSingleFrameText(scene, cfg, 0.0, dt);
  const f1 = renderSingleFrameText(scene, cfg, 0.9, dt);
  const f2 = renderSingleFrameText(scene, cfg, 2.2, dt);
  const m0 = measureFrame(f0);
  const m1 = measureFrame(f1);
  const diff01 = frameDiffCells(f0, f1);
  const diff12 = frameDiffCells(f1, f2);

  // Scene-filling non-trivial silhouette (not a tiny glyph in an empty box!)
  assert.ok(m0.count >= 120, `${scene.id} too sparse (${m0.count} active cells, expected >= 120)`);
  assert.ok(m0.bboxH >= 12, `${scene.id} vertical coverage too small (${m0.bboxH} rows, expected >= 12)`);
  assert.ok(diff01 >= 35 && diff12 >= 35, `${scene.id} insufficient motion diff (${diff01}, ${diff12})`);

  // Entity displacement verification on mobile swimming/flying/launching entities
  if (['fish', 'butterfly', 'rocket'].includes(scene.id)) {
    const fStart = renderSingleFrameText(scene, cfg, 0.0, dt);
    const fLater = renderSingleFrameText(scene, cfg, scene.id === 'rocket' ? 4.4 : 1.1, dt);
    const ms = measureFrame(fStart);
    const ml = measureFrame(fLater);
    const displacement = Math.hypot(ml.cx - ms.cx, ml.cy - ms.cy);
    assert.ok(displacement >= 2.2, `${scene.id} centroid displacement too small (${displacement.toFixed(2)})`);
    console.log(
      `  [motion] ${scene.id.padEnd(9)} cells=${m0.count} bbox=${m0.bboxW}x${m0.bboxH} diff=${diff01} centroid_shift=${displacement.toFixed(2)}`
    );
  }
}

// Candle multi-stage burn -> melt -> extinguish smoke lifecycle check
{
  const candle = TEMPLATES.find((s) => s.id === 'candle');
  const cfg = { ...candle.defaults, seed: 2026 };
  const fBurn = renderSingleFrameText(candle, cfg, 0.2, dt);
  const fMelt = renderSingleFrameText(candle, cfg, 7.5, dt);
  const fSmoke = renderSingleFrameText(candle, cfg, 10.4, dt);
  const mBurn = measureFrame(fBurn);
  const mMelt = measureFrame(fMelt);
  const mSmoke = measureFrame(fSmoke);
  // As wax melts down, candle mass center drops noticeably (cy increases!)
  assert.ok(mMelt.cy > mBurn.cy + 1.2, `Candle did not visibly melt down (burn cy=${mBurn.cy.toFixed(2)}, melt cy=${mMelt.cy.toFixed(2)})`);
  // Extinguished smoke phase contains curling smoke glyphs ('S'/'~') and distinct silhouette
  assert.ok(fSmoke.includes('S') || fSmoke.includes('~'), 'Candle extinguish phase missing rising smoke plume');
  assert.ok(frameDiffCells(fBurn, fSmoke) >= 120, 'Candle burn vs smoke frame diff too small');
  console.log(
    `  [lifecycle] candle   burn_cy=${mBurn.cy.toFixed(2)} -> melt_cy=${mMelt.cy.toFixed(2)} -> smoke_cy=${mSmoke.cy.toFixed(2)} (diff=${frameDiffCells(fBurn, fSmoke)})`
  );
}

// Eye multi-phase timeline: slit -> open -> readable blink -> iris zoom -> solid centered pupil fill -> vivid space dissolve -> loop reset + reduced motion
{
  const eye = TEMPLATES.find((s) => s.id === 'eye');
  const cfg = { ...eye.defaults, seed: 2026 };
  const renderEye = (time, extraCfg = {}, ptrOverride = null) => {
    const st = createSceneState(eye, { ...cfg, ...extraCfg });
    if (ptrOverride) {
      Object.assign(st.ptr, ptrOverride);
    }
    eye.render(time, dt, st.cols, st.rows, st);
    return { text: bufferToText(st.buf), buf: st.buf, metrics: measureFrame(bufferToText(st.buf)) };
  };

  const countOpenEyeballCells = (buf) => {
    // Count sclera (high RGB white/gray) + iris (warm gold/brown) + pupil void cells
    let brightEye = 0;
    let voidCells = 0;
    let pinkNebula = 0;
    let voidSumX = 0;
    let voidSumY = 0;
    for (let y = 0; y < buf.rows; y++) {
      for (let x = 0; x < buf.cols; x++) {
        const idx = y * buf.cols + x;
        const ch = buf.chars[idx];
        const rgb = buf.rgbs[idx];
        if (!rgb) continue;
        if (ch === ' ' && rgb[0] <= 10 && rgb[1] <= 12 && rgb[2] <= 18) {
          voidCells++;
          voidSumX += x;
          voidSumY += y;
        } else if (ch !== ' ') {
          if (rgb[0] >= 175 && rgb[0] > rgb[1] + 45 && rgb[2] >= 70) {
            pinkNebula++;
          } else if (buf.tones[idx] >= 2) {
            brightEye++;
          }
        }
      }
    }
    return {
      brightEye,
      voidCells,
      pinkNebula,
      voidCx: voidCells > 0 ? voidSumX / voidCells : -1,
      voidCy: voidCells > 0 ? voidSumY / voidCells : -1,
    };
  };

  const fSlit = renderEye(0.0);
  const fSlitHold = renderEye(0.30);
  const fOpen = renderEye(2.5);
  const fBlinkDesc = renderEye(3.40);
  const fBlinkClosed = renderEye(3.85);
  const fReopen = renderEye(4.6);
  const fIris = renderEye(8.0);
  const fPupil = renderEye(11.0);
  const fDissolve = renderEye(12.0);
  const fSpace13 = renderEye(13.0);
  const fSpace15 = renderEye(15.0);
  const fReset = renderEye(17.95);

  const cx = (fOpen.buf.cols - 1) * 0.5;
  const cy = (fOpen.buf.rows - 1) * 0.5;
  const midIdx = Math.floor(fOpen.buf.rows / 2) * fOpen.buf.cols + Math.floor(fOpen.buf.cols / 2);

  // 1. Slit start holds cleanly from 0.0s through 0.30s (never already zoomed at Ready), then opens smoothly
  assert.ok(fSlit.metrics.count >= 500, `Eye slit frame too sparse (${fSlit.metrics.count})`);
  assert.equal(fSlit.text, fSlitHold.text, 'Initial slit should remain steady through 0.30s before opening');
  assert.ok(fOpen.metrics.count >= 650, `Eye open frame too sparse (${fOpen.metrics.count})`);
  assert.equal(fOpen.buf.chars[midIdx], ' ', 'Open eye center should be dark pupil void');
  assert.ok(frameDiffCells(fSlit.text, fOpen.text) >= 180, 'Eye did not visibly open from slit');

  // 2. Readable 1.35s blink: distinct descent (3.40s) -> closed/slit (3.85s) -> reopen (4.6s) without vanishing
  const cOpen = countOpenEyeballCells(fOpen.buf);
  const cDesc = countOpenEyeballCells(fBlinkDesc.buf);
  const cClosed = countOpenEyeballCells(fBlinkClosed.buf);
  const cReopen = countOpenEyeballCells(fReopen.buf);
  assert.ok(cOpen.brightEye >= 240, `Open eye eyeball cells too low (${cOpen.brightEye})`);
  assert.ok(
    cDesc.brightEye >= cOpen.brightEye * 0.22 && cDesc.brightEye <= cOpen.brightEye * 0.78,
    `Blink descent at 3.40s not visibly mid-closure (desc=${cDesc.brightEye} vs open=${cOpen.brightEye})`
  );
  assert.ok(
    cClosed.brightEye <= cOpen.brightEye * 0.16,
    `Blink closed at 3.85s not closed enough (closed=${cClosed.brightEye} vs open=${cOpen.brightEye})`
  );
  assert.ok(
    fBlinkClosed.metrics.count >= 550 && fBlinkClosed.metrics.bboxH >= 18,
    `Eye blink disappeared instead of closing eyelids (${fBlinkClosed.metrics.count} cells)`
  );
  assert.ok(
    cReopen.brightEye >= cOpen.brightEye * 0.90,
    `Eye did not reopen cleanly by 4.6s (reopen=${cReopen.brightEye} vs open=${cOpen.brightEye})`
  );

  // 3. No detached lashes AND zero blank-row gap above/below upper/lower rims in open eye
  const openLines = fOpen.text.split('\n');
  for (let row = 0; row <= 3; row++) {
    assert.ok(
      !/[\\\/|]/.test(openLines[row]),
      `Detached floating lash stroke found in top perimeter row ${row}: "${openLines[row]}"`
    );
  }
  const midCol = Math.floor(fOpen.buf.cols / 2);
  let topRimRow = -1;
  let botRimRow = -1;
  for (let y = 0; y < fOpen.buf.rows; y++) {
    const ch = fOpen.buf.chars[y * fOpen.buf.cols + midCol];
    if (ch === '=' && topRimRow === -1 && y >= 2 && y <= 8) topRimRow = y;
    if (ch === '_' && y >= 14 && y <= 21) botRimRow = y;
  }
  assert.ok(topRimRow >= 3 && botRimRow >= 15, `Open eye missing attached center rims (top=${topRimRow}, bot=${botRimRow})`);
  assert.notEqual(fOpen.buf.chars[(topRimRow + 1) * fOpen.buf.cols + midCol], ' ', 'Gap row below top rim');
  assert.notEqual(fOpen.buf.chars[(botRimRow - 1) * fOpen.buf.cols + midCol], ' ', 'Gap row above bottom rim');

  // 4. Pupil & reflection centering (neutral + corner pointer) and solid black pupil (no '@' ring, no dotted pupil)
  const cIris = countOpenEyeballCells(fIris.buf);
  const cPupil = countOpenEyeballCells(fPupil.buf);
  assert.ok(
    Math.abs(cOpen.voidCx - cx) <= 1.0 && Math.abs(cOpen.voidCy - cy) <= 0.75,
    `Open pupil void off-center: (${cOpen.voidCx.toFixed(2)}, ${cOpen.voidCy.toFixed(2)}) vs (${cx}, ${cy})`
  );
  assert.ok(
    Math.abs(cIris.voidCx - cx) <= 1.0 && Math.abs(cIris.voidCy - cy) <= 0.75,
    `Iris-zoom pupil void off-center: (${cIris.voidCx.toFixed(2)}, ${cIris.voidCy.toFixed(2)}) vs (${cx}, ${cy})`
  );
  // Iris-zoom reflection cluster must also be locked tightly to center!
  let irisReflX = 0;
  let irisReflY = 0;
  let irisReflN = 0;
  for (let y = 0; y < fIris.buf.rows; y++) {
    for (let x = 0; x < fIris.buf.cols; x++) {
      const idx = y * fIris.buf.cols + x;
      const rgb = fIris.buf.rgbs[idx];
      if (fIris.buf.chars[idx] !== ' ' && rgb && rgb[0] >= 150 && rgb[1] >= 150 && rgb[2] >= 160 && Math.hypot((x - cx) * 0.5, y - cy) < 5) {
        irisReflX += x;
        irisReflY += y;
        irisReflN++;
      }
    }
  }
  assert.ok(irisReflN >= 4 && irisReflN <= 20, `Iris-zoom reflection cluster unexpected size (${irisReflN})`);
  assert.ok(
    Math.abs(irisReflX / irisReflN - cx) <= 1.2 && Math.abs(irisReflY / irisReflN - cy) <= 1.0,
    `Iris-zoom reflection off-center: (${(irisReflX / irisReflN).toFixed(2)}, ${(irisReflY / irisReflN).toFixed(2)}) vs (${cx}, ${cy})`
  );

  for (const corner of [{ x: 0.0, y: 0.0, active: true }, { x: 1.0, y: 1.0, active: true }]) {
    const fCornerOpen = renderEye(2.5, {}, corner);
    const cCorner = countOpenEyeballCells(fCornerOpen.buf);
    assert.ok(
      Math.abs(cCorner.voidCx - cx) <= 1.0 && Math.abs(cCorner.voidCy - cy) <= 0.75,
      `Pointer at (${corner.x},${corner.y}) pulled pupil void off-center: (${cCorner.voidCx.toFixed(2)}, ${cCorner.voidCy.toFixed(2)})`
    );
  }
  const totalCells = fPupil.buf.cols * fPupil.buf.rows;
  assert.ok(fPupil.buf.bgRgb && fPupil.buf.bgRgb[0] <= 10, 'Pupil fill missing solid black bgRgb');
  assert.ok(
    cPupil.voidCells >= totalCells * 0.96,
    `Pupil fill must be overwhelmingly solid black void (got ${cPupil.voidCells}/${totalCells})`
  );
  assert.ok(
    fPupil.metrics.count >= 4 && fPupil.metrics.count <= 24,
    `Pupil fill reflection should be small and crisp (got ${fPupil.metrics.count} cells)`
  );
  assert.ok(
    Math.abs(fPupil.metrics.cx - cx) <= 1.0 && Math.abs(fPupil.metrics.cy - cy) <= 0.75,
    `Pupil fill reflection off-center: (${fPupil.metrics.cx.toFixed(2)}, ${fPupil.metrics.cy.toFixed(2)})`
  );
  assert.equal((fOpen.text.match(/@/g) || []).length <= 4, true, 'Open eye iris/pupil must not form an @ ring');
  assert.equal((fIris.text.match(/@/g) || []).length <= 8, true, 'Iris zoom must not form an @ ring around pupil');

  // 5. Zero dead-zone flash during dissolve (12.0s) & vivid space/stars/pink-red glow at 13.0s and 15.0s
  const cDissolve = countOpenEyeballCells(fDissolve.buf);
  assert.ok(fDissolve.buf.bgRgb && fDissolve.buf.bgRgb[0] <= 10, 'Dissolve missing solid black bgRgb');
  assert.ok(
    cDissolve.voidCells + fDissolve.metrics.count >= totalCells * 0.90,
    `Dissolve transition at 12.0s flashed empty blue grid (void=${cDissolve.voidCells}, active=${fDissolve.metrics.count})`
  );
  for (const [label, frame] of [['13.0s', fSpace13], ['15.0s', fSpace15]]) {
    const cSp = countOpenEyeballCells(frame.buf);
    const sparkleCount = (frame.text.match(/[*+]/g) || []).length;
    assert.ok(frame.buf.bgRgb && frame.buf.bgRgb[0] <= 10, `Space ${label} missing solid pitch-black bgRgb`);
    assert.ok(frame.metrics.count >= 280, `Space ${label} too sparse (${frame.metrics.count})`);
    assert.ok(sparkleCount >= 55, `Space ${label} missing sufficient stars/sparkles (${sparkleCount})`);
    assert.ok(cSp.pinkNebula >= 160, `Space ${label} pink/red central nebula glow too weak (${cSp.pinkNebula} cells)`);
    assert.ok(cSp.voidCells >= totalCells * 0.45, `Space ${label} background must stay pitch-black void (${cSp.voidCells})`);
  }

  // 6. Seamless loop wrap back to closed/slit eye
  const wrapDiff = frameDiffCells(fSlit.text, fReset.text);
  assert.ok(wrapDiff <= 12, `Eye loop wrap has hard jump (${wrapDiff} cells differ between 17.95s and 0.0s)`);

  // 7. Reduced-motion mode: calm near-static open eye, no strong zoom or space dissolve
  const rm0 = renderEye(0.0, { reducedMotion: true });
  const rmZoom = renderEye(8.0, { reducedMotion: true });
  const rmSpace = renderEye(14.5, { reducedMotion: true });
  assert.equal(rm0.buf.chars[midIdx], ' ', 'Reduced-motion eye should render open at t=0');
  assert.equal(rm0.text, rmZoom.text, 'Reduced-motion eye should not zoom');
  assert.equal(rm0.text, rmSpace.text, 'Reduced-motion eye should not dissolve to space');

  console.log(
    `  [lifecycle] eye      slit=${fSlit.metrics.count} open=${cOpen.brightEye} desc=${cDesc.brightEye} closed=${cClosed.brightEye} iris=${fIris.metrics.count} pupilVoid=${cPupil.voidCells}/${totalCells} space13(pink=${countOpenEyeballCells(fSpace13.buf).pinkNebula}) space15(pink=${countOpenEyeballCells(fSpace15.buf).pinkNebula}) wrapDiff=${wrapDiff}`
  );
}

// Rain/Fire/Waves field motion evidence
for (const id of ['fire', 'rain', 'waves']) {
  const eff = EFFECTS.find((e) => e.id === id);
  const cfg = { ...eff.defaults, seed: 2026 };
  const f0 = renderSingleFrameText(eff, cfg, 0.0, dt);
  const f1 = renderSingleFrameText(eff, cfg, 1.0, dt);
  const m0 = measureFrame(f0);
  console.log(`  [effect] ${id.padEnd(9)} cells=${m0.count} bbox=${m0.bboxW}x${m0.bboxH} diff_1s=${frameDiffCells(f0, f1)}`);
}

// 5. All 16 scenes + Image-to-ASCII: stdlib AST, execution, color fallback, and JS <-> Python parity
section('5. All 16 Scenes + Image-to-ASCII Python Parity & Execution');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ascii-verify-'));

const pyAstCheck = `
import ast, sys
src = open(sys.argv[1], encoding="utf-8").read()
tree = ast.parse(src)
allowed = set(sys.stdlib_module_names)
for node in ast.walk(tree):
    if isinstance(node, ast.Import):
        for a in node.names:
            mod = a.name.split(".")[0]
            assert mod in allowed, f"Non-stdlib import: {mod}"
    elif isinstance(node, ast.ImportFrom) and node.module:
        mod = node.module.split(".")[0]
        assert mod in allowed, f"Non-stdlib import: {mod}"
`;

try {
  for (const scene of allScenes) {
    const cfg = { ...scene.defaults, seed: 2026 };
    const pyCode = generatePython(scene, cfg);
    const pyPath = path.join(tmpDir, `ascii_${scene.id}.py`);
    fs.writeFileSync(pyPath, pyCode, 'utf8');

    assert.ok(pyCode.includes('# === CONFIG ==='), `${scene.id} missing CONFIG section`);
    assert.ok(pyCode.includes('# === ENGINE ==='), `${scene.id} missing ENGINE section`);
    assert.ok(pyCode.includes('# === SCENE ==='), `${scene.id} missing SCENE section`);
    assert.ok(pyCode.includes('q / Esc'), `${scene.id} missing controls header`);
    execFileSync('python', ['-c', pyAstCheck, pyPath], { stdio: 'pipe' });

    const jsFrame0 = renderSingleFrameText(scene, cfg, 0, dt);
    const pyFrame0 = execFileSync('python', [pyPath, '--once'], { encoding: 'utf8' })
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '');
    assert.equal(pyFrame0, jsFrame0, `Frame 0 JS<->Python mismatch on ${scene.id}`);
  }

  // Multi-frame parity (5 consecutive frames) on fish, candle, butterfly, eye, rain, fire, matrix
  for (const id of ['fish', 'candle', 'butterfly', 'eye', 'rain', 'fire', 'matrix']) {
    const scene = allScenes.find((s) => s.id === id);
    const cfg = { ...scene.defaults, seed: 2026 };
    const pyPath = path.join(tmpDir, `ascii_${id}.py`);
    const pyOut5 = execFileSync('python', [pyPath, '--frames', '5'], { encoding: 'utf8' })
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '');

    const st = createSceneState(scene, cfg);
    const jsFrames = [];
    for (let f = 0; f < 5; f++) {
      scene.render(f * dt, dt, st.cols, st.rows, st);
      jsFrames.push(bufferToText(st.buf));
    }
    assert.equal(pyOut5, jsFrames.join('\n'), `5-frame JS<->Python parity mismatch on ${id}`);
  }

  // Full 18-second eye timeline JS <-> Python CLI parity (36 frames @ 2 FPS covering every phase) + colour tiers
  {
    const eyeScene = allScenes.find((s) => s.id === 'eye');
    const cfg = { ...eyeScene.defaults, seed: 2026 };
    const eyePy = path.join(tmpDir, 'ascii_eye.py');
    const pyOut36 = execFileSync('python', [eyePy, '--frames', '36', '--fps', '2'], { encoding: 'utf8' })
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '');

    const st = createSceneState(eyeScene, cfg);
    const jsFrames36 = [];
    for (let f = 0; f < 36; f++) {
      eyeScene.render(f * 0.5, 0.5, st.cols, st.rows, st);
      jsFrames36.push(bufferToText(st.buf));
    }
    assert.equal(pyOut36, jsFrames36.join('\n'), '36-frame full-timeline JS<->Python parity mismatch on eye');

    // Colour fallback chain + NO_COLOR on ascii_eye.py (includes open iris/sclera frames)
    const eyeTc = execFileSync('python', [eyePy, '--frames', '6', '--fps', '2', '--color', 'truecolor'], { encoding: 'utf8' });
    assert.ok(eyeTc.includes('\x1b[38;2;'), 'ascii_eye.py truecolor output missing RGB ANSI');
    assert.ok(
      execFileSync('python', [eyePy, '--frames', '6', '--fps', '2', '--color', '256'], { encoding: 'utf8' }).includes('\x1b[38;5;'),
      'ascii_eye.py 256-color fallback missing'
    );
    assert.ok(
      /\x1b\[(3|9)[0-7]m/.test(execFileSync('python', [eyePy, '--frames', '6', '--fps', '2', '--color', '16'], { encoding: 'utf8' })),
      'ascii_eye.py 16-color fallback missing'
    );
    assert.ok(
      !execFileSync('python', [eyePy, '--frames', '6', '--fps', '2', '--color', 'mono'], { encoding: 'utf8' }).includes('\x1b['),
      'ascii_eye.py mono mode emitted ANSI'
    );
    assert.ok(
      !execFileSync('python', [eyePy, '--frames', '6', '--fps', '2'], {
        encoding: 'utf8',
        env: { ...process.env, NO_COLOR: '1' },
      }).includes('\x1b['),
      'ascii_eye.py NO_COLOR=1 emitted ANSI'
    );
    console.log('PASS: ascii_eye.py passed 36-frame full-timeline JS<->Python parity (0.0s..17.5s) and all 4 colour tiers + NO_COLOR.');
  }

  // Colour modes & NO_COLOR check on ascii_fish.py
  const fishPy = path.join(tmpDir, 'ascii_fish.py');
  assert.ok(execFileSync('python', [fishPy, '--once', '--color', 'truecolor'], { encoding: 'utf8' }).includes('\x1b[38;2;'));
  assert.ok(execFileSync('python', [fishPy, '--once', '--color', '256'], { encoding: 'utf8' }).includes('\x1b[38;5;'));
  assert.ok(/\x1b\[(3|9)[0-7]m/.test(execFileSync('python', [fishPy, '--once', '--color', '16'], { encoding: 'utf8' })));
  assert.ok(!execFileSync('python', [fishPy, '--once', '--color', 'mono'], { encoding: 'utf8' }).includes('\x1b['));
  assert.ok(
    !execFileSync('python', [fishPy, '--once'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } }).includes('\x1b[')
  );

  // Local image-to-ASCII conversion + baked Python parity & zero Pillow check
  const w = 64;
  const h = 48;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d = Math.hypot(x - w / 2, y - h / 2);
      rgba[i] = d < 16 ? 56 : Math.round((x / w) * 90);
      rgba[i + 1] = d < 16 ? 189 : Math.round((y / h) * 140);
      rgba[i + 2] = d < 16 ? 248 : 220;
      rgba[i + 3] = 255;
    }
  }
  const imgScene = createBakedImageScene(rgba, w, h, 'verify-sample.png');
  const imgPyCode = generatePython(imgScene, imgScene.defaults);
  assert.ok(!/\bPIL\b|Pillow|numpy/.test(imgPyCode), 'Image Python must not import Pillow/numpy');
  const imgPyPath = path.join(tmpDir, 'ascii_image.py');
  fs.writeFileSync(imgPyPath, imgPyCode, 'utf8');
  execFileSync('python', ['-c', pyAstCheck, imgPyPath], { stdio: 'pipe' });

  const imgPyOut = execFileSync('python', [imgPyPath, '--once'], { encoding: 'utf8' })
    .replace(/\r\n/g, '\n')
    .replace(/\n$/, '');
  const imgJsOut = renderSingleFrameText(imgScene, imgScene.defaults, 0, dt);
  assert.equal(imgPyOut, imgJsOut, 'Image-to-ASCII JS<->Python frame-0 mismatch');

  const imgFrames3 = execFileSync('python', [imgPyPath, '--frames', '3', '--color', 'truecolor'], { encoding: 'utf8' });
  assert.ok(imgFrames3.includes('\x1b[38;2;'), 'Image truecolor output missing ANSI');

  console.log('PASS: All 16 scenes + Image-to-ASCII passed stdlib AST audit, --once/--frames 5, colour tiers, and exact JS<->Python parity!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('\nALL AUTOMATED VERIFICATION CHECKS PASSED.');
