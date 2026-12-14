const CCUI = {};
window.ChessCoachUI = CCUI;

const STYLE = `
:host {
  all: initial;
  display: block;
  --bg: #262522;
  --bg2: #2f2e2a;
  --border: #3d3b37;
  --text: #ecebe8;
  --muted: #a09d96;
  --faint: #75726c;
  --green: #8fbf5a;
  --red: #e07a6e;
  --amber: #d9a441;
  --font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483000; }
.arrows { position: absolute; overflow: visible; }

.panel {
  position: absolute; pointer-events: auto; width: 260px;
  font: 13px/1.4 var(--font);
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: 0 4px 14px rgba(0,0,0,.35);
  user-select: none; overflow: hidden;
}

.head {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 6px 6px 10px;
  border-bottom: 1px solid var(--border);
  cursor: grab;
}
.head.dragging { cursor: grabbing; }

.mark {
  width: 7px; height: 7px; border-radius: 50%; flex: none;
  background: var(--faint);
}
.ready .mark { background: var(--green); }
.busy .mark { background: var(--amber); }
.error .mark { background: var(--red); }

.title { flex: 1; min-width: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
.iconbtn {
  all: unset; cursor: pointer; color: var(--faint);
  width: 22px; height: 22px; flex: none;
  display: flex; align-items: center; justify-content: center;
  border-radius: 4px;
}
.iconbtn svg { width: 12px; height: 12px; stroke: currentColor; fill: none; stroke-width: 1.6; stroke-linecap: round; }
.iconbtn:hover { color: var(--text); background: var(--bg2); }
.iconbtn.on { color: var(--text); }
.iconbtn:focus-visible { outline: 1px solid var(--muted); }

.body { padding: 10px; }
.bar { height: 4px; border-radius: 2px; background: #151513; overflow: hidden; }
.bar-fill { height: 100%; width: 50%; background: #e8e6e1; transition: width .25s; }
.bar.idle { opacity: .4; }

.hero { display: flex; align-items: baseline; gap: 8px; margin-top: 8px; }
.move {
  font-size: 22px; font-weight: 600; line-height: 1.15;
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.eval { font-size: 14px; font-weight: 600; color: var(--green); font-variant-numeric: tabular-nums; }
.eval.neg { color: var(--red); }
.eval:empty { display: none; }
.meta { font-size: 11px; color: var(--faint); font-variant-numeric: tabular-nums; }
.pv { margin-top: 6px; font-size: 12px; color: var(--muted); word-break: break-word; }
.pv:empty { display: none; }

.alts { margin-top: 8px; }
.alts:empty { display: none; }
.alt-head { font-size: 11px; color: var(--faint); margin-bottom: 2px; }
.alt { display: flex; gap: 8px; font-size: 12px; color: var(--muted); padding: 1px 0; }
.alt .s { flex: none; min-width: 38px; color: var(--faint); font-variant-numeric: tabular-nums; }
.alt span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ctl {
  margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);
  display: grid; gap: 8px;
}
.panel:not(.open) .ctl { display: none; }
.row { display: flex; align-items: center; gap: 8px; }
.row label.k { font-size: 12px; color: var(--muted); width: 64px; flex: none; }
select, input[type=range] { flex: 1; min-width: 0; }
select {
  background: var(--bg2); color: var(--text);
  border: 1px solid var(--border); border-radius: 4px;
  padding: 3px 4px; font: 12px var(--font);
}
input[type=range] { accent-color: var(--green); margin: 0; }
.val { font-size: 12px; color: var(--muted); width: 40px; flex: none; text-align: right; font-variant-numeric: tabular-nums; }
.seg { display: flex; flex: 1; border: 1px solid var(--border); border-radius: 4px; overflow: hidden; }
.segbtn {
  all: unset; flex: 1; text-align: center; cursor: pointer;
  padding: 2px 0; font: 12px var(--font); color: var(--muted);
}
.segbtn + .segbtn { border-left: 1px solid var(--border); }
.segbtn.on { background: var(--bg2); color: var(--text); }
.checks { display: grid; gap: 4px; }
.check { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); cursor: pointer; }
.check input { accent-color: var(--green); margin: 0; }
.actions { display: flex; gap: 6px; }
.btn {
  all: unset; flex: 1; text-align: center; cursor: pointer;
  padding: 5px 0; border-radius: 4px; font: 12px var(--font);
  background: var(--bg2); border: 1px solid var(--border); color: var(--text);
}
.btn:hover { border-color: var(--faint); }
.btn.primary { background: #4e6b2e; border-color: #5d7f37; }
.btn.primary:hover { background: #587834; }
.btn:focus-visible, .segbtn:focus-visible { outline: 1px solid var(--muted); }
.note { font-size: 11px; color: var(--faint); margin-top: 6px; }
.note:empty { display: none; }

.collapsed .body { display: none; }
.collapsed .head { border-bottom: 0; }
`;

