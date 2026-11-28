import { createAsciiBackground } from './background.js';
import { createSidePanel } from './panel.js';
import { matchPrompt, getSceneById } from './matcher.js';
import { mountPreview, renderSingleFrameText } from './preview.js';

const bgCanvas = document.getElementById('bg-canvas');
const form = document.getElementById('prompt-form');
const glassBar = document.getElementById('glass-bar');
const input = document.getElementById('prompt-input');
const submitBtn = document.getElementById('prompt-submit');
const statusEl = document.getElementById('search-status');
const sidePanelEl = document.getElementById('side-panel');

const background = createAsciiBackground(bgCanvas);
background.start();

// Temporary Branch-3 Python placeholder (replaced in feat/python-generator)
function placeholderPython(scene, config) {
  return [
    `#!/usr/bin/env python3`,
    `# ASCII Generation — ${scene.name} (${scene.id})`,
    `# Full stdlib ANSI engine lands in feat/python-generator`,
    `SPEED = ${config.speed}`,
    `SIZE = "${config.size}"`,
    `COLOR = "${config.color}"`,
    `CHARSET = "${config.charset}"`,
    `DIRECTION = "${config.direction}"`,
    `SEED = ${config.seed}`,
    ``,
  ].join('\n');
}

const panel = createSidePanel(sidePanelEl, {
  resolvePrompt: matchPrompt,
  mountPreview,
  generatePython: placeholderPython,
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
  matchPrompt,
  getSceneById,
  renderSingleFrameText,
};
