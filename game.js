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

// ---- Tabla de records local ----
const RECORDS_KEY = 'tetrisRecords';
const MAX_RECORDS = 5;
const NAME_MAX = 12;
const DEFAULT_NAME = 'Jugador';
const NAME_FOCUS_DELAY = 600; // ms: evita que el Space del juego acabe en el input

const startScreen = document.getElementById('start-screen');
const startBtn = document.getElementById('start-btn');
const startRecordsEl = document.getElementById('start-records');
const gameoverRecordsEl = document.getElementById('gameover-records');
const overlayRecordsEl = document.getElementById('overlay-records');
const recordForm = document.getElementById('record-form');
const recordNameInput = document.getElementById('record-name');
const resetRecordsBtns = document.querySelectorAll('.reset-records-btn');

let combo, maxCombo; // locks consecutivos que limpian líneas
let pendingRecord = null; // puntuación que entra en el top y aún no se ha guardado
let nameFocusTimer;

function toCount(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function cleanName(name) {
  return (typeof name === 'string' && name.trim().slice(0, NAME_MAX)) || DEFAULT_NAME;
}

function loadRecords() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(RECORDS_KEY)); } catch (e) {}
  const top = (Array.isArray(data?.top) ? data.top : [])
    .filter(entry => entry && Number.isFinite(entry.score))
    .map(entry => ({
      name: cleanName(entry.name),
      score: toCount(entry.score),
      lines: toCount(entry.lines),
      level: toCount(entry.level),
      date: typeof entry.date === 'string' ? entry.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
  return { top, bestCombo: toCount(data?.bestCombo), maxLines: toCount(data?.maxLines) };
}

function saveRecords(records) {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (e) {}
}

function qualifies(records, points) {
  return points > 0 &&
    (records.top.length < MAX_RECORDS || points > records.top[MAX_RECORDS - 1].score);
}

function createEl(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

// Los nombres vienen de localStorage: insertarlos siempre con textContent
function renderRecords(container, records, highlight) {
  const table = createEl('table', undefined, 'records-table');
  const head = table.createTHead().insertRow();
  ['#', 'Nombre', 'Puntos', 'Líneas', 'Nivel'].forEach(t => head.append(createEl('th', t)));
  const body = table.createTBody();
  records.top.forEach((entry, i) => {
    const row = body.insertRow();
    if (entry === highlight) row.className = 'record-new';
    [i + 1, entry.name, entry.score.toLocaleString(), entry.lines, entry.level]
      .forEach(v => row.append(createEl('td', v)));
  });
  if (!records.top.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 5;
    cell.textContent = 'Sin records todavía';
  }
  const stats = `Mejor combo: ${records.bestCombo} · Líneas máximas: ${records.maxLines}`;
  container.replaceChildren(table, createEl('p', stats, 'records-stats'));
}

function showStartScreen() {
  renderRecords(startRecordsEl, loadRecords());
  startScreen.classList.remove('hidden');
}

function showGameOverRecords() {
  const records = loadRecords();
  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords(records);
  pendingRecord = qualifies(records, score) ? { score, lines, level } : null;
  renderRecords(overlayRecordsEl, records);
  gameoverRecordsEl.classList.remove('hidden');
  recordForm.classList.toggle('hidden', !pendingRecord);
  if (pendingRecord) {
    recordNameInput.value = DEFAULT_NAME;
    nameFocusTimer = setTimeout(() => {
      // si ya se está escribiendo, no seleccionar (se pisaría el nombre)
      if (document.activeElement === recordNameInput) return;
      recordNameInput.focus();
      recordNameInput.select();
    }, NAME_FOCUS_DELAY);
  }
}

// Cierra el formulario y descarta la puntuación pendiente
function closeRecordForm() {
  clearTimeout(nameFocusTimer);
  pendingRecord = null;
  recordForm.classList.add('hidden');
}

function hideGameOverRecords() {
  savePendingRecord(); // reiniciar sin pulsar "Guardar" no pierde el record
  closeRecordForm();
  recordNameInput.blur();
  gameoverRecordsEl.classList.add('hidden');
}

function submitRecord(e) {
  e.preventDefault();
  savePendingRecord();
}

function savePendingRecord() {
  if (!pendingRecord) return;
  const records = loadRecords();
  const entry = { name: cleanName(recordNameInput.value), ...pendingRecord, date: new Date().toISOString() };
  // sort estable: en empate, la entrada antigua queda por delante
  records.top = [...records.top, entry].sort((a, b) => b.score - a.score).slice(0, MAX_RECORDS);
  saveRecords(records);
  closeRecordForm();
  renderRecords(overlayRecordsEl, records, entry);
}

function resetRecords(e) {
  e.currentTarget.blur();
  if (!confirm('¿Borrar todos los records?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch (err) {}
  closeRecordForm(); // la puntuación pendiente también se borra
  const records = loadRecords();
  renderRecords(startRecordsEl, records);
  renderRecords(overlayRecordsEl, records);
}

function startGame() {
  startScreen.classList.add('hidden');
  startBtn.blur();
  init();
}

function trackCombo(cleared) {
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
}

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
  const linesBefore = lines;
  clearLines();
  trackCombo(lines - linesBefore);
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

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = highlightColor;
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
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
  showGameOverRecords();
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
  combo = 0;
  maxCombo = 0;
  hideGameOverRecords();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  // sin partida iniciada, o escribiendo en un campo de texto: no hay teclas de juego
  if (!board || e.target instanceof HTMLInputElement) return;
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
startBtn.addEventListener('click', startGame);
recordForm.addEventListener('submit', submitRecord);
resetRecordsBtns.forEach(btn => btn.addEventListener('click', resetRecords));
themeBtn.addEventListener('click', () => {
  toggleTheme();
  themeBtn.blur(); // devolver el foco al juego (Space no debe reactivar el botón)
});

applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
showStartScreen();
