export const SIZE_PRESETS = {
  small: { label: 'S', cols: 54, rows: 18 },
  medium: { label: 'M', cols: 72, rows: 24 },
  large: { label: 'L', cols: 96, rows: 30 },
};

export const COLOR_THEMES = {
  neon: { label: 'Neon Blue', mode: 'truecolor', palette: [[18, 78, 120], [14, 165, 233], [56, 189, 248], [165, 243, 252]] },
  amber: { label: 'Amber Flame', mode: 'truecolor', palette: [[146, 64, 14], [249, 115, 22], [250, 204, 21], [254, 240, 138]] },
  matrix: { label: 'Matrix Green', mode: 'truecolor', palette: [[20, 83, 45], [22, 163, 74], [74, 222, 128], [220, 252, 231]] },
  rose: { label: 'Neon Rose', mode: 'truecolor', palette: [[136, 19, 55], [225, 29, 72], [251, 113, 133], [255, 228, 230]] },
  ice: { label: 'Ice White', mode: 'truecolor', palette: [[51, 65, 85], [148, 163, 184], [226, 232, 240], [248, 250, 252]] },
  mono: { label: 'Monochrome', mode: 'mono', palette: [[120, 135, 150], [175, 190, 205], [220, 232, 242], [245, 250, 255]] },
};

export const CHARSETS = {
  classic: { label: 'Classic', chars: ' .:-=+*#%@' },
  detailed: { label: 'Detailed', chars: ' .,:;irsXA253hMHGS#9B&@' },
  blocks: { label: 'Blocks', chars: ' ░▒▓█' },
  minimal: { label: 'Minimal', chars: ' .oO@' },
  binary: { label: 'Binary', chars: ' 01' },
};

const STEP_DEFS = [
  { id: 'read', label: 'Reading prompt' },
  { id: 'match', label: 'Matching template' },
  { id: 'design', label: 'Designing frames' },
  { id: 'animate', label: 'Animating' },
  { id: 'python', label: 'Generating Python' },
  { id: 'ready', label: 'Ready' },
];

