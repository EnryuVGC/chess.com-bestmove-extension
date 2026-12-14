const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const FILES = 'abcdefgh';

const bootstrap = new JSDOM('<!doctype html>', { runScripts: 'outside-only' });
bootstrap.window.eval(fs.readFileSync(path.join(ROOT, 'vendor/chess.js'), 'utf8'));
const Chess = bootstrap.window.Chess;

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) {
    pass++;
    console.log(`  ok   ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name} ${extra}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function squareClass(square) {
  return `square-${FILES.indexOf(square[0]) + 1}${square[1]}`;
}

function piecesHtml(fen) {
  const game = new Chess(fen);
  const out = [];
  for (let f = 0; f < 8; f++) {
    for (let r = 1; r <= 8; r++) {
      const square = FILES[f] + r;
      const p = game.get(square);
      if (p) out.push(`<div class="piece ${p.color}${p.type} ${squareClass(square)}"></div>`);
    }
  }
  return out.join('');
}

function harness(fen) {
  const dom = new JSDOM(
    `<!doctype html><html><body>
       <wc-chess-board class="board">${piecesHtml(fen)}</wc-chess-board>
     </body></html>`,
    { pretendToBeVisual: true, runScripts: 'outside-only' }
  );
  const win = dom.window;
  for (const proto of ['HTMLElement', 'HTMLUnknownElement']) {
    Object.defineProperty(win[proto].prototype, 'offsetWidth', { get: () => 640, configurable: true });
  }

  const sent = [];
  const contentListeners = [];
  win.chrome = {
    storage: {
      sync: { get: async (defaults) => ({ ...defaults }), set: () => Promise.resolve() },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      sendMessage: (msg) => {
        sent.push(msg);
        return Promise.resolve();
      },
      onMessage: { addListener: (fn) => contentListeners.push(fn) }
    }
  };

  for (const file of ['vendor/chess.js', 'content/board.js', 'content/overlay.js', 'content/main.js']) {
    win.eval(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  }

  const board = win.document.querySelector('wc-chess-board');
  board.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 640, right: 640, bottom: 640 });

  return {
    win,
    board,
    analyses: () => sent.filter((m) => m.payload && m.payload.type === 'analyze'),
    deliver: (payload) => contentListeners.forEach((fn) => fn({ target: 'content', ...payload })),
    panel: () => win.document.getElementById('eclipse-chess-host').shadowRoot,
    piece: (square) => board.querySelector('.' + squareClass(square)),
    highlight: (from, to) => {
      board.querySelectorAll('.highlight').forEach((el) => el.remove());
      for (const square of [from, to]) {
        const el = win.document.createElement('div');
        el.className = 'highlight ' + squareClass(square);
        board.appendChild(el);
      }
    }
  };
}

async function run() {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const h = harness(start);
  await sleep(700);

  console.log('test 1: a settled board is analysed once');
  check('one analysis request', h.analyses().length === 1, `got ${h.analyses().length}`);
  check('it carried the real position', (h.analyses()[0] || {}).payload.fen.startsWith('rnbqkbnr'));
  check('silent board assumes white to move', h.analyses()[0].payload.turn === 'w');

  const token = h.analyses()[0].payload.token;
  h.deliver({
    type: 'engine-done',
    token,
    fen: start,
    turn: 'w',
    bestmove: 'e2e4',
    lines: [{ index: 1, depth: 14, cp: 30, mate: null, pv: ['e2e4', 'e7e5'] }]
  });
  await sleep(50);
  check('panel shows the move', h.panel().querySelector('.move').textContent === 'e4');
  const arrowsBefore = h.panel().querySelectorAll('.arrows g').length;
  check('an arrow was drawn', arrowsBefore > 0, `got ${arrowsBefore}`);

  console.log('test 2: picking a piece up changes nothing');
  const pawn = h.piece('e2');
  pawn.className = 'piece wp dragging';
  await sleep(600);
  check('no new analysis', h.analyses().length === 1, `got ${h.analyses().length}`);
  check('move still displayed', h.panel().querySelector('.move').textContent === 'e4');
  check('arrow still drawn', h.panel().querySelectorAll('.arrows g').length === arrowsBefore);

  console.log('test 3: a single-frame transient is not analysed');
  pawn.className = 'piece wp ' + squareClass('e2');
  await sleep(60);
  pawn.className = 'piece wp ' + squareClass('e3');
  await sleep(60);
  pawn.className = 'piece wp ' + squareClass('e2');
  await sleep(600);
  check('still one analysis', h.analyses().length === 1, `got ${h.analyses().length}`);
  check('move survived the transient', h.panel().querySelector('.move').textContent === 'e4');

  console.log('test 4: after our move it waits for the opponent');
  pawn.className = 'piece wp ' + squareClass('e4');
  h.highlight('e2', 'e4');
  await sleep(600);
  check('no analysis while the opponent thinks', h.analyses().length === 1, `got ${h.analyses().length}`);
  check(
    'side to move came from the last-move highlight',
    h.panel().querySelector('.meta').textContent === 'opponent to move',
    h.panel().querySelector('.meta').textContent
  );

  console.log('test 5: the opponent replying triggers one analysis');
  h.piece('e7').className = 'piece bp ' + squareClass('e5');
  h.highlight('e7', 'e5');
  await sleep(600);
  const after = h.analyses();
  check('exactly one more analysis', after.length === 2, `got ${after.length}`);
  check(
    'it carried the new position',
    after[1].payload.fen.split(' ')[0] === 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR',
    after[1].payload.fen
  );
  check('and it is white to move', after[1].payload.fen.split(' ')[1] === 'w', after[1].payload.fen);

  console.log('test 6: losing the board hides the arrows');
  h.board.remove();
  await sleep(1900);
  check('no further analysis', h.analyses().length === 2, `got ${h.analyses().length}`);
  check('overlay hidden', h.panel().querySelector('.arrows').style.display === 'none');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

run().catch((err) => {
  console.error('harness error:', err);
  process.exit(1);
});