let host = null;
let root = null;
let els = {};
let boardEl = null;
let rafPending = false;

function h(tag, attrs = {}, children = []) {
  const el = document.createElementNS(
    ['svg', 'g', 'line', 'polygon', 'path', 'circle'].includes(tag)
      ? 'http://www.w3.org/2000/svg'
      : 'http://www.w3.org/1999/xhtml',
    tag
  );
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const c of [].concat(children)) el.appendChild(c);
  return el;
}

CCUI.build = function build(handlers, settings) {
  if (host) return els;

  host = document.createElement('div');
  host.id = 'eclipse-chess-host';
  host.style.cssText =
    'all: initial; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none;';
  root = host.attachShadow({ mode: 'open' });
  root.appendChild(h('style', { text: STYLE }));

  const arrows = h('svg', {
    class: 'arrows',
    viewBox: '0 0 8 8',
    preserveAspectRatio: 'none'
  });

  const mark = h('div', { class: 'mark' });
  const move = h('div', { class: 'move', text: '—' });
  const evalEl = h('div', { class: 'eval', text: '' });
  const meta = h('div', { class: 'meta', text: '' });
  const pv = h('div', { class: 'pv', text: '' });
  const alts = h('div', { class: 'alts' });
  const barFill = h('div', { class: 'bar-fill', style: 'width: 50%' });
  const bar = h('div', { class: 'bar idle' }, [barFill]);

  const strength = h('select', {});
  for (const opt of CCUI.STRENGTH_PRESETS) {
    strength.appendChild(h('option', { value: String(opt.value), text: opt.label }));
  }
  strength.value = String(settings.strength);
  strength.addEventListener('change', () => handlers.onSetting('strength', Number(strength.value)));

  const time = h('input', {
    type: 'range',
    min: '200',
    max: '4000',
    step: '100',
    value: String(settings.movetime)
  });
  const timeVal = h('div', { class: 'val', text: fmtTime(settings.movetime) });
  time.addEventListener('input', () => {
    timeVal.textContent = fmtTime(Number(time.value));
  });
  time.addEventListener('change', () => handlers.onSetting('movetime', Number(time.value)));

  const depth = h('input', {
    type: 'range',
    min: '6',
    max: '30',
    step: '1',
    value: String(settings.depth)
  });
  const depthVal = h('div', { class: 'val', text: String(settings.depth) });
  depth.addEventListener('input', () => {
    depthVal.textContent = depth.value;
  });
  depth.addEventListener('change', () => handlers.onSetting('depth', Number(depth.value)));

  const timeRow = h('div', { class: 'row' }, [
    h('label', { class: 'k', text: 'Time' }), time, timeVal
  ]);
  const depthRow = h('div', { class: 'row' }, [
    h('label', { class: 'k', text: 'Depth' }), depth, depthVal
  ]);

  const segTime = h('button', { class: 'segbtn', text: 'Time' });
  const segDepth = h('button', { class: 'segbtn', text: 'Depth' });
  const applyMode = (mode) => {
    const byDepth = mode === 'depth';
    segTime.className = 'segbtn' + (byDepth ? '' : ' on');
    segDepth.className = 'segbtn' + (byDepth ? ' on' : '');
    timeRow.style.display = byDepth ? 'none' : '';
    depthRow.style.display = byDepth ? '' : 'none';
  };
  segTime.addEventListener('click', () => {
    applyMode('time');
    handlers.onSetting('searchMode', 'time');
  });
  segDepth.addEventListener('click', () => {
    applyMode('depth');
    handlers.onSetting('searchMode', 'depth');
  });
  applyMode(settings.searchMode);

  const limitRow = h('div', { class: 'row' }, [
    h('label', { class: 'k', text: 'Limit by' }),
    h('div', { class: 'seg' }, [segTime, segDepth])
  ]);

  const mkCheck = (key, label) => {
    const input = h('input', { type: 'checkbox' });
    input.checked = !!settings[key];
    input.addEventListener('change', () => handlers.onSetting(key, input.checked));
    return { wrap: h('label', { class: 'check' }, [input, h('span', { text: label })]), input };
  };

  const auto = mkCheck('auto', 'Analyse automatically');
  const myTurn = mkCheck('onlyMyTurn', 'Only on my move');
  const showArrows = mkCheck('arrows', 'Show arrows');

  const analyseBtn = h('button', { class: 'btn primary', text: 'Analyse', onclick: handlers.onAnalyse });
  const stopBtn = h('button', { class: 'btn', text: 'Stop', onclick: handlers.onStop });

  const body = h('div', { class: 'body' }, [
    bar,
    h('div', { class: 'hero' }, [move, evalEl]),
    meta,
    pv,
    alts,
    h('div', { class: 'ctl' }, [
      h('div', { class: 'row' }, [h('label', { class: 'k', text: 'Strength' }), strength]),
      limitRow,
      timeRow,
      depthRow,
      h('div', { class: 'checks' }, [auto.wrap, myTurn.wrap, showArrows.wrap]),
      h('div', { class: 'actions' }, [analyseBtn, stopBtn])
    ]),
    h('div', { class: 'note' })
  ]);

  const gear = h('button', {
    class: 'iconbtn' + (settings.panelSettingsOpen ? ' on' : ''),
    title: 'Settings',
    onclick: () => {
      const open = panel.classList.toggle('open');
      gear.className = 'iconbtn' + (open ? ' on' : '');
      handlers.onSetting('panelSettingsOpen', open);
    }
  }, [icon('M2 4h8M2 8h8', [[4, 4], [8, 8]])]);

  const head = h('div', { class: 'head' }, [
    mark,
    h('div', { class: 'title', text: 'Eclipse Chess' }),
    gear,
    h('button', {
      class: 'iconbtn',
      title: 'Collapse',
      onclick: () => panel.classList.toggle('collapsed')
    }, [icon('M3 6h6')]),
    h('button', {
      class: 'iconbtn',
      title: 'Hide',
      onclick: () => handlers.onSetting('enabled', false)
    }, [icon('M3 3l6 6M9 3l-6 6')])
  ]);

  const panel = h('div', { class: 'panel' + (settings.panelSettingsOpen ? ' open' : '') }, [
    head,
    body
  ]);
  const layer = h('div', { class: 'layer' }, [arrows, panel]);
  root.appendChild(layer);
  (document.body || document.documentElement).appendChild(host);

  makeDraggable(panel, head, settings.panelPos, (pos) => handlers.onSetting('panelPos', pos));
  placePanel(panel, settings.panelPos);

  els = {
    host, panel, arrows, mark, move, eval: evalEl, meta, pv, alts, bar, barFill,
    note: body.querySelector('.note'),
    checks: { auto: auto.input, onlyMyTurn: myTurn.input, arrows: showArrows.input },
    strength, time, timeVal, depth, depthVal, applyMode
  };

  window.addEventListener('scroll', CCUI.syncArrows, { passive: true });
  window.addEventListener('resize', CCUI.syncArrows, { passive: true });
  return els;
};