const SPINNER_FRAMES = ['|', '/', '-', '\\'];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function createSidePanel(panelEl, deps) {
  let isOpen = false;
  let runSeq = 0;
  let spinnerTimer = 0;
  let spinnerIdx = 0;
  let activePreviewHandle = null;
  let activeScene = null;
  let activeConfig = null;
  let activePythonCode = '';
  let activeFilename = 'ascii_animation.py';
  let activeStepStates = [];

  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  panelEl.innerHTML = `
    <header class="panel-header">
      <div class="panel-title-wrap">
        <h2 id="panel-title" class="panel-title">ASCII Generation</h2>
        <span id="panel-badge" class="panel-badge" hidden></span>
      </div>
      <button id="panel-close" class="panel-close" type="button" aria-label="Close panel" title="Close (Esc)">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    </header>

    <div id="panel-body" class="panel-body">
      <section id="steps-section" class="steps-section" aria-label="Generation progress">
        <div class="steps-head">
          <span class="steps-label">PIPELINE</span>
          <span id="steps-ascii-progress" class="steps-progress" aria-hidden="true">[......]</span>
        </div>
        <ol id="steps-list" class="steps-list" aria-live="polite"></ol>
      </section>

      <section id="unknown-section" class="unknown-section" hidden aria-live="polite">
        <div class="unknown-card">
          <p class="unknown-kicker">Not available yet</p>
          <p id="unknown-detail" class="unknown-detail"></p>
          <p class="unknown-sub">Closest supported matches:</p>
          <div id="unknown-suggestions" class="suggestion-row"></div>
        </div>
      </section>

      <section id="image-upload-section" class="image-upload-section" hidden></section>

      <section id="preview-section" class="preview-section" hidden aria-label="Animated ASCII preview">
        <div class="preview-frame-wrap">
          <div id="preview-mount" class="preview-mount"></div>
          <div class="preview-toolbar">
            <span id="preview-hint" class="preview-hint">Move pointer or click to interact</span>
            <div class="preview-mini-actions">
              <span id="preview-meta" class="preview-meta"></span>
              <button id="preview-pause-btn" class="mini-btn" type="button" aria-label="Pause or resume animation">Pause</button>
              <button id="preview-restart-btn" class="mini-btn" type="button" aria-label="Restart animation">Restart</button>
            </div>
          </div>
        </div>
      </section>

      <section id="controls-section" class="controls-section" hidden aria-label="Animation controls">
        <div class="control-group control-speed">
          <div class="control-label-row">
            <label for="ctrl-speed" class="control-label">Speed</label>
            <span id="ctrl-speed-val" class="control-value">1.0x</span>
          </div>
          <input id="ctrl-speed" class="control-range" type="range" min="0.25" max="2.5" step="0.25" value="1" />
        </div>

        <div class="control-group">
          <span class="control-label">Size</span>
          <div id="ctrl-size" class="segmented" role="group" aria-label="Grid size">
            <button type="button" class="seg-btn" data-size="small">S</button>
            <button type="button" class="seg-btn is-active" data-size="medium">M</button>
            <button type="button" class="seg-btn" data-size="large">L</button>
          </div>
        </div>

        <div class="control-group">
          <label for="ctrl-color" class="control-label">Colour</label>
          <select id="ctrl-color" class="control-select">
            <option value="neon">Neon Blue</option>
            <option value="amber">Amber Flame</option>
            <option value="matrix">Matrix Green</option>
            <option value="rose">Neon Rose</option>
            <option value="ice">Ice White</option>
            <option value="mono">Monochrome</option>
          </select>
        </div>

        <div class="control-group">
          <label for="ctrl-charset" class="control-label">Charset</label>
          <select id="ctrl-charset" class="control-select">
            <option value="classic">Classic</option>
            <option value="detailed">Detailed</option>
            <option value="blocks">Blocks</option>
            <option value="minimal">Minimal</option>
            <option value="binary">Binary</option>
          </select>
        </div>

        <div id="ctrl-direction-group" class="control-group">
          <span class="control-label">Direction</span>
          <div id="ctrl-direction" class="segmented" role="group" aria-label="Animation direction">
            <button type="button" class="seg-btn is-active" data-direction="right">Right</button>
            <button type="button" class="seg-btn" data-direction="left">Left</button>
          </div>
        </div>
      </section>

      <details id="steps-compact" class="steps-compact" hidden>
        <summary id="steps-compact-summary" class="steps-compact-summary">Generation steps · 6/6 Ready</summary>
        <ol id="steps-compact-list" class="steps-list steps-list-compact"></ol>
      </details>

      <section id="code-section" class="code-section" hidden aria-label="Generated Python code">
        <div class="code-header">
          <span id="code-filename" class="code-filename">ascii_animation.py</span>
          <span id="code-meta" class="code-meta">Python 3.8+ · stdlib only</span>
        </div>
        <pre class="code-pre"><code id="code-output" class="code-output"></code></pre>
      </section>
    </div>

    <footer id="panel-footer" class="panel-footer" hidden>
      <button id="btn-copy-python" class="action-btn action-primary" type="button">
        <span id="btn-copy-label">Copy Python</span>
      </button>
      <button id="btn-download-python" class="action-btn action-secondary" type="button">
        <span id="btn-download-label">Download .py</span>
      </button>
      <span id="footer-status" class="sr-only" aria-live="polite"></span>
    </footer>
  `;

  const el = {
    title: panelEl.querySelector('#panel-title'),
    badge: panelEl.querySelector('#panel-badge'),
    closeBtn: panelEl.querySelector('#panel-close'),
    body: panelEl.querySelector('#panel-body'),
    stepsSection: panelEl.querySelector('#steps-section'),
    stepsProgress: panelEl.querySelector('#steps-ascii-progress'),
    stepsList: panelEl.querySelector('#steps-list'),
    stepsCompact: panelEl.querySelector('#steps-compact'),
    stepsCompactSummary: panelEl.querySelector('#steps-compact-summary'),
    stepsCompactList: panelEl.querySelector('#steps-compact-list'),
    unknownSection: panelEl.querySelector('#unknown-section'),
    unknownDetail: panelEl.querySelector('#unknown-detail'),
    unknownSuggestions: panelEl.querySelector('#unknown-suggestions'),
    imageUploadSection: panelEl.querySelector('#image-upload-section'),
    previewSection: panelEl.querySelector('#preview-section'),
    previewMount: panelEl.querySelector('#preview-mount'),
    previewHint: panelEl.querySelector('#preview-hint'),
    previewMeta: panelEl.querySelector('#preview-meta'),
    pauseBtn: panelEl.querySelector('#preview-pause-btn'),
    restartBtn: panelEl.querySelector('#preview-restart-btn'),
    controlsSection: panelEl.querySelector('#controls-section'),
    speedInput: panelEl.querySelector('#ctrl-speed'),
    speedVal: panelEl.querySelector('#ctrl-speed-val'),
    sizeGroup: panelEl.querySelector('#ctrl-size'),
    colorSelect: panelEl.querySelector('#ctrl-color'),
    charsetSelect: panelEl.querySelector('#ctrl-charset'),
    directionGroup: panelEl.querySelector('#ctrl-direction-group'),
    directionBtns: panelEl.querySelector('#ctrl-direction'),
    codeSection: panelEl.querySelector('#code-section'),
    codeFilename: panelEl.querySelector('#code-filename'),
    codeMeta: panelEl.querySelector('#code-meta'),
    codeOutput: panelEl.querySelector('#code-output'),
    footer: panelEl.querySelector('#panel-footer'),
    copyBtn: panelEl.querySelector('#btn-copy-python'),
    copyLabel: panelEl.querySelector('#btn-copy-label'),
    downloadBtn: panelEl.querySelector('#btn-download-python'),
    downloadLabel: panelEl.querySelector('#btn-download-label'),
    footerStatus: panelEl.querySelector('#footer-status'),
  };

  function stopSpinner() {
    if (spinnerTimer) {
      window.clearInterval(spinnerTimer);
      spinnerTimer = 0;
    }
  }

  function destroyPreview() {
    if (activePreviewHandle && typeof activePreviewHandle.destroy === 'function') {
      activePreviewHandle.destroy();
    }
    activePreviewHandle = null;
    el.previewMount.innerHTML = '';
  }

  function renderSteps(targetList = el.stepsList) {
    const glyph = SPINNER_FRAMES[spinnerIdx % SPINNER_FRAMES.length];
    let doneCount = 0;
    const barChars = activeStepStates.map((s) => {
      if (s.status === 'done') {
        doneCount++;
        return '#';
      }
      if (s.status === 'active') return glyph;
      if (s.status === 'error') return '!';
      return '.';
    });
    el.stepsProgress.textContent = `[${barChars.join('')}] ${doneCount}/${STEP_DEFS.length}`;

    targetList.innerHTML = activeStepStates
      .map((s) => {
        const icon =
          s.status === 'done'
            ? '✓'
            : s.status === 'active'
              ? glyph
              : s.status === 'error'
                ? '×'
                : '·';
        const detail = s.detail ? `<span class="step-detail">${escapeHtml(s.detail)}</span>` : '';
        return `
          <li class="step-item is-${s.status}" data-step="${s.id}">
            <span class="step-icon" aria-hidden="true">${icon}</span>
            <div class="step-copy">
              <span class="step-label">${escapeHtml(s.label)}</span>
              ${detail}
            </div>
          </li>
        `;
      })
      .join('');
  }

  function startSpinner() {
    stopSpinner();
    if (reduceMotionQuery.matches) return;
    spinnerTimer = window.setInterval(() => {
      spinnerIdx = (spinnerIdx + 1) % SPINNER_FRAMES.length;
      renderSteps();
    }, 90);
  }

  function resetPanelSections() {
    destroyPreview();
    stopSpinner();
    activeScene = null;
    activeConfig = null;
    activePythonCode = '';
    activeFilename = '';
    el.codeOutput.textContent = '';
    el.codeFilename.textContent = '';
    el.stepsSection.hidden = false;
    el.stepsCompact.hidden = true;
    el.stepsCompact.open = false;
    el.unknownSection.hidden = true;
    el.imageUploadSection.hidden = true;
    el.imageUploadSection.innerHTML = '';
    el.previewSection.hidden = true;
    el.controlsSection.hidden = true;
    el.codeSection.hidden = true;
    el.footer.hidden = true;
    el.pauseBtn.textContent = 'Pause';
    el.body.scrollTop = 0;
  }

  function open() {
    if (!isOpen) {
      isOpen = true;
      document.body.classList.add('panel-open');
      panelEl.setAttribute('aria-hidden', 'false');
    }
  }

  function close() {
    runSeq++;
    stopSpinner();
    destroyPreview();
    if (isOpen) {
      isOpen = false;
      document.body.classList.remove('panel-open');
      panelEl.setAttribute('aria-hidden', 'true');
      if (typeof deps.onClose === 'function') deps.onClose();
    }
  }

  function syncControlsUI(scene, config) {
    el.speedInput.value = String(config.speed);
    el.speedVal.textContent = `${Number(config.speed).toFixed(2).replace(/\.00$/, '.0')}x`;

    for (const btn of el.sizeGroup.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('is-active', btn.dataset.size === config.size);
    }

    el.colorSelect.value = config.color;
    el.charsetSelect.value = config.charset;

    const showDir = scene.supportsDirection !== false;
    el.directionGroup.hidden = !showDir;
    if (showDir) {
      for (const btn of el.directionBtns.querySelectorAll('.seg-btn')) {
        btn.classList.toggle('is-active', btn.dataset.direction === config.direction);
      }
    }
  }

  function updateCodeView(scene, config) {
    const code = deps.generatePython(scene, config);
    const filename = `ascii_${scene.id}.py`;
    activePythonCode = code;
    activeFilename = filename;

    const lines = code.split('\n').length;
    el.codeFilename.textContent = filename;
    el.codeMeta.textContent = `${lines} lines · Python 3.8+ · stdlib only`;
    el.codeOutput.textContent = code;
    el.downloadLabel.textContent = 'Download .py';
    el.downloadBtn.title = `Download ${filename}`;
    el.downloadBtn.setAttribute('aria-label', `Download ${filename}`);
  }

  function updatePreviewMeta(config) {
    const preset = SIZE_PRESETS[config.size] || SIZE_PRESETS.medium;
    const cols = activeScene?.id === 'image' && activeScene.imageData ? activeScene.imageData.cols : preset.cols;
    const rows = activeScene?.id === 'image' && activeScene.imageData ? activeScene.imageData.rows : preset.rows;
    el.previewMeta.textContent = `${cols}×${rows} · seed ${config.seed}`;
  }

  function mountSceneReady(scene, config) {
    activeScene = scene;
    activeConfig = { ...config };

    el.title.textContent = scene.name;
    el.badge.textContent = scene.category || scene.type;
    el.badge.hidden = false;

    el.previewHint.textContent = scene.interactionHint || 'Move pointer or click to interact';
    syncControlsUI(scene, activeConfig);
    updatePreviewMeta(activeConfig);
    updateCodeView(scene, activeConfig);

    // Compact live steps after Ready so preview renders FIRST
    el.stepsSection.hidden = true;
    el.stepsCompact.hidden = false;
    el.stepsCompactSummary.textContent = `Generation log · 6/6 Ready (${activeFilename})`;
    renderSteps(el.stepsCompactList);

    el.previewSection.hidden = false;
    el.controlsSection.hidden = false;
    el.codeSection.hidden = false;
    el.footer.hidden = false;
    el.body.scrollTop = 0;

    activePreviewHandle = deps.mountPreview(el.previewMount, scene, activeConfig);
  }

  function applyConfigUpdate(patch) {
    if (!activeScene || !activeConfig) return;
    activeConfig = { ...activeConfig, ...patch };
    if (typeof activeScene.rebake === 'function' && (patch.size || patch.charset)) {
      activeScene.rebake(activeConfig);
    }
    syncControlsUI(activeScene, activeConfig);
    updatePreviewMeta(activeConfig);

    if (activePreviewHandle && typeof activePreviewHandle.updateConfig === 'function') {
      activePreviewHandle.updateConfig(activeConfig);
    }
    updateCodeView(activeScene, activeConfig);
  }

  async function runGeneration(rawPrompt) {
    const myRun = ++runSeq;
    const trimmed = String(rawPrompt || '').trim();
    const fast = reduceMotionQuery.matches;
    const stepDelay = (ms) => (fast ? Promise.resolve() : wait(ms));

    open();
    resetPanelSections();

    el.title.textContent = 'Generating…';
    el.badge.hidden = true;

    activeStepStates = STEP_DEFS.map((d) => ({ ...d, status: 'pending', detail: '' }));
    startSpinner();

    const setStep = (idx, status, detail = '') => {
      activeStepStates[idx].status = status;
      if (detail) activeStepStates[idx].detail = detail;
      renderSteps();
    };

    // Step 1: Reading prompt
    setStep(0, 'active', `Reading "${trimmed}"`);
    await stepDelay(70);
    if (myRun !== runSeq) return { status: 'cancelled' };
    setStep(0, 'done', `Normalized "${trimmed.toLowerCase()}"`);

    // Step 2: Matching template
    setStep(1, 'active', 'Checking built-in templates, effects & aliases');
    const result = deps.resolvePrompt(trimmed);
    await stepDelay(85);
    if (myRun !== runSeq) return { status: 'cancelled' };

    if (!result || !result.matched) {
      stopSpinner();
      setStep(1, 'error', `No built-in match for "${trimmed}"`);
      el.title.textContent = 'Not available yet';
      el.badge.textContent = 'unsupported';
      el.badge.hidden = false;

      el.unknownDetail.textContent = `"${trimmed}" is not in the built-in algorithmic library yet.`;
      const suggestions = (result && result.suggestions) || [];
      el.unknownSuggestions.innerHTML = suggestions
        .slice(0, 3)
        .map(
          (item) =>
            `<button type="button" class="suggestion-pill" data-suggestion="${escapeHtml(item.id)}">${escapeHtml(item.name)} <span class="suggestion-kind">${escapeHtml(item.category || item.type)}</span></button>`
        )
        .join('');
      el.unknownSection.hidden = false;
      return { status: 'unknown', suggestions };
    }

    const scene = result.scene;

    // Special local Image-to-ASCII entry mode (waits for local file pick if no image baked yet)
    if (scene.id === 'image' && typeof deps.mountImagePicker === 'function' && !scene.imageData) {
      setStep(1, 'done', 'Matched mode: Image-to-ASCII (local browser processing)');
      stopSpinner();
      el.title.textContent = scene.name;
      el.badge.textContent = 'local only';
      el.badge.hidden = false;
      el.imageUploadSection.hidden = false;
      deps.mountImagePicker(el.imageUploadSection, {
        onImageProcessed: (bakedScene) => {
          if (myRun !== runSeq) return;
          runBakedImageReady(myRun, bakedScene);
        },
      });
      return { status: 'awaiting-image', scene };
    }

    return completeSceneSteps(myRun, scene, stepDelay, setStep);
  }

  async function runBakedImageReady(myRun, bakedScene) {
    const fast = reduceMotionQuery.matches;
    const stepDelay = (ms) => (fast ? Promise.resolve() : wait(ms));
    const setStep = (idx, status, detail = '') => {
      activeStepStates[idx].status = status;
      if (detail) activeStepStates[idx].detail = detail;
      renderSteps();
    };
    el.imageUploadSection.hidden = true;
    el.stepsSection.hidden = false;
    startSpinner();
    await completeSceneSteps(myRun, bakedScene, stepDelay, setStep);
  }

  async function runDirectScene(scene, displayLabel = scene.name) {
    const myRun = ++runSeq;
    const fast = reduceMotionQuery.matches;
    const stepDelay = (ms) => (fast ? Promise.resolve() : wait(ms));

    open();
    resetPanelSections();
    el.title.textContent = 'Generating…';
    el.badge.hidden = true;
    activeStepStates = STEP_DEFS.map((d) => ({ ...d, status: 'pending', detail: '' }));
    startSpinner();

    const setStep = (idx, status, detail = '') => {
      activeStepStates[idx].status = status;
      if (detail) activeStepStates[idx].detail = detail;
      renderSteps();
    };

    setStep(0, 'done', `Loaded local image "${displayLabel}"`);
    return completeSceneSteps(myRun, scene, stepDelay, setStep);
  }

  async function completeSceneSteps(myRun, scene, stepDelay, setStep) {
    const defaultCfg = {
      speed: scene.defaults?.speed ?? 1.0,
      size: scene.defaults?.size ?? 'medium',
      color: scene.defaults?.color ?? 'neon',
      charset: scene.defaults?.charset ?? 'classic',
      direction: scene.defaults?.direction ?? 'right',
      seed: scene.defaults?.seed ?? 1337,
    };
    const sizeInfo = SIZE_PRESETS[defaultCfg.size] || SIZE_PRESETS.medium;

    setStep(1, 'done', `Matched ${scene.category || scene.type}: ${scene.name}`);

    // Step 3: Designing frames
    setStep(2, 'active', `Building ${sizeInfo.cols}×${sizeInfo.rows} cell buffer & shapes`);
    await stepDelay(85);
    if (myRun !== runSeq) return { status: 'cancelled' };
    setStep(2, 'done', `${sizeInfo.cols}×${sizeInfo.rows} grid · aspect 0.5`);

    // Step 4: Animating
    setStep(3, 'active', `Binding 20 FPS loop & Mulberry32 seed ${defaultCfg.seed}`);
    await stepDelay(80);
    if (myRun !== runSeq) return { status: 'cancelled' };
    setStep(3, 'done', 'Interactive web preview synchronized');

    // Step 5: Generating Python
    setStep(4, 'active', `Compiling stdlib ANSI script (ascii_${scene.id}.py)`);
    await stepDelay(75);
    if (myRun !== runSeq) return { status: 'cancelled' };
    setStep(4, 'done', `Built ascii_${scene.id}.py (0 pip installs)`);

    // Step 6: Ready
    setStep(5, 'done', 'Preview live & Python ready');
    stopSpinner();

    mountSceneReady(scene, defaultCfg);
    return { status: 'ready', scene, config: activeConfig };
  }

  // Control event listeners
  el.closeBtn.addEventListener('click', close);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    }
  });

  el.unknownSuggestions.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-suggestion]');
    if (!btn) return;
    const suggestionId = btn.dataset.suggestion;
    if (typeof deps.onSelectSuggestion === 'function') {
      deps.onSelectSuggestion(suggestionId);
    }
  });

  el.speedInput.addEventListener('input', () => {
    applyConfigUpdate({ speed: parseFloat(el.speedInput.value) });
  });

  el.sizeGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-size]');
    if (!btn) return;
    applyConfigUpdate({ size: btn.dataset.size });
  });

  el.colorSelect.addEventListener('change', () => {
    applyConfigUpdate({ color: el.colorSelect.value });
  });

  el.charsetSelect.addEventListener('change', () => {
    applyConfigUpdate({ charset: el.charsetSelect.value });
  });

  el.directionBtns.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-direction]');
    if (!btn) return;
    applyConfigUpdate({ direction: btn.dataset.direction });
  });

  el.pauseBtn.addEventListener('click', () => {
    if (!activePreviewHandle || typeof activePreviewHandle.togglePause !== 'function') return;
    const paused = activePreviewHandle.togglePause();
    el.pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  });

  el.restartBtn.addEventListener('click', () => {
    if (!activePreviewHandle || typeof activePreviewHandle.restart !== 'function') return;
    activePreviewHandle.restart();
    el.pauseBtn.textContent = 'Pause';
  });

  let copyResetTimer = 0;
  el.copyBtn.addEventListener('click', async () => {
    if (!activePythonCode) return;
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(activePythonCode);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = activePythonCode;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }

    el.copyLabel.textContent = copied ? 'Copied ✓' : 'Copy failed';
    el.footerStatus.textContent = copied ? `Copied ${activeFilename} to clipboard.` : 'Unable to copy automatically.';
    window.clearTimeout(copyResetTimer);
    copyResetTimer = window.setTimeout(() => {
      el.copyLabel.textContent = 'Copy Python';
    }, 1800);
  });

  el.downloadBtn.addEventListener('click', () => {
    if (!activePythonCode) return;
    const blob = new Blob([activePythonCode], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    el.footerStatus.textContent = `Downloaded ${activeFilename}.`;
  });

  return {
    open,
    close,
    runGeneration,
    runDirectScene,
    isOpen: () => isOpen,
    getState: () => ({
      open: isOpen,
      sceneId: activeScene?.id || null,
      config: activeConfig ? { ...activeConfig } : null,
      filename: activeFilename,
      pythonLength: activePythonCode.length,
      steps: activeStepStates.map((s) => ({ id: s.id, status: s.status })),
      lastFrameText: activePreviewHandle?.getLastFrameText ? activePreviewHandle.getLastFrameText() : '',
    }),
    getPythonCode: () => activePythonCode,
  };
}
