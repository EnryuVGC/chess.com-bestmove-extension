const CC = {};
window.ChessCoachBoard = CC;

const FILES = 'abcdefgh';
const BOARD_SELECTORS = ['wc-chess-board', 'chess-board', '.board.board-single', '.board'];

CC.findBoard = function findBoard() {
  for (const sel of BOARD_SELECTORS) {
    const el = document.querySelector(sel);
    if (el && el.offsetWidth > 0) return el;
  }
  return null;
};

CC.isFlipped = function isFlipped(board) {
  return !!board && board.classList.contains('flipped');
};

function squareOf(className) {
  const m = /square-(\d)(\d)(?:\b|$)/.exec(className);
  if (!m) return null;
  const file = Number(m[1]);
  const rank = Number(m[2]);
  if (file < 1 || file > 8 || rank < 1 || rank > 8) return null;
  return FILES[file - 1] + rank;
}

function pieceOf(className) {
  const m = /\b([wb])([pnbrqk])\b/.exec(className);
  if (!m) return null;
  return m[1] === 'w' ? m[2].toUpperCase() : m[2];
}

function scan(board) {
  const map = {};
  let dragging = board.classList.contains('dragging');
  let incomplete = false;
  let count = 0;

  for (const el of board.querySelectorAll('.piece')) {
    const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || '';
    const piece = pieceOf(cls);
    if (!piece) continue;
    if (/\bdragging\b/.test(cls)) dragging = true;
    const sq = squareOf(cls);
    if (!sq) {
      incomplete = true;
      continue;
    }
    map[sq] = piece;
    count++;
  }

  return { map, dragging, incomplete, count };
}

function plausible({ map, count }) {
  const squares = Object.keys(map);
  if (count > 32 || squares.length !== count) return false;
  let white = 0;
  let black = 0;
  for (const sq of squares) {
    if (map[sq] === 'K') white++;
    else if (map[sq] === 'k') black++;
  }
  return white === 1 && black === 1;
}

CC.scanPieces = function scanPieces(board) {
  return board ? scan(board).map : {};
};

CC.placement = function placement(map) {
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = map[FILES[f] + rank];
      if (piece) {
        if (empty) {
          row += empty;
          empty = 0;
        }
        row += piece;
      } else {
        empty++;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/');
};

const MOVE_LIST_SELECTORS = [
  'wc-vertical-move-list .node',
  'wc-simple-move-list .node',
  'wc-horizontal-move-list .node',
  '.move-list .node',
  '[data-ply].node'
];

function sanFromNode(node) {
  let out = '';
  const walk = (el) => {
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.nodeValue;
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const fig = child.getAttribute('data-figurine');
        if (fig) out += fig;
        else walk(child);
      }
    }
  };
  walk(node);
  return out.replace(/\s+/g, '').replace(/[?!]+$/, '');
}

CC.readMoveList = function readMoveList() {
  for (const sel of MOVE_LIST_SELECTORS) {
    const nodes = document.querySelectorAll(sel);
    if (!nodes.length) continue;
    const sans = [];
    for (const node of nodes) {
      const san = sanFromNode(node);
      if (san) sans.push(san);
    }
    if (sans.length) return sans;
  }
  return [];
};

function highlightedSquares(board) {
  const out = [];
  for (const el of board.querySelectorAll('.highlight')) {
    const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || '';
    const sq = squareOf(cls);
    if (sq) out.push(sq);
  }
  return out;
}

function turnFromClocks(board) {
  const active = document.querySelector('.clock-player-turn');
  if (!active) return null;
  const bottom = CC.isFlipped(board) ? 'b' : 'w';
  const top = bottom === 'w' ? 'b' : 'w';
  return active.classList.contains('clock-bottom') ? bottom : top;
}

function turnFromHighlights(board, map) {
  const squares = highlightedSquares(board);
  for (const sq of squares) {
    const piece = map[sq];
    if (piece) return piece === piece.toUpperCase() ? 'b' : 'w';
  }
  return null;
}