function icon(d, dots = []) {
  const svg = h('svg', { viewBox: '0 0 12 12' }, [h('path', { d })]);
  for (const [cx, cy] of dots) {
    svg.appendChild(h('circle', { cx: String(cx), cy: String(cy), r: '1.4', fill: 'currentColor' }));
  }
  return svg;
}

CCUI.STRENGTH_PRESETS = [
  { label: 'Full strength', value: 0 },
  { label: 'Elo 1320', value: 1320 },
  { label: 'Elo 1500', value: 1500 },
  { label: 'Elo 1700', value: 1700 },
  { label: 'Elo 1900', value: 1900 },
  { label: 'Elo 2200', value: 2200 },
  { label: 'Elo 2500', value: 2500 },
  { label: 'Elo 2800', value: 2800 }
];

function fmtTime(ms) {
  return ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms';
}

function placePanel(panel, pos) {
  const p = pos || {};
  panel.style.left = (typeof p.left === 'number' ? p.left : window.innerWidth - 280) + 'px';
  panel.style.top = (typeof p.top === 'number' ? p.top : 96) + 'px';
}

function makeDraggable(panel, handle, pos, onDrop) {
  let startX = 0;
  let startY = 0;
  let baseLeft = 0;
  let baseTop = 0;

  const move = (e) => {
    const left = Math.min(Math.max(0, baseLeft + e.clientX - startX), window.innerWidth - 60);
    const top = Math.min(Math.max(0, baseTop + e.clientY - startY), window.innerHeight - 40);
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
  };
  const up = () => {
    handle.classList.remove('dragging');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    onDrop({ left: parseFloat(panel.style.left), top: parseFloat(panel.style.top) });
  };
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('iconbtn')) return;
    startX = e.clientX;
    startY = e.clientY;
    baseLeft = parseFloat(panel.style.left) || 0;
    baseTop = parseFloat(panel.style.top) || 0;
    handle.classList.add('dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

CCUI.setVisible = function setVisible(visible) {
  if (host) host.style.display = visible ? '' : 'none';
};

CCUI.isVisible = function isVisible() {
  return !!host && host.style.display !== 'none';
};

CCUI.attachBoard = function attachBoard(board) {
  boardEl = board;
  CCUI.syncArrows();
};

CCUI.syncArrows = function syncArrows() {
  if (!els.arrows || rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    if (!boardEl || !boardEl.isConnected) {
      els.arrows.style.display = 'none';
      return;
    }
    const r = boardEl.getBoundingClientRect();
    if (!r.width) {
      els.arrows.style.display = 'none';
      return;
    }
    els.arrows.style.display = '';
    els.arrows.style.left = r.left + 'px';
    els.arrows.style.top = r.top + 'px';
    els.arrows.style.width = r.width + 'px';
    els.arrows.style.height = r.height + 'px';
  });
};

