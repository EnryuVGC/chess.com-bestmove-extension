const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ENGINE = ROOT + '/engine/stockfish-19-lite-single.js';

const sentToEngine = [];
const relayed = [];
let offscreenListener = null;

const factory = require(ENGINE);
const engine = factory();

class FakeWorker {
  constructor(url) {
    this.url = url;
    this.onmessage = null;
    this.onerror = null;
    engine.listener = (line) => {
      setTimeout(() => {
        if (this.onmessage) this.onmessage({ data: line });
      }, 0);
    };
  }
  postMessage(cmd) {
    sentToEngine.push(cmd);
    setTimeout(() => engine.processCommand(cmd), 0);
  }
}

const chrome = {
  runtime: {
    getURL: (p) => ROOT + '/' + p,
    sendMessage: (msg) => {
      if (msg && msg.target === 'tab-relay') relayed.push(msg.payload);
      return Promise.resolve();
    },
    onMessage: { addListener: (fn) => (offscreenListener = fn) }
  }
};

const ctx = {
  chrome,
  Worker: FakeWorker,
  fetch: async (url) => ({
    ok: fs.existsSync(url),
    json: async () => JSON.parse(fs.readFileSync(url, 'utf8'))
  }),
  console,
  setTimeout,
  clearTimeout,
  Promise,
  Map,
  Math,
  Number,
  String,
  JSON,
  Error,
  RegExp,
  Object
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(ROOT + '/offscreen.js', 'utf8'), ctx);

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

const waitFor = (predicate, ms = 25000) =>
  new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - t0 > ms) return reject(new Error('timeout waiting for ' + predicate));
      setTimeout(tick, 50);
    };
    tick();
  });

const lastDone = () => [...relayed].reverse().find((m) => m.type === 'engine-done');

async function run() {
  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    turn: 'w',
    token: 1,
    tabId: 7
  });
  await waitFor(() => lastDone() && lastDone().token === 1);
  const done1 = lastDone();
  console.log('test 1: mate in one at full strength');
  check('bestmove is Ra8', done1.bestmove === 'a1a8', `got ${done1.bestmove}`);
  check('score is mate 1', done1.lines[0] && done1.lines[0].mate === 1, JSON.stringify(done1.lines[0]));
  check('multipv lines reported', done1.lines.length >= 2, `got ${done1.lines.length}`);
  check('engine-ready was relayed', relayed.some((m) => m.type === 'engine-ready'));
  check('searching event carried the fen', relayed.some((m) => m.type === 'engine-searching' && m.fen.startsWith('6k1')));
  check('no Threads above 1', !sentToEngine.some((c) => /Threads value (?!1\b)/.test(c)));
  check('strength not limited', sentToEngine.includes('setoption name UCI_LimitStrength value false'));
  check('MultiPV set', sentToEngine.includes('setoption name MultiPV value 3'));

  const before = sentToEngine.length;
  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    turn: 'w',
    token: 2,
    tabId: 7,
    options: { limitStrength: true, elo: 1500, movetime: 400, multipv: 1 }
  });
  await waitFor(() => lastDone() && lastDone().token === 2);
  const cmds2 = sentToEngine.slice(before);
  console.log('test 2: Elo-limited search');
  check('UCI_LimitStrength enabled', cmds2.includes('setoption name UCI_LimitStrength value true'));
  check('UCI_Elo applied', cmds2.includes('setoption name UCI_Elo value 1500'));
  check('movetime honoured', cmds2.some((c) => c === 'go movetime 400'));
  check('legal bestmove returned', /^[a-h][1-8][a-h][1-8]$/.test(lastDone().bestmove || ''));

  const before3 = sentToEngine.length;
  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    token: 3,
    tabId: 7,
    options: { limitStrength: true, elo: 600, movetime: 300, multipv: 1 }
  });
  await waitFor(() => lastDone() && lastDone().token === 3);
  console.log('test 3: out-of-range Elo is clamped');
  check('clamped to 1320', sentToEngine.slice(before3).includes('setoption name UCI_Elo value 1320'));

  const before3b = sentToEngine.length;
  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    turn: 'w',
    token: 31,
    tabId: 7,
    options: { depth: 10, movetime: 9999, multipv: 1 }
  });
  await waitFor(() => lastDone() && lastDone().token === 31);
  const cmds3b = sentToEngine.slice(before3b);
  console.log('test 3b: depth-limited search');
  check('go depth sent', cmds3b.includes('go depth 10'), cmds3b.join(' | '));
  check('movetime not used', !cmds3b.some((c) => c.startsWith('go movetime')));
  check('reached the requested depth', (lastDone().lines[0] || {}).depth >= 10, JSON.stringify(lastDone().lines[0]));

  const before3c = sentToEngine.length;
  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    turn: 'w',
    token: 32,
    tabId: 7,
    options: { depth: 500, multipv: 1 }
  });
  await waitFor(() => lastDone() && lastDone().token === 32);
  console.log('test 3c: depth is clamped');
  check('clamped to 40', sentToEngine.slice(before3c).includes('go depth 40'));

  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5',
    turn: 'w',
    token: 4,
    tabId: 7,
    options: { movetime: 20000, multipv: 1 }
  });
  await waitFor(() => relayed.some((m) => m.type === 'engine-searching' && m.token === 4));
  offscreenListener({
    target: 'offscreen',
    type: 'analyze',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'w',
    token: 5,
    tabId: 7,
    options: { movetime: 300, multipv: 1 }
  });
  await waitFor(() => sentToEngine.includes('stop'), 5000);
  const t0 = Date.now();
  await waitFor(() => lastDone() && lastDone().token === 5);
  console.log('test 4: a newer position pre-empts the running search');
  check('stop was sent', sentToEngine.includes('stop'));
  check('answered the newer token quickly', Date.now() - t0 < 7000, `${Date.now() - t0}ms`);
  check('no stale done for token 4', !relayed.some((m) => m.type === 'engine-done' && m.token === 4));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

run().catch((err) => {
  console.error('harness error:', err);
  process.exit(1);
});
