import { ASPECT, clamp, clearBuffer, putCell, rampChar } from './prng.js';
import { SIZE_PRESETS, CHARSETS, COLOR_THEMES } from './panel.js';

/**
 * Pure pixel-buffer image-to-ASCII converter (works in both browser Canvas and Node tests).
 * Performs aspect-ratio-corrected sampling, Floyd-Steinberg luminance dithering,
 * compact <=32-color palette quantization, and RLE row baking for stdlib Python export.
 */
export function convertRgbaToAscii(rgba, srcW, srcH, options = {}) {
  const sizeKey = options.size || 'medium';
  const preset = SIZE_PRESETS[sizeKey] || SIZE_PRESETS.medium;
  const maxCols = options.cols || preset.cols;
  const maxRows = options.rows || preset.rows;
  const charsetStr = (CHARSETS[options.charset]?.chars || options.charset || CHARSETS.classic.chars);
  const dither = options.dither !== false;

  // Compute aspect-corrected output dimensions (cells are ~0.5 width:height)
  const aspectHeightAtMaxCols = Math.round((srcH / Math.max(1, srcW)) * maxCols * ASPECT);
  let outCols;
  let outRows;
  if (aspectHeightAtMaxCols <= maxRows) {
    outCols = Math.max(8, maxCols);
    outRows = Math.max(6, aspectHeightAtMaxCols);
  } else {
    outRows = Math.max(6, maxRows);
    outCols = Math.max(8, Math.min(maxCols, Math.round((srcW / Math.max(1, srcH)) * (outRows / ASPECT))));
  }

  // Area-average box downsample into (outCols x outRows)
  const cellR = new Float32Array(outCols * outRows);
  const cellG = new Float32Array(outCols * outRows);
  const cellB = new Float32Array(outCols * outRows);
  const lum = new Float32Array(outCols * outRows);

  for (let y = 0; y < outRows; y++) {
    const sy0 = Math.floor((y * srcH) / outRows);
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * srcH) / outRows));
    for (let x = 0; x < outCols; x++) {
      const sx0 = Math.floor((x * srcW) / outCols);
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * srcW) / outCols));

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        const rowOff = sy * srcW * 4;
        for (let sx = sx0; sx < sx1; sx++) {
          const i = rowOff + sx * 4;
          const alpha = rgba[i + 3] / 255;
          rSum += rgba[i] * alpha;
          gSum += rgba[i + 1] * alpha;
          bSum += rgba[i + 2] * alpha;
          count++;
        }
      }
      const idx = y * outCols + x;
      const r = count > 0 ? rSum / count : 0;
      const g = count > 0 ? gSum / count : 0;
      const b = count > 0 ? bSum / count : 0;
      cellR[idx] = r;
      cellG[idx] = g;
      cellB[idx] = b;
      lum[idx] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
  }

  // Subtle auto-contrast stretch while preventing blowouts on solid images
  let minL = 1;
  let maxL = 0;
  for (let i = 0; i < lum.length; i++) {
    if (lum[i] < minL) minL = lum[i];
    if (lum[i] > maxL) maxL = lum[i];
  }
  const spanL = maxL - minL;
  if (spanL > 0.06) {
    for (let i = 0; i < lum.length; i++) {
      lum[i] = clamp((lum[i] - minL) / spanL, 0, 1);
    }
  }

  // Floyd-Steinberg error-diffusion dithering across luminance levels
  const levels = Math.max(2, charsetStr.length);
  const chars = new Array(outCols * outRows);
  const work = new Float32Array(lum);

  for (let y = 0; y < outRows; y++) {
    for (let x = 0; x < outCols; x++) {
      const idx = y * outCols + x;
      const oldVal = clamp(work[idx], 0, 1);
      const qIdx = clamp(Math.floor(oldVal * (levels - 1) + 0.5), 0, levels - 1);
      const newVal = qIdx / (levels - 1);
      chars[idx] = charsetStr[qIdx];

      if (dither) {
        const err = (oldVal - newVal) * 0.65; // damped diffusion avoids speckle noise
        if (x + 1 < outCols) work[idx + 1] += err * (7 / 16);
        if (y + 1 < outRows) {
          if (x > 0) work[idx + outCols - 1] += err * (3 / 16);
          work[idx + outCols] += err * (5 / 16);
          if (x + 1 < outCols) work[idx + outCols + 1] += err * (1 / 16);
        }
      }
    }
  }

  // Build compact <=32-color palette via 4-level RGB bucket clustering
  const buckets = new Map();
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === ' ') continue;
    const br = Math.min(3, Math.floor(cellR[i] / 64));
    const bg = Math.min(3, Math.floor(cellG[i] / 64));
    const bb = Math.min(3, Math.floor(cellB[i] / 64));
    const key = (br << 4) | (bg << 2) | bb;
    let b = buckets.get(key);
    if (!b) {
      b = { r: 0, g: 0, b: 0, n: 0 };
      buckets.set(key, b);
    }
    b.r += cellR[i];
    b.g += cellG[i];
    b.b += cellB[i];
    b.n++;
  }

  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => b.n - a.n).slice(0, 32);
  const palette =
    sortedBuckets.length > 0
      ? sortedBuckets.map((b) => [Math.round(b.r / b.n), Math.round(b.g / b.n), Math.round(b.b / b.n)])
      : [[56, 189, 248]];

  function nearestPaletteIndex(r, g, b) {
    let best = 0;
    let bestD = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const pr = palette[p];
      const d = (r - pr[0]) ** 2 + (g - pr[1]) ** 2 + (b - pr[2]) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  // Build dense grid + RLE rows: [count, ch, paletteIndex]
  const rleRows = [];
  const grid = [];
  for (let y = 0; y < outRows; y++) {
    const runs = [];
    const rowCells = [];
    for (let x = 0; x < outCols; x++) {
      const idx = y * outCols + x;
      const ch = chars[idx];
      const pidx = ch === ' ' ? 0 : nearestPaletteIndex(cellR[idx], cellG[idx], cellB[idx]);
      rowCells.push([ch, pidx]);
      const prev = runs[runs.length - 1];
      if (prev && prev[1] === ch && prev[2] === pidx) {
        prev[0]++;
      } else {
        runs.push([1, ch, pidx]);
      }
    }
    rleRows.push(runs);
    grid.push(rowCells);
  }

  return {
    cols: outCols,
    rows: outRows,
    palette,
    rleRows,
    grid,
  };
}

