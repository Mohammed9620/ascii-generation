# ASCII Generation

A static, no-build website that generates animated ASCII art algorithmically and exports self-contained, standard-library-only Python (`3.8+`) scripts matching the browser preview.

- **Algorithmic only:** built-in templates, procedural animations, particle/field effects, and local client-side image-to-ASCII. No AI API keys or external generation calls.
- **Zero user-data storage:** no accounts, database, backend history, analytics, `localStorage`/`sessionStorage`, cookies, or image uploads. Refreshing clears all state.
- **No external dependencies:** vanilla HTML, CSS, and ES modules under `src/`. No build step and no CDN dependency required.

## Supported Library

- **Templates (10):** `fish`, `candle`, `butterfly`, `eye`, `cat`, `dog`, `rocket`, `heart`, `tree`, `car`
- **Effects (6):** `fire`, `rain`, `waves`, `stars`, `matrix`, `snow`
- **Local Mode:** `image` (`image-to-ascii`, also accessible via the image icon in the search bar)
- **Matching:** supports normalized English and Arabic aliases (e.g. `سمكة`, `شمعة`, `مطر`, `صورة`). Unsupported inputs stop at `Matching template` and present the 3 closest suggestions without generating fake code.

## Running Locally

Serve the repository root with any static HTTP server:

```bash
python -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/` in your browser.

## Running Generated Python Scripts

Every exported file (`ascii_<template>.py`, including `ascii_image.py`) uses only the Python standard library — zero `pip install`s and zero `Pillow` dependency.

```bash
python ascii_fish.py
```

Run in a real terminal (Windows Terminal, PowerShell, macOS Terminal, or Linux terminal — not IDLE).

- **Terminal controls:** `q` / `Esc` quit, `Space` pause/resume, `+` / `-` speed, `r` restart.
- **Non-TTY & CLI flags:** `--once`, `--frames N`, `--fps N`, `--cols N --rows N`, `--color auto|truecolor|256|16|mono`, `--seed N`, `--no-sync`.
- **Engine features:** alternate screen buffer with `finally` cursor restore, Windows VT100 activation via `ctypes`, 4-tier colour fallback (`truecolor` → `256` → `16` → `mono`/`NO_COLOR`), DEC 2026 synchronized output, cursor-home overwrite with single write/flush per frame, drift-compensated `perf_counter()` timing, resize polling, and deterministic Mulberry32 PRNG matching the JS preview.

## Project Structure

```text
index.html              Minimal centered page shell & liquid-glass search bar
styles.css              Neon-blue dark theme, side panel, mobile sheet, reduced-motion rules
src/
  main.js               App bootstrap, prompt/image orchestration
  background.js         Reactive neon-blue ASCII canvas background (DPR/cell-capped, adaptive)
  panel.js              Live work-log steps, preview-first panel, controls, copy/download actions
  prng.js               Deterministic Mulberry32 PRNG & shared grid buffer helpers
  matcher.js            Input normalizer, English/Arabic aliases, fuzzy suggestion ranker
  templates.js          10 object-specific animated templates with pointer/touch interaction
  effects.js            6 procedural/particle ASCII effects with pointer/touch interaction
  preview.js            Monospace canvas renderer implementing render(t, dt, cols, rows, state)
  pythonGenerator.js    Single-file stdlib-only Python generator with JS/Python parity
  imageToAscii.js       Local browser image decoder, Floyd-Steinberg ditherer & RLE baker
tests/
  verify.mjs            Automated parity, AST stdlib-only, matcher, and no-storage test suite
```

## Verification

Run the automated test suite (requires Node.js 18+ and Python 3.8+):

```bash
node tests/verify.mjs
```
