const DEFAULTS = {
  threads: 1,
  hash: 64,
  multipv: 3,
  movetime: 1000,
  depth: 0,
  limitStrength: false,
  elo: 1500,
  skillLevel: 20
};

let worker = null;
let ready = false;
let searching = false;
let queued = null;
let activeToken = 0;
let appliedOptions = {};
let currentRequest = null;
const pvs = new Map();

function post(payload) {
  const tabId = currentRequest ? currentRequest.tabId : null;
  chrome.runtime.sendMessage({ target: 'tab-relay', tabId, payload }).catch(() => {});
}

async function engineEntryUrl() {
  const res = await fetch(chrome.runtime.getURL('engine/engine.json'));
  if (!res.ok) throw new Error('engine/engine.json is missing — see README for the engine install step');
  const cfg = await res.json();
  if (!cfg.entry) throw new Error('engine/engine.json has no "entry" field');
  return chrome.runtime.getURL('engine/' + cfg.entry);
}

function send(cmd) {
  if (worker) worker.postMessage(cmd);
}

async function boot() {
  if (worker) return;
  const url = await engineEntryUrl();
  worker = new Worker(url);
  worker.onmessage = (e) => onEngineLine(typeof e.data === 'string' ? e.data : String(e.data && e.data.data));
  worker.onerror = (e) => {
    post({ type: 'engine-error', error: e.message || 'engine worker failed to start' });
  };
  send('uci');
}

function setOptions(opts) {
  const changed = (key) => appliedOptions[key] !== opts[key];

  if (changed('threads')) send(`setoption name Threads value ${opts.threads}`);
  if (changed('hash')) send(`setoption name Hash value ${opts.hash}`);
  if (changed('multipv')) send(`setoption name MultiPV value ${opts.multipv}`);

  if (opts.limitStrength) {
    if (changed('limitStrength') || changed('elo')) {
      send('setoption name UCI_LimitStrength value true');
      send(`setoption name UCI_Elo value ${opts.elo}`);
    }
  } else if (changed('limitStrength') || changed('skillLevel')) {
    send('setoption name UCI_LimitStrength value false');
    send(`setoption name Skill Level value ${opts.skillLevel}`);
  }

  appliedOptions = { ...opts };
}

function startSearch(req) {
  const opts = { ...DEFAULTS, ...(req.options || {}) };
  opts.elo = Math.max(1320, Math.min(3190, Math.round(opts.elo)));
  opts.skillLevel = Math.max(0, Math.min(20, Math.round(opts.skillLevel)));
  opts.multipv = Math.max(1, Math.min(5, Math.round(opts.multipv)));
  opts.depth = Math.max(0, Math.min(40, Math.round(opts.depth || 0)));

  currentRequest = req;
  activeToken = req.token;
  pvs.clear();
  setOptions(opts);

  send(`position fen ${req.fen}`);
  const go = opts.depth > 0 ? `go depth ${opts.depth}` : `go movetime ${Math.max(50, opts.movetime)}`;
  send(go);
  searching = true;
  post({ type: 'engine-searching', token: req.token, fen: req.fen });
}

function requestAnalysis(req) {
  if (!ready) {
    queued = req;
    return;
  }
  if (searching) {
    queued = req;
    send('stop');
    return;
  }
  startSearch(req);
}

function parseInfo(line) {
  const m = {};
  const depth = /\bdepth (\d+)/.exec(line);
  const multipv = /\bmultipv (\d+)/.exec(line);
  const cp = /\bscore cp (-?\d+)/.exec(line);
  const mate = /\bscore mate (-?\d+)/.exec(line);
  const pv = /\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s*)+)/.exec(line);
  const nps = /\bnps (\d+)/.exec(line);
  if (!pv) return null;
  m.depth = depth ? Number(depth[1]) : 0;
  m.index = multipv ? Number(multipv[1]) : 1;
  m.cp = cp ? Number(cp[1]) : null;
  m.mate = mate ? Number(mate[1]) : null;
  m.pv = pv[1].trim().split(/\s+/);
  m.nps = nps ? Number(nps[1]) : null;
  m.bound = /\b(lowerbound|upperbound)\b/.test(line);
  return m;
}

function snapshot(final, bestmove) {
  const lines = [...pvs.values()].sort((a, b) => a.index - b.index);
  return {
    type: final ? 'engine-done' : 'engine-info',
    token: activeToken,
    fen: currentRequest ? currentRequest.fen : null,
    turn: currentRequest ? currentRequest.turn : null,
    bestmove: bestmove || (lines[0] ? lines[0].pv[0] : null),
    lines
  };
}

function onEngineLine(line) {
  if (!line) return;

  if (line === 'uciok') {
    send('isready');
    return;
  }
  if (line === 'readyok') {
    ready = true;
    post({ type: 'engine-ready' });
    if (queued) {
      const q = queued;
      queued = null;
      startSearch(q);
    }
    return;
  }

  if (line.startsWith('info ')) {
    if (!searching) return;
    const info = parseInfo(line);
    if (!info || info.bound) return;
    pvs.set(info.index, info);
    if (info.index === 1) post(snapshot(false));
    return;
  }

  if (line.startsWith('bestmove')) {
    searching = false;
    const best = /bestmove (\S+)/.exec(line);
    const move = best && best[1] !== '(none)' ? best[1] : null;
    if (queued) {
      const q = queued;
      queued = null;
      startSearch(q);
    } else {
      post(snapshot(true, move));
    }
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.target !== 'offscreen') return;

  if (msg.type === 'analyze') {
    currentRequest = {
      fen: msg.fen,
      turn: msg.turn,
      token: msg.token,
      tabId: msg.tabId,
      options: msg.options
    };
    boot()
      .then(() => requestAnalysis(currentRequest))
      .catch((err) => post({ type: 'engine-error', error: String(err.message || err) }));
    return;
  }

  if (msg.type === 'stop') {
    queued = null;
    if (searching) send('stop');
    return;
  }
});
