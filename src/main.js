import { createAsciiBackground } from './background.js';
import { createSidePanel } from './panel.js';
import { matchPrompt, getSceneById } from './matcher.js';
import { mountPreview, renderSingleFrameText } from './preview.js';
import { generatePython } from './pythonGenerator.js';
import {
  mountImagePicker,
  decodeImageFileLocal,
  createBakedImageScene,
  convertRgbaToAscii,
} from './imageToAscii.js';

const bgCanvas = document.getElementById('bg-canvas');
const form = document.getElementById('prompt-form');
const glassBar = document.getElementById('glass-bar');
const input = document.getElementById('prompt-input');
const submitBtn = document.getElementById('prompt-submit');
const imageBtn = document.getElementById('image-trigger');
const quickImageInput = document.getElementById('quick-image-input');
const statusEl = document.getElementById('search-status');
const sidePanelEl = document.getElementById('side-panel');

const background = createAsciiBackground(bgCanvas);
background.start();

const panel = createSidePanel(sidePanelEl, {
  resolvePrompt: matchPrompt,
  mountPreview,
  generatePython,
  mountImagePicker,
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
  if (imageBtn) imageBtn.disabled = true;
  background.setPanelOpen(true);
  background.triggerPulse();

  try {
    await panel.runGeneration(trimmed);
  } finally {
    glassBar.classList.remove('is-generating');
    input.disabled = false;
    submitBtn.disabled = false;
    if (imageBtn) imageBtn.disabled = false;
  }
}

async function handleLocalImageFile(file) {
  if (!file) return;
  glassBar.classList.add('is-generating');
  input.disabled = true;
  submitBtn.disabled = true;
  if (imageBtn) imageBtn.disabled = true;
  background.setPanelOpen(true);
  background.triggerPulse();

  try {
    const decoded = await decodeImageFileLocal(file);
    const bakedScene = createBakedImageScene(decoded.rgba, decoded.width, decoded.height, decoded.name);
    input.value = 'image';
    await panel.runDirectScene(bakedScene, decoded.name);
  } catch (err) {
    statusEl.textContent = err?.message || 'Failed to decode local image.';
  } finally {
    glassBar.classList.remove('is-generating');
    input.disabled = false;
    submitBtn.disabled = false;
    if (imageBtn) imageBtn.disabled = false;
    if (quickImageInput) quickImageInput.value = '';
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  submitPrompt(input.value);
});

if (imageBtn && quickImageInput) {
  imageBtn.addEventListener('click', () => quickImageInput.click());
  quickImageInput.addEventListener('change', () => {
    const file = quickImageInput.files && quickImageInput.files[0];
    if (file) handleLocalImageFile(file);
  });
}

window.__ASCII_APP__ = {
  getBackgroundStats: () => background.getStats(),
  getPanelState: () => panel.getState(),
  getPythonCode: () => panel.getPythonCode(),
  submitPrompt,
  matchPrompt,
  getSceneById,
  renderSingleFrameText,
  generatePython,
  convertRgbaToAscii,
};
