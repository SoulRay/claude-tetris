# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JS Tetris (HTML5 Canvas + CSS). No dependencies, no build step, no package manager, no tests, no linter. The README and UI text are in Spanish.

## Running

Open `index.html` directly in a browser, or serve the folder (e.g. `python3 -m http.server`) and visit it. Reload the page to see changes.

## Architecture

Three files, all logic in `game.js` (a single script with global state, loaded by `index.html`; no modules):

- `index.html` defines the DOM that `game.js` looks up by id at load time (`board`, `next-canvas`, `hold-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, `theme-btn`, `skin-select`). Renaming an id requires updating the lookups at the top of `game.js`.
- `game.js` state is a set of module-level `let` variables (`board`, `current`, `next`, `score`, ...) reset by `init()`, which is also the restart handler.
  - Board is a `ROWS×COLS` matrix of ints; `0` is empty and `1–8` index into both `COLORS` and `PIECES`. Pieces are `{type, shape, x, y}` with the shape as a square-ish matrix of the same color ints.
  - Game loop: `loop(ts)` via `requestAnimationFrame` accumulates `dropAccum` against `dropInterval` for gravity, then calls `draw()`. Pause/game-over stop it with `cancelAnimationFrame(animId)`; resuming re-calls `loop` and resets `lastTime`.
  - Piece lifecycle: `lockPiece()` → `merge()` → `clearLines()` (updates score/level/`dropInterval`) → `spawn()` (promotes `next`, ends game if the spawn collides).
  - Hold: `hold` is a piece type (or `null`); `holdPiece()` swaps it with `current`, rebuilt by `createPiece()` in spawn orientation. `canHold` blocks a second hold until `spawn()` re-enables it.
  - Rotation is clockwise only (`rotateCW`) with horizontal wall kicks `[0,-1,1,-2,2]` in `tryRotate()`; there is no SRS table.
  - Scoring: `LINE_SCORES[cleared] * level`, plus 1 point per soft-drop cell and 2 per hard-drop cell. Level = `lines/10 + 1`; `dropInterval = max(100, 1000 - (level-1)*90)`.
  - Skins: `SKINS` (`retro|neon|pastel|pixel`) holds per-skin `colors` (indexed like `COLORS`, which is the retro palette), optional `background`/`grid` that override the light/dark theme, and a `drawBlock(context, x, y, color, size, alpha)`. `applySkin()` sets the active one (chosen in `#skin-select`, persisted in `localStorage['skin']`) and redraws. A new piece type needs a color in every skin.
  - Rendering uses a shared `drawBlock(context, x, y, colorIndex, size, alpha)` (dispatcher to the active skin) for the board, ghost piece (alpha 0.2), current piece and, through `drawPreview()`, the next-piece and hold canvases.
- `style.css` handles layout and the `.hidden` class toggled on the overlay.

Note: the `keydown` handler calls `updateHUD()` after every key; `KeyX` is an extra rotate binding not shown in the on-screen controls.