function centre(square, flipped) {
  const file = 'abcdefgh'.indexOf(square[0]) + 1;
  const rank = Number(square[1]);
  return {
    x: flipped ? 8 - (file - 0.5) : file - 0.5,
    y: flipped ? rank - 0.5 : 8 - (rank - 0.5)
  };
}

function arrow(from, to, flipped, color, width, opacity) {
  const a = centre(from, flipped);
  const b = centre(to, flipped);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const head = width * 2.6;
  const halfW = width * 1.5;
  const tipX = b.x - ux * width * 0.4;
  const tipY = b.y - uy * width * 0.4;
  const baseX = tipX - ux * head;
  const baseY = tipY - uy * head;
  const g = h('g', { opacity: String(opacity) });
  g.appendChild(
    h('line', {
      x1: String(a.x + ux * width * 1.6),
      y1: String(a.y + uy * width * 1.6),
      x2: String(baseX),
      y2: String(baseY),
      stroke: color,
      'stroke-width': String(width),
      'stroke-linecap': 'butt'
    })
  );
  g.appendChild(
    h('polygon', {
      points: [
        `${tipX},${tipY}`,
        `${baseX - uy * halfW},${baseY + ux * halfW}`,
        `${baseX + uy * halfW},${baseY - ux * halfW}`
      ].join(' '),
      fill: color
    })
  );
  return g;
}

CCUI.drawMoves = function drawMoves(moves, flipped) {
  if (!els.arrows) return;
  els.arrows.textContent = '';
  CCUI.syncArrows();
  const ordered = [...moves].reverse();
  for (const m of ordered) {
    if (!m || !m.from || !m.to) continue;
    const primary = m.primary;
    els.arrows.appendChild(
      arrow(m.from, m.to, flipped, primary ? '#6fae2f' : '#4a90d9', primary ? 0.17 : 0.1, primary ? 0.92 : 0.6)
    );
  }
};

CCUI.clearArrows = function clearArrows() {
  if (els.arrows) els.arrows.textContent = '';
};

CCUI.setStatus = function setStatus(state, note) {
  if (!els.panel) return;
  for (const name of ['ready', 'busy', 'error']) {
    els.panel.classList.toggle(name, name === state);
  }
  if (note !== undefined) els.note.textContent = note;
};

CCUI.renderResult = function renderResult(view) {
  if (!els.move) return;
  els.move.textContent = view.move || '—';
  els.eval.textContent = view.eval || '';
  els.eval.className = 'eval' + (view.evalNegative ? ' neg' : '');
  els.meta.textContent = view.meta || '';
  els.pv.textContent = view.pv || '';

  const known = typeof view.bar === 'number';
  els.bar.className = 'bar' + (known ? '' : ' idle');
  els.barFill.style.width = (known ? Math.max(2, Math.min(98, view.bar)) : 50) + '%';

  els.alts.textContent = '';
  const alts = view.alts || [];
  if (alts.length) els.alts.appendChild(h('div', { class: 'alt-head', text: 'Other lines' }));
  for (const alt of alts) {
    els.alts.appendChild(
      h('div', { class: 'alt' }, [h('span', { class: 's', text: alt.score }), h('span', { text: alt.line })])
    );
  }
};

CCUI.syncSettings = function syncSettings(settings) {
  if (!els.strength) return;
  els.strength.value = String(settings.strength);
  els.time.value = String(settings.movetime);
  els.timeVal.textContent = fmtTime(settings.movetime);
  els.depth.value = String(settings.depth);
  els.depthVal.textContent = String(settings.depth);
  els.applyMode(settings.searchMode);
  for (const [key, input] of Object.entries(els.checks)) input.checked = !!settings[key];
};
