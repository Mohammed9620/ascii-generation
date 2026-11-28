#!/usr/bin/env node
/**
 * Comprehensive verification suite for ASCII Generation:
 * 1. Static no-storage & no-external-API audit
 * 2. Deterministic Mulberry32 JS <-> Python parity
 * 3. Matcher (exact, aliases, Arabic, near-miss typos, unknown, empty)
 * 4. All 16 scenes (10 templates + 6 effects) + local Image-to-ASCII
 * 5. Generated Python AST stdlib-only audit, --once / --frames 3 execution,
 *    colour fallback modes (truecolor/256/16/mono/NO_COLOR), and exact
 *    character-for-character JS <-> Python parity.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createPrng, DEFAULT_FPS } from '../src/prng.js';
import { TEMPLATES } from '../src/templates.js';
import { EFFECTS } from '../src/effects.js';
import { matchPrompt } from '../src/matcher.js';
import { createSceneState, renderSingleFrameText } from '../src/preview.js';
import { generatePython } from '../src/pythonGenerator.js';
import { createBakedImageScene } from '../src/imageToAscii.js';
import { bufferToText } from '../src/prng.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function section(title) {
  console.log(`\n=== ${title} ===`);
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
  ['fish', 'fish'],
  ['FISH', 'fish'],
  ['swimming fish', 'fish'],
  ['سمكة', 'fish'],
  ['candle', 'candle'],
  ['شمعة', 'candle'],
  ['butterfly', 'butterfly'],
  ['فراشة', 'butterfly'],
  ['eye', 'eye'],
  ['عين', 'eye'],
  ['cat', 'cat'],
  ['قطة', 'cat'],
  ['dog', 'dog'],
  ['كلب', 'dog'],
  ['rocket', 'rocket'],
  ['صاروخ', 'rocket'],
  ['heart', 'heart'],
  ['قلب', 'heart'],
  ['tree', 'tree'],
  ['شجرة', 'tree'],
  ['car', 'car'],
  ['سيارة', 'car'],
  ['fire', 'fire'],
  ['نار', 'fire'],
  ['rain', 'rain'],
  ['مطر', 'rain'],
  ['waves', 'waves'],
  ['موج', 'waves'],
  ['stars', 'stars'],
  ['نجوم', 'stars'],
  ['matrix', 'matrix'],
  ['snow', 'snow'],
  ['ثلج', 'snow'],
  ['image', 'image'],
  ['صورة', 'image'],
];
for (const [prompt, expectedId] of exactCases) {
  const res = matchPrompt(prompt);
  assert.equal(res.matched, true, `Expected match for "${prompt}"`);
  assert.equal(res.scene.id, expectedId, `Expected ${expectedId} for "${prompt}", got ${res.scene.id}`);
}

const typoCases = [
  ['fsh', 'fish'],
  ['fissh', 'fish'],
  ['cndle', 'candle'],
  ['raen', 'rain'],
  ['roket', 'rocket'],
];
for (const [typo, expectedTop] of typoCases) {
  const res = matchPrompt(typo);
  assert.equal(res.matched, false, `Near-miss "${typo}" must stop at matching with suggestions`);
  assert.equal(res.suggestions.length, 3, `Expected 3 suggestions for "${typo}"`);
  assert.equal(res.suggestions[0].id, expectedTop, `Expected top suggestion ${expectedTop} for "${typo}", got ${res.suggestions[0].id}`);
}

const unknownRes = matchPrompt('xylophone');
assert.equal(unknownRes.matched, false);
assert.equal(unknownRes.suggestions.length, 3);

const emptyRes = matchPrompt('   ');
assert.equal(emptyRes.matched, false);
assert.equal(emptyRes.suggestions.length, 0);
console.log(`PASS: ${exactCases.length} exact/Arabic cases, ${typoCases.length} near-miss typo cases, unknown, and empty checks passed.`);

// 4 & 5. All 16 scenes + Image-to-ASCII: stdlib AST, execution, color fallback, and JS <-> Python parity
section('4. All 16 Scenes + Image-to-ASCII Python Parity & Execution');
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
  const allScenes = [...TEMPLATES, ...EFFECTS];

  for (const scene of allScenes) {
    const cfg = { ...scene.defaults, seed: 2026 };
    const pyCode = generatePython(scene, cfg);
    const pyPath = path.join(tmpDir, `ascii_${scene.id}.py`);
    fs.writeFileSync(pyPath, pyCode, 'utf8');

    // Structure & stdlib audit
    assert.ok(pyCode.includes('# === CONFIG ==='), `${scene.id} missing CONFIG section`);
    assert.ok(pyCode.includes('# === ENGINE ==='), `${scene.id} missing ENGINE section`);
    assert.ok(pyCode.includes('# === SCENE ==='), `${scene.id} missing SCENE section`);
    assert.ok(pyCode.includes('q / Esc'), `${scene.id} missing controls header`);
    execFileSync('python', ['-c', pyAstCheck, pyPath], { stdio: 'pipe' });

    // Animation check in JS
    const jsFrame0 = renderSingleFrameText(scene, cfg, 0, 1 / DEFAULT_FPS);
    const jsFrameLater = renderSingleFrameText(scene, cfg, 1.3, 1 / DEFAULT_FPS);
    assert.ok(jsFrame0.replace(/\s/g, '').length >= 12, `${scene.id} frame 0 too empty`);
    assert.notEqual(jsFrame0, jsFrameLater, `${scene.id} frame did not animate`);

    // Exact frame-0 character parity with Python --once
    const pyFrame0 = execFileSync('python', [pyPath, '--once'], { encoding: 'utf8' })
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '');
    assert.equal(pyFrame0, jsFrame0, `Frame 0 JS<->Python mismatch on ${scene.id}`);
  }

  // Multi-frame parity (3 consecutive frames) on fish, candle, rain, matrix
  for (const id of ['fish', 'candle', 'rain', 'matrix']) {
    const scene = allScenes.find((s) => s.id === id);
    const cfg = { ...scene.defaults, seed: 2026 };
    const pyPath = path.join(tmpDir, `ascii_${id}.py`);
    const pyOut3 = execFileSync('python', [pyPath, '--frames', '3'], { encoding: 'utf8' })
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '');

    const st = createSceneState(scene, cfg);
    const jsFrames = [];
    const dt = 1 / DEFAULT_FPS;
    for (let f = 0; f < 3; f++) {
      scene.render(f * dt, dt, st.cols, st.rows, st);
      jsFrames.push(bufferToText(st.buf));
    }
    assert.equal(pyOut3, jsFrames.join('\n'), `3-frame JS<->Python parity mismatch on ${id}`);
  }

  // Colour modes & NO_COLOR check on ascii_fish.py
  const fishPy = path.join(tmpDir, 'ascii_fish.py');
  const tcOut = execFileSync('python', [fishPy, '--once', '--color', 'truecolor'], { encoding: 'utf8' });
  const c256Out = execFileSync('python', [fishPy, '--once', '--color', '256'], { encoding: 'utf8' });
  const c16Out = execFileSync('python', [fishPy, '--once', '--color', '16'], { encoding: 'utf8' });
  const monoOut = execFileSync('python', [fishPy, '--once', '--color', 'mono'], { encoding: 'utf8' });
  const noColorOut = execFileSync('python', [fishPy, '--once'], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  assert.ok(tcOut.includes('\x1b[38;2;'), 'truecolor escape missing');
  assert.ok(c256Out.includes('\x1b[38;5;'), '256-color escape missing');
  assert.ok(/\x1b\[(3|9)[0-7]m/.test(c16Out), '16-color escape missing');
  assert.ok(!monoOut.includes('\x1b['), 'mono unexpectedly emitted ANSI');
  assert.ok(!noColorOut.includes('\x1b['), 'NO_COLOR unexpectedly emitted ANSI');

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
  const imgJsOut = renderSingleFrameText(imgScene, imgScene.defaults, 0, 1 / DEFAULT_FPS);
  assert.equal(imgPyOut, imgJsOut, 'Image-to-ASCII JS<->Python frame-0 mismatch');

  const imgFrames3 = execFileSync('python', [imgPyPath, '--frames', '3', '--color', 'truecolor'], { encoding: 'utf8' });
  assert.ok(imgFrames3.includes('\x1b[38;2;'), 'Image truecolor output missing ANSI');

  console.log('PASS: All 16 scenes + Image-to-ASCII passed stdlib AST audit, --once/--frames 3, colour tiers, and exact JS<->Python parity!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('\nALL AUTOMATED VERIFICATION CHECKS PASSED.');
