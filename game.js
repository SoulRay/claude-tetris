'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - azul pálido
  '#ffb74d', // L - orange
  '#f06292', // V - pink
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,0],[8,8]],                               // V (esquina)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const holdCanvas = document.getElementById('hold-canvas');
const holdCtx = holdCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-btn');
const skinSelect = document.getElementById('skin-select');

// Colores del canvas que dependen del tema (leídos de las variables CSS)
let gridColor, highlightColor;

function loadThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  gridColor = cs.getPropertyValue('--grid').trim();
  highlightColor = cs.getPropertyValue('--block-highlight').trim();
}

function applyTheme(theme) {
  if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
  themeBtn.textContent = theme === 'light' ? '🌙 Modo oscuro' : '☀️ Modo claro';
  loadThemeColors();
  if (current && next) { draw(); drawNext(); drawHold(); }
}

function toggleTheme() {
  const theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('theme', theme); } catch (e) {}
  applyTheme(theme);
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let hold, canHold; // hold: tipo de pieza reservada o null

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function createPiece(type) {
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function randomPiece() {
  return createPiece(Math.floor(Math.random() * (PIECES.length - 1)) + 1);
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  canHold = true;
  drawNext();
  drawHold();
}

function holdPiece() {
  if (!canHold) return;
  const type = current.type;
  if (hold === null) {
    hold = type;
    spawn();
  } else {
    current = createPiece(hold);
    hold = type;
    if (collide(current.shape, current.x, current.y)) endGame();
  }
  canHold = false; // después de spawn(), que lo vuelve a habilitar
  dropAccum = 0;
  drawHold();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

// ---- Skins (temas visuales) ----

function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// background y grid son opcionales: si faltan, manda el tema claro/oscuro
const SKINS = {
  retro: {
    colors: COLORS,
    drawBlock(context, x, y, color, size) {
      context.fillStyle = color;
      context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
      // highlight
      context.fillStyle = highlightColor;
      context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff1744', '#2979ff', '#ff9100', '#ff2bd6'],
    background: '#000000',
    grid: '#151522',
    drawBlock(context, x, y, color, size, alpha) {
      const px = x * size + 3, py = y * size + 3, side = size - 6;
      context.shadowColor = color;
      context.shadowBlur = 12 * (alpha ?? 1);
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px, py, side, side);
      context.shadowBlur = 0;
      // relleno tenue para distinguir el bloque del contorno
      context.globalAlpha *= 0.35;
      context.fillStyle = color;
      context.fillRect(px, py, side, side);
    },
  },
  pastel: {
    colors: [null, '#a8dfe6', '#fbe7a1', '#d3b8e8', '#b9e2bd', '#f4b6b6', '#b9cdf2', '#fbd0a6', '#f6bcd4'],
    background: '#3b3850',
    grid: '#47445e',
    drawBlock(context, x, y, color, size) {
      const px = x * size + 1, py = y * size + 1;
      context.fillStyle = color;
      roundedRectPath(context, px, py, size - 2, size - 2, 8);
      context.fill();
      context.fillStyle = 'rgba(255, 255, 255, 0.4)';
      roundedRectPath(context, px + 4, py + 3, size - 10, 6, 3);
      context.fill();
    },
  },
  pixel: {
    colors: [null, '#29b6c8', '#e8b923', '#9c4dcc', '#4caf50', '#d84343', '#4a7fd6', '#ef8a1d', '#d94b86'],
    drawBlock(context, x, y, color, size) {
      const px = x * size, py = y * size;
      // borde oscuro: color base con una capa negra encima
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = 'rgba(0, 0, 0, 0.45)';
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // textura fija: 0 = base, 1 = claro, 2 = oscuro
      const pattern = [
        [1, 1, 0, 0],
        [1, 0, 0, 2],
        [0, 0, 1, 0],
        [0, 2, 0, 2],
      ];
      const cell = (size - 6) / pattern.length;
      pattern.forEach((row, r) => row.forEach((tone, c) => {
        const cx = px + 3 + c * cell, cy = py + 3 + r * cell;
        context.fillStyle = color;
        context.fillRect(cx, cy, cell, cell);
        if (tone) {
          context.fillStyle = tone === 1 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.22)';
          context.fillRect(cx, cy, cell, cell);
        }
      }));
    },
  },
};

let activeSkin = SKINS.retro;

function applySkin(name) {
  const key = Object.prototype.hasOwnProperty.call(SKINS, name) ? name : 'retro';
  activeSkin = SKINS[key];
  skinSelect.value = key;
  for (const el of [canvas, nextCanvas, holdCanvas]) el.style.background = activeSkin.background || '';
  // puede que aún no haya partida
  if (current && next) { draw(); drawNext(); drawHold(); }
}

function loadSkin() {
  let saved = null;
  try { saved = localStorage.getItem('skin'); } catch (e) {}
  applySkin(saved);
}

skinSelect.addEventListener('change', () => {
  try { localStorage.setItem('skin', skinSelect.value); } catch (e) {}
  applySkin(skinSelect.value);
  skinSelect.blur(); // devolver el foco al juego
});

// Con el select enfocado, las teclas del juego no deben cambiar la skin
// (flechas, Space y también la búsqueda por letra, p. ej. P = Pastel)
skinSelect.addEventListener('keydown', e => {
  // Tab/Shift navegan; que Shift no llegue al juego (reservaría la pieza)
  if (e.code === 'Tab' || e.key === 'Shift') { e.stopPropagation(); return; }
  const playing = !paused && !gameOver;
  if (playing || e.code === 'KeyP') {
    e.preventDefault();
    skinSelect.blur();
  }
});

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.save();
  context.globalAlpha = alpha ?? 1;
  activeSkin.drawBlock(context, x, y, activeSkin.colors[colorIndex], size, alpha);
  context.restore(); // también resetea la sombra
}

function drawGrid() {
  ctx.strokeStyle = activeSkin.grid || gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // al terminar, la pieza recién generada solapa el tablero: no dibujarla
  if (gameOver) return;

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawPreview(context, shape, alpha) {
  const NB = 30;
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  if (!shape) return;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(context, offX + c, offY + r, shape[r][c], NB, alpha);
}

function drawNext() {
  drawPreview(nextCtx, next.shape);
}

function drawHold() {
  drawPreview(holdCtx, hold && PIECES[hold], canHold ? 1 : 0.3);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  // endGame() no puede cancelar el frame en curso: no programar el siguiente
  if (gameOver) return;
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  hold = null;
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
    case 'KeyC':
    case 'ShiftLeft':
    case 'ShiftRight':
      holdPiece();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
themeBtn.addEventListener('click', () => {
  toggleTheme();
  themeBtn.blur(); // devolver el foco al juego (Space no debe reactivar el botón)
});

applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
loadSkin();
init();
