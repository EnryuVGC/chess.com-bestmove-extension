const Board = window.ChessCoachBoard;
const UI = window.ChessCoachUI;

const DEFAULT_SETTINGS = {
  enabled: true,
  auto: true,
  onlyMyTurn: true,
  arrows: true,
  strength: 0,
  searchMode: 'time',
  movetime: 1000,
  depth: 18,
  multipv: 3,
  panelSettingsOpen: false,
  panelPos: null
};

let settings = { ...DEFAULT_SETTINGS };
let token = 0;
let lastFen = null;
let lastPosition = null;
let observer = null;
let watchedBoard = null;
let debounceTimer = null;
let pendingFen = null;

const SETTLE_MS = 140;

async function loadSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  settings = { ...DEFAULT_SETTINGS, ...stored };
}

function saveSetting(key, value) {
  settings[key] = value;
  chrome.storage.sync.set({ [key]: value });
  if (key === 'enabled') UI.setVisible(value);
  if (key === 'arrows' && !value) UI.clearArrows();
  if (key === 'auto' && value) scheduleRead(0);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  let touched = false;
  for (const [key, { newValue }] of Object.entries(changes)) {
    if (key in DEFAULT_SETTINGS) {
      settings[key] = newValue;
      touched = true;
    }
  }
  if (touched) {
    UI.syncSettings(settings);
    UI.setVisible(settings.enabled);
    if (!settings.arrows) UI.clearArrows();
  }
});

function engineOptions() {
  const full = !settings.strength;
  return {
    movetime: settings.movetime,
    depth: settings.searchMode === 'depth' ? settings.depth : 0,
    multipv: settings.multipv,
    threads: 1,
    hash: 64,
    limitStrength: !full,
    elo: full ? 3190 : settings.strength,
    skillLevel: 20
  };
}

function analyse(position) {
  if (!position) return;
  token += 1;
  UI.setStatus('busy', `position read from ${position.source === 'movelist' ? 'move list' : 'board'}`);
  chrome.runtime.sendMessage({
    target: 'background',
    payload: {
      type: 'analyze',
      fen: position.fen,
      turn: position.turn,
      token,
      options: engineOptions()
    }
  }).catch(() => {});
}

function stopEngine() {
  chrome.runtime.sendMessage({ target: 'background', payload: { type: 'stop' } }).catch(() => {});
  UI.setStatus('ready', '');
}

function whiteShare(line, turn) {
  if (!line) return null;
  const sign = turn === 'b' ? -1 : 1;
  if (line.mate !== null && line.mate !== undefined) return sign * line.mate > 0 ? 100 : 0;
  if (line.cp === null || line.cp === undefined) return null;
  return 100 / (1 + Math.exp((-sign * line.cp) / 345));
}

function formatScore(line, turn) {
  const sign = turn === 'b' ? -1 : 1;
  if (line.mate !== null && line.mate !== undefined) {
    const mate = sign * line.mate;
    return { text: (mate > 0 ? '#' : '-#') + Math.abs(mate), negative: mate < 0 };
  }
  if (line.cp === null || line.cp === undefined) return { text: '', negative: false };
  const cp = (sign * line.cp) / 100;
  return { text: (cp > 0 ? '+' : '') + cp.toFixed(2), negative: cp < 0 };
}