export function createBakedImageScene(sourceRgba, srcW, srcH, fileName = 'local image', initialConfig = {}) {
  const defaults = {
    speed: 1.0,
    size: initialConfig.size || 'medium',
    color: initialConfig.color || 'neon',
    charset: initialConfig.charset || 'classic',
    direction: 'right',
    seed: 1337,
  };

  let imageData = convertRgbaToAscii(sourceRgba, srcW, srcH, {
    size: defaults.size,
    charset: defaults.charset,
  });

  const scene = {
    id: 'image',
    name: 'Image to ASCII',
    category: 'image',
    type: 'image',
    supportsDirection: false,
    interactionHint: `Local conversion (${fileName}) · move pointer to spotlight scan`,
    defaults,
    imageData,
    rebake(nextConfig) {
      imageData = convertRgbaToAscii(sourceRgba, srcW, srcH, {
        size: nextConfig.size || 'medium',
        charset: nextConfig.charset || 'classic',
      });
      scene.imageData = imageData;
      return imageData;
    },
    render(t, dt, cols, rows, state) {
      const buf = state.buf;
      clearBuffer(buf);

      const data = scene.imageData;
      if (!data || !data.grid || data.grid.length === 0) return;

      const grid = data.grid;
      const srcRows = grid.length;
      const srcCols = grid[0].length;
      const offX = Math.floor((cols - srcCols) / 2);
      const offY = Math.floor((rows - srcRows) / 2);

      const effT = t * state.speed;
      const revealRows =
        effT >= 1.2 || t === 0
          ? srcRows
          : Math.max(1, Math.floor((effT / 1.2) * srcRows));
      const scanY = Math.floor(((effT * 12) % Math.max(1, srcRows) + srcRows) % srcRows);

      const ptr = state.ptr;
      const theme = COLOR_THEMES[state.color] || COLOR_THEMES.neon;
      const tintMono = theme.mode === 'mono';

      for (let ry = 0; ry < Math.min(srcRows, revealRows); ry++) {
        const row = grid[ry];
        const py = offY + ry;
        if (py < 0 || py >= rows) continue;
        const isScan = t > 0 && ry === scanY;

        for (let rx = 0; rx < srcCols; rx++) {
          const px = offX + rx;
          if (px < 0 || px >= cols) continue;
          const [ch, pidx] = row[rx];
          if (ch === ' ') continue;

          let rgb = data.palette[pidx] || [220, 232, 245];
          let boost = isScan ? 48 : 0;

          if (ptr && ptr.active) {
            const d = Math.hypot((px - ptr.x * cols) * 0.6, py - ptr.y * rows);
            if (d < 7) boost += Math.round((1 - d / 7) * 60);
          }

          const outRgb = tintMono
            ? null
            : [
                Math.min(255, rgb[0] + boost),
                Math.min(255, rgb[1] + Math.round(boost * 1.1)),
                Math.min(255, rgb[2] + Math.round(boost * 1.2)),
              ];

          const tone = boost > 25 ? 3 : 2;
          putCell(buf, px, py, ch, tone, outRgb);
        }
      }
    },
  };

  return scene;
}

export function decodeImageFileLocal(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, GIF, or SVG).'));
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        // Bound intermediate decode canvas so giant 8K photos stay instant and low-RAM
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || 64) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || 64) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        resolve({ rgba: imgData.data, width: w, height: h, name: file.name || 'image' });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode this image locally.'));
    };
    img.src = url;
  });
}

export function mountImagePicker(container, { onImageProcessed }) {
  container.innerHTML = `
    <div id="image-dropzone" class="image-dropzone" tabindex="0" role="button" aria-label="Choose or drop a local image file to convert to ASCII">
      <input id="panel-image-file" type="file" accept="image/*" hidden />
      <p class="dropzone-title">Drop an image or click to browse</p>
      <p class="dropzone-sub">Decoded, dithered & baked locally in your browser — never uploaded or stored. Refresh clears everything.</p>
      <p id="dropzone-error" class="dropzone-error" hidden></p>
    </div>
  `;

  const dropzone = container.querySelector('#image-dropzone');
  const fileInput = container.querySelector('#panel-image-file');
  const errEl = container.querySelector('#dropzone-error');

  async function processFile(file) {
    errEl.hidden = true;
    try {
      const decoded = await decodeImageFileLocal(file);
      const bakedScene = createBakedImageScene(decoded.rgba, decoded.width, decoded.height, decoded.name);
      onImageProcessed(bakedScene);
    } catch (err) {
      errEl.textContent = err?.message || 'Unable to process image locally.';
      errEl.hidden = false;
    }
  }

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    if (f) processFile(f);
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const f = e.dataTransfer?.files && e.dataTransfer.files[0];
    if (f) processFile(f);
  });
}
