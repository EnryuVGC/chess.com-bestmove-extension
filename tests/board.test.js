const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const FILES = 'abcdefgh';

const bootstrap = new JSDOM('<!doctype html>', { runScripts: 'outside-only' });
bootstrap.window.eval(fs.readFileSync(path.join(ROOT, 'vendor/chess.js'), 'utf8'));
const Chess = bootstrap.window.Chess;

function piecesHtml(fen) {
  const game = new Chess(fen);
  const out = [];
  for (let f = 0; f < 8; f++) {
    for (let r = 1; r <= 8; r++) {
      const square = FILES[f] + r;
      const p = game.get(square);
      if (!p) continue;
      out.push(`<div class="piece ${p.color}${p.type} square-${f + 1}${r}"></div>`);
    }
  }
  return out.join('\n');
}

function moveListHtml(sans, figurines = true) {
  const nodes = sans.map((san) => {
    if (!figurines) return `<div class="node"><span class="node-highlight-content">${san}</span></div>`;
    const m = /^([KQRBN])(.*)$/.exec(san);
    const inner = m
      ? `<span class="icon-font-chess" data-figurine="${m[1]}"></span>${m[2]}`
      : san;
    return `<div class="node"><span class="node-highlight-content">${inner}</span></div>`;
  });
  return `<wc-vertical-move-list>${nodes.join('')}</wc-vertical-move-list>`;
}

function build({ fen, sans = null, figurines = true, flipped = false, clockTurn = null, highlights = [], extraPieces = '', boardClass = '' }) {
  const hl = highlights
    .map((sq) => `<div class="highlight square-${FILES.indexOf(sq[0]) + 1}${sq[1]}"></div>`)
    .join('');
  const clocks = clockTurn
    ? `<div class="clock-component clock-${clockTurn} clock-player-turn"></div>`
    : '';
  const html = `<!doctype html><html><body>
    <wc-chess-board class="board${flipped ? ' flipped' : ''}${boardClass}">${piecesHtml(fen)}${hl}${extraPieces}</wc-chess-board>
    ${clocks}
    ${sans ? moveListHtml(sans, figurines) : ''}
  </body></html>`;

  const dom = new JSDOM(html, { pretendToBeVisual: true, runScripts: 'outside-only' });
  for (const proto of ['HTMLElement', 'HTMLUnknownElement']) {
    Object.defineProperty(dom.window[proto].prototype, 'offsetWidth', { get: () => 640, configurable: true });
  }
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'vendor/chess.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'content/board.js'), 'utf8'));
  return dom.window;
}

let pass = 0;
let fail = 0;
function check(name, actual, expected) {
  if (actual === expected) {
    pass++;
    console.log(`  ok   ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}\n       expected: ${expected}\n       actual:   ${actual}`);
  }
}

{
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'];
  const g = new Chess();
  sans.forEach((s) => g.move(s));
  const win = build({ fen: g.fen(), sans });
  const pos = win.ChessCoachBoard.readPosition();
  console.log('test 1: move-list replay');
  check('fen', pos.fen, g.fen());
  check('source', pos.source, 'movelist');
  check('turn', pos.turn, 'w');
}

{
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'];
  const g = new Chess();
  sans.slice(0, 2).forEach((s) => g.move(s));
  const win = build({ fen: g.fen(), sans });
  const pos = win.ChessCoachBoard.readPosition();
  console.log('test 2: earlier position selected in the move list');
  check('fen', pos.fen, g.fen());
  check('source', pos.source, 'movelist');
}

{
  const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';
  const win = build({ fen, flipped: false, clockTurn: 'bottom' });
  const pos = win.ChessCoachBoard.readPosition();
  console.log('test 3: DOM fallback (white to move, full castling rights)');
  check('placement', pos.fen.split(' ')[0], fen.split(' ')[0]);
  check('turn', pos.turn, 'w');
  check('castling', pos.fen.split(' ')[2], 'KQkq');
  check('source', pos.source, 'dom');
}

{
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
  const win = build({ fen, flipped: true, clockTurn: 'bottom' });
  const pos = win.ChessCoachBoard.readPosition();
  console.log('test 4: flipped board, black to move');
  check('placement', pos.fen.split(' ')[0], fen.split(' ')[0]);
  check('turn', pos.turn, 'b');
  check('flipped', pos.flipped, true);
}

{
  const g = new Chess();
  ['e4', 'a6', 'e5', 'd5'].forEach((s) => g.move(s));
  const win = build({ fen: g.fen(), flipped: false, clockTurn: 'bottom', highlights: ['d7', 'd5'] });
  const pos = win.ChessCoachBoard.readPosition();
  console.log('test 5: en passant from highlights (white to move, exd6 available)');
  check('ep square', pos.fen.split(' ')[3], 'd6');
  check('turn', pos.turn, 'w');
}

{
  const sans = ['e4', 'e5', 'Ke2', 'Ke7'];
  const g = new Chess();
  sans.forEach((s) => g.move(s));
  const win = build({ fen: g.fen(), sans, figurines: false });
  const pos = win.ChessCoachBoard.readPosition();
  console.log('test 6: plain-text move list, castling rights lost');
  check('fen', pos.fen, g.fen());
  check('castling', pos.fen.split(' ')[2], '-');
}

{
  const win = build({ fen: new Chess().fen(), sans: ['e4'] });
  console.log('test 7: move description helpers');
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  check('describeMove', win.ChessCoachBoard.describeMove(start, 'g1f3'), 'Nf3');
  check('pvToSan', win.ChessCoachBoard.pvToSan(start, ['e2e4', 'e7e5', 'g1f3'], 3), 'e4 e5 Nf3');
}

{
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  console.log('test 8: unreliable readings are refused');

  const held = build({ fen, extraPieces: '<div class="piece wp square-24 dragging"></div>' });
  check('dragging piece -> null', held.ChessCoachBoard.readPosition(), null);

  const floating = build({ fen, extraPieces: '<div class="piece wp" style="transform: translate(40px,40px)"></div>' });
  check('piece with no square -> null', floating.ChessCoachBoard.readPosition(), null);

  const clone = build({ fen, extraPieces: '<div class="piece wq square-55"></div>' });
  check('two pieces on one square -> null', clone.ChessCoachBoard.readPosition(), null);

  const extra = build({ fen, extraPieces: '<div class="piece wq square-44"></div>' });
  check('33 pieces -> null', extra.ChessCoachBoard.readPosition(), null);

  const boardDrag = build({ fen, boardClass: ' dragging' });
  check('board marked dragging -> null', boardDrag.ChessCoachBoard.readPosition(), null);

  const promo = build({ fen, extraPieces: '<div class="promotion-piece-option"></div>' });
  check('non-piece graphic ignored', promo.ChessCoachBoard.readPosition().fen, fen);

  const noKing = build({ fen: 'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1' });
  check('missing black king -> null', noKing.ChessCoachBoard.readPosition(), null);

  const settled = build({ fen });
  check('settled board reads normally', settled.ChessCoachBoard.readPosition().fen, fen);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