function castlingFromMap(map) {
  let rights = '';
  if (map.e1 === 'K') {
    if (map.h1 === 'R') rights += 'K';
    if (map.a1 === 'R') rights += 'Q';
  }
  if (map.e8 === 'k') {
    if (map.h8 === 'r') rights += 'k';
    if (map.a8 === 'r') rights += 'q';
  }
  return rights || '-';
}

function epFromHighlights(board, map, turn) {
  const squares = highlightedSquares(board);
  if (squares.length < 2) return '-';
  const files = new Set(squares.map((s) => s[0]));
  if (files.size !== 1) return '-';
  const file = squares[0][0];
  const ranks = squares.map((s) => Number(s[1])).sort((a, b) => a - b);
  if (turn === 'b' && ranks[0] === 2 && ranks[1] === 4 && map[file + '4'] === 'P') {
    if (hasNeighbourPawn(map, file, 4, 'p')) return file + '3';
  }
  if (turn === 'w' && ranks[0] === 5 && ranks[1] === 7 && map[file + '5'] === 'p') {
    if (hasNeighbourPawn(map, file, 5, 'P')) return file + '6';
  }
  return '-';
}

function hasNeighbourPawn(map, file, rank, pawn) {
  const idx = FILES.indexOf(file);
  for (const n of [idx - 1, idx + 1]) {
    if (n < 0 || n > 7) continue;
    if (map[FILES[n] + rank] === pawn) return true;
  }
  return false;
}

CC.readPosition = function readPosition() {
  const board = CC.findBoard();
  if (!board) return null;

  const scanned = scan(board);
  if (scanned.dragging || scanned.incomplete || !plausible(scanned)) return null;

  const map = scanned.map;
  const target = CC.placement(map);

  const replayed = replayMoveList(target);
  if (replayed) return { ...replayed, board, flipped: CC.isFlipped(board) };

  const turn = turnFromClocks(board) || turnFromHighlights(board, map) || 'w';
  const fen = [
    target,
    turn,
    castlingFromMap(map),
    epFromHighlights(board, map, turn),
    '0',
    '1'
  ].join(' ');
  return { fen, turn, source: 'dom', board, flipped: CC.isFlipped(board) };
};

function replayMoveList(targetPlacement) {
  if (typeof window.Chess !== 'function') return null;
  const sans = CC.readMoveList();
  if (!sans.length) return null;

  let game;
  try {
    game = new window.Chess();
  } catch {
    return null;
  }

  const states = [{ fen: game.fen(), ply: 0 }];
  for (const san of sans) {
    let ok = null;
    try {
      ok = game.move(san, { sloppy: true });
    } catch (err) {
      ok = null;
    }
    if (!ok) break;
    states.push({ fen: game.fen(), ply: states.length });
  }

  for (let i = states.length - 1; i >= 0; i--) {
    const fen = states[i].fen;
    if (fen.split(' ')[0] === targetPlacement) {
      return { fen, turn: fen.split(' ')[1], source: 'movelist', ply: states[i].ply };
    }
  }
  return null;
}

CC.describeMove = function describeMove(fen, uci) {
  if (!uci) return '';
  if (typeof window.Chess !== 'function') return uci;
  try {
    const game = new window.Chess(fen);
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined
    });
    return move ? move.san : uci;
  } catch (err) {
    return uci;
  }
};

CC.pvToSan = function pvToSan(fen, pv, limit = 6) {
  if (typeof window.Chess !== 'function') return pv.slice(0, limit).join(' ');
  try {
    const game = new window.Chess(fen);
    const out = [];
    for (const uci of pv.slice(0, limit)) {
      const move = game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined
      });
      if (!move) break;
      out.push(move.san);
    }
    return out.join(' ');
  } catch (err) {
    return pv.slice(0, limit).join(' ');
  }
};
