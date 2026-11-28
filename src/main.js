import { createAsciiBackground } from './background.js';

const bgCanvas = document.getElementById('bg-canvas');
const form = document.getElementById('prompt-form');
const glassBar = document.getElementById('glass-bar');
const input = document.getElementById('prompt-input');
const submitBtn = document.getElementById('prompt-submit');
const statusEl = document.getElementById('search-status');

const background = createAsciiBackground(bgCanvas);
background.start();

function triggerEmptyFeedback() {
  glassBar.classList.remove('is-empty-shake');
  void glassBar.offsetWidth;
  glassBar.classList.add('is-empty-shake');
  statusEl.textContent = 'Type a supported animation such as fish, candle, or rain.';
  input.focus();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const raw = input.value.trim();
  if (!raw) {
    triggerEmptyFeedback();
    return;
  }

  glassBar.classList.add('is-generating');
  input.disabled = true;
  submitBtn.disabled = true;
  background.triggerPulse();

  window.setTimeout(() => {
    glassBar.classList.remove('is-generating');
    input.disabled = false;
    submitBtn.disabled = false;
    input.focus();
  }, 420);
});

window.__ASCII_APP__ = {
  getBackgroundStats: () => background.getStats(),
};
