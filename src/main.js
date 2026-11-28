import { createAsciiBackground } from './background.js';
import { createSidePanel } from './panel.js';

const bgCanvas = document.getElementById('bg-canvas');
const form = document.getElementById('prompt-form');
const glassBar = document.getElementById('glass-bar');
const input = document.getElementById('prompt-input');
const submitBtn = document.getElementById('prompt-submit');
const statusEl = document.getElementById('search-status');
const sidePanelEl = document.getElementById('side-panel');

const background = createAsciiBackground(bgCanvas);
background.start();

// Temporary branch-2 stub adapters (replaced by real modules in branches 3-5)
const STUB_ITEMS = [
  { id: 'fish', name: 'Fish', category: 'template', defaults: { color: 'neon', size: 'medium', speed: 1, charset: 'classic', direction: 'right', seed: 1337 } },
  { id: 'candle', name: 'Candle', category: 'template', supportsDirection: false, defaults: { color: 'amber', size: 'medium', speed: 1, charset: 'classic', direction: 'right', seed: 1337 } },
  { id: 'rain', name: 'Rain', category: 'effect', defaults: { color: 'neon', size: 'medium', speed: 1, charset: 'classic', direction: 'right', seed: 1337 } },
];

function stubResolvePrompt(raw) {
  const q = raw.trim().toLowerCase();
  const hit = STUB_ITEMS.find((item) => item.id === q);
  if (hit) return { matched: true, scene: hit };
  return { matched: false, suggestions: STUB_ITEMS.slice(0, 3) };
}

function stubMountPreview(container, scene, config) {
  const pre = document.createElement('pre');
  pre.style.margin = '0';
  pre.style.color = '#7dd3fc';
  pre.style.fontFamily = 'var(--font-mono)';
  pre.textContent = `[preview placeholder: ${scene.id} | ${config.size} | ${config.color} | ${config.speed}x]`;
  container.appendChild(pre);
  return {
    updateConfig(next) {
      pre.textContent = `[preview placeholder: ${scene.id} | ${next.size} | ${next.color} | ${next.speed}x]`;
    },
    togglePause() { return false; },
    restart() {},
    getLastFrameText() { return pre.textContent; },
    destroy() { pre.remove(); },
  };
}

function stubGeneratePython(scene, config) {
  return `# ASCII Generation placeholder for ${scene.id}\n# speed=${config.speed} size=${config.size} color=${config.color}\nprint("${scene.id}")\n`;
}

const panel = createSidePanel(sidePanelEl, {
  resolvePrompt: stubResolvePrompt,
  mountPreview: stubMountPreview,
  generatePython: stubGeneratePython,
  onClose: () => {
    background.setPanelOpen(false);
    input.focus();
  },
  onSelectSuggestion: (id) => {
    input.value = id;
    submitPrompt(id);
  },
});

function triggerEmptyFeedback() {
  glassBar.classList.remove('is-empty-shake');
  void glassBar.offsetWidth;
  glassBar.classList.add('is-empty-shake');
  statusEl.textContent = 'Enter a supported prompt such as fish, candle, or rain.';
  input.focus();
}

async function submitPrompt(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    triggerEmptyFeedback();
    return;
  }

  glassBar.classList.add('is-generating');
  input.disabled = true;
  submitBtn.disabled = true;
  background.setPanelOpen(true);
  background.triggerPulse();

  try {
    await panel.runGeneration(trimmed);
  } finally {
    glassBar.classList.remove('is-generating');
    input.disabled = false;
    submitBtn.disabled = false;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  submitPrompt(input.value);
});

window.__ASCII_APP__ = {
  getBackgroundStats: () => background.getStats(),
  getPanelState: () => panel.getState(),
  getPythonCode: () => panel.getPythonCode(),
  submitPrompt,
};