function render(result, final) {
  const lines = result.lines || [];
  const main = lines[0];
  const fen = result.fen || (lastPosition && lastPosition.fen);
  const turn = result.turn || (fen ? fen.split(' ')[1] : 'w');
  const best = result.bestmove || (main && main.pv[0]);

  if (!best) {
    UI.renderResult({ move: '—', eval: '', meta: 'no legal moves', pv: '' });
    UI.clearArrows();
    return;
  }

  const score = main ? formatScore(main, turn) : { text: '', negative: false };
  const depth = main ? main.depth : 0;
  UI.renderResult({
    move: Board.describeMove(fen, best),
    eval: score.text,
    evalNegative: score.negative,
    meta: `depth ${depth} · ${turn === 'w' ? 'white' : 'black'} to move`,
    bar: whiteShare(main, turn),
    pv: main ? Board.pvToSan(fen, main.pv, 8) : '',
    alts: lines.slice(1).map((l) => ({
      score: formatScore(l, turn).text,
      line: Board.pvToSan(fen, l.pv, 4)
    }))
  });

  if (settings.arrows && lastPosition) {
    const moves = lines.slice(0, settings.multipv).map((l, i) => ({
      from: l.pv[0].slice(0, 2),
      to: l.pv[0].slice(2, 4),
      primary: i === 0
    }));
    if (!moves.length) moves.push({ from: best.slice(0, 2), to: best.slice(2, 4), primary: true });
    const seen = new Set();
    const unique = moves.filter((m) => {
      const key = m.from + m.to;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    UI.drawMoves(unique, lastPosition.flipped);
  }

  UI.setStatus(final ? 'ready' : 'busy', final ? '' : 'thinking…');
}

function myColour(position) {
  return position.flipped ? 'b' : 'w';
}

function readAndMaybeAnalyse(force) {
  const board = Board.findBoard();
  if (!board) {
    UI.attachBoard(null);
    lastFen = null;
    pendingFen = null;
    return;
  }

  const position = Board.readPosition();
  if (!position) {
    return;
  }

  if (position.board !== watchedBoard) attachObserver(position.board);
  UI.attachBoard(position.board);

  const changed = position.fen !== lastFen;

  if (changed && !force && position.fen !== pendingFen) {
    pendingFen = position.fen;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => readAndMaybeAnalyse(false), SETTLE_MS);
    return;
  }

  pendingFen = null;
  lastPosition = position;

  if (!changed && !force) return;
  lastFen = position.fen;

  if (changed) {
    UI.clearArrows();
    UI.renderResult({ move: '—', eval: '', meta: '', pv: '' });
  }
  if (!force) {
    if (!settings.auto) return;
    if (settings.onlyMyTurn && position.turn !== myColour(position)) {
      UI.renderResult({ move: '—', eval: '', meta: 'opponent to move', pv: '' });
      UI.setStatus('ready', '');
      return;
    }
  }
  analyse(position);
}

function scheduleRead(delay = 180) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => readAndMaybeAnalyse(false), delay);
}

function attachObserver(board) {
  if (observer) observer.disconnect();
  watchedBoard = board;
  if (!board) return;
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'childList') {
        scheduleRead();
        return;
      }
      const cls = record.target.className;
      if (typeof cls === 'string' && /\bpiece\b/.test(cls)) {
        scheduleRead();
        return;
      }
    }
  });
  observer.observe(board, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
}

function watchMoveList() {
  const listObserver = new MutationObserver(() => scheduleRead());
  const attach = () => {
    const list = document.querySelector('wc-vertical-move-list, wc-simple-move-list, .move-list');
    if (list && list !== listObserver.__target) {
      listObserver.disconnect();
      listObserver.observe(list, { childList: true, subtree: true, characterData: true });
      listObserver.__target = list;
    }
  };
  attach();
  setInterval(() => {
    attach();
    scheduleRead(0);
  }, 1500);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.target !== 'content') return;

  switch (msg.type) {
    case 'engine-ready':
      UI.setStatus('ready', '');
      break;
    case 'engine-searching':
      UI.setStatus('busy', 'thinking…');
      break;
    case 'engine-info':
      if (msg.token === token) render(msg, false);
      break;
    case 'engine-done':
      if (msg.token === token) render(msg, true);
      break;
    case 'engine-error':
      UI.setStatus('error', msg.error || 'engine error');
      break;
    case 'toggle-panel':
      saveSetting('enabled', !settings.enabled);
      UI.setVisible(settings.enabled);
      break;
    case 'analyse-now':
      readAndMaybeAnalyse(true);
      break;
    default:
      break;
  }
});

(async function init() {
  await loadSettings();

  UI.build(
    {
      onSetting: saveSetting,
      onAnalyse: () => readAndMaybeAnalyse(true),
      onStop: stopEngine
    },
    settings
  );
  UI.setVisible(settings.enabled);
  UI.setStatus('', '');

  watchMoveList();
  scheduleRead(300);

  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      readAndMaybeAnalyse(true);
    }
  });
})();
