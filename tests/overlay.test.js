const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');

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
const near = (a, b, tol = 0.12) => Math.abs(a - b) <= tol;
const tick = () => new Promise((r) => setTimeout(r, 40));

function load() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    runScripts: 'outside-only'
  });
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'content/overlay.js'), 'utf8'));
  return dom.window;
}

function fakeBoard(win, flipped) {
  const board = win.document.createElement('div');
  board.className = 'board' + (flipped ? ' flipped' : '');
  board.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 400, right: 500, bottom: 450 });
  win.document.body.appendChild(board);
  return board;
}

function tipOf(svg, index = 0) {
  const polys = svg.querySelectorAll('polygon');
  const pts = polys[index].getAttribute('points').split(' ')[0].split(',');
  return { x: Number(pts[0]), y: Number(pts[1]) };
}

async function run() {
  {
    const win = load();
    const recorded = [];
    const UI = win.ChessCoachUI;
    UI.build(
      { onSetting: (k, v) => recorded.push([k, v]), onAnalyse: () => recorded.push(['analyse']), onStop: () => {} },
      { strength: 0, movetime: 1000, multipv: 3, auto: true, onlyMyTurn: true, arrows: true, panelPos: { left: 12, top: 34 } }
    );
    const host = win.document.getElementById('eclipse-chess-host');
    const root = host.shadowRoot;
    console.log('test 1: panel construction');
    check('host is attached with a shadow root', !!root);
    check('page CSS cannot reach in (all: initial on host)', /all: initial/.test(host.style.cssText));
    check('panel honours the stored position', root.querySelector('.panel').style.left === '12px');
    check('title rendered', root.querySelector('.title').textContent === 'Eclipse Chess');

    const select = root.querySelector('select');
    select.value = '1500';
    select.dispatchEvent(new win.Event('change'));
    check('strength change reported as a number', recorded.some(([k, v]) => k === 'strength' && v === 1500));

    const checkbox = root.querySelectorAll('.check input')[0];
    checkbox.checked = false;
    checkbox.dispatchEvent(new win.Event('change'));
    check('checkbox change reported', recorded.some(([k, v]) => k === 'auto' && v === false));

    root.querySelector('.btn.primary').dispatchEvent(new win.Event('click'));
    check('analyse button wired', recorded.some(([k]) => k === 'analyse'));

    UI.renderResult({ move: 'Nf3', eval: '+0.34', meta: 'depth 18', pv: 'Nf3 Nc6 Bb5' });
    check('best move rendered', root.querySelector('.move').textContent === 'Nf3');
    check('eval rendered', root.querySelector('.eval').textContent === '+0.34');

    UI.renderResult({ move: 'Qh5', eval: '-1.20', evalNegative: true, meta: '', pv: '', alts: [{ score: '-1.4', line: 'Nf3' }] });
    check('negative eval styled', root.querySelector('.eval').className.includes('neg'));
    check('alternative lines rendered', root.querySelectorAll('.alt').length === 1);
    check('alternatives get a heading', !!root.querySelector('.alt-head'));

    UI.renderResult({ move: 'Nf3', eval: '+0.3', meta: '', pv: '', alts: [] });
    check('no heading without alternatives', !root.querySelector('.alt-head'));
  }

  {
    const win = load();
    const UI = win.ChessCoachUI;
    UI.build({ onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} }, { strength: 0, movetime: 1000, multipv: 3, panelPos: null });
    const root = win.document.getElementById('eclipse-chess-host').shadowRoot;
    const bar = () => root.querySelector('.bar');
    const fill = () => root.querySelector('.bar-fill');
    console.log('test 1b: evaluation bar');

    check('starts idle at the middle', bar().className.includes('idle') && fill().style.width === '50%');

    UI.renderResult({ move: 'Nf3', eval: '+0.34', bar: 62, meta: '', pv: '' });
    check('tracks white\'s share', fill().style.width === '62%', fill().style.width);
    check('no longer idle', !bar().className.includes('idle'));

    UI.renderResult({ move: 'Qg7', eval: '#3', bar: 100, meta: '', pv: '' });
    check('a won position still shows a sliver of black', fill().style.width === '98%', fill().style.width);

    UI.renderResult({ move: 'Kh1', eval: '-#2', bar: 0, meta: '', pv: '' });
    check('and a lost one a sliver of white', fill().style.width === '2%', fill().style.width);

    UI.renderResult({ move: '—', eval: '', bar: null, meta: 'opponent to move', pv: '' });
    check('unknown score goes back to idle', bar().className.includes('idle') && fill().style.width === '50%');
  }

  {
    const win = load();
    const UI = win.ChessCoachUI;
    UI.build({ onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} }, { strength: 0, movetime: 1000, multipv: 3, panelPos: null });
    const root = win.document.getElementById('eclipse-chess-host').shadowRoot;
    const panel = root.querySelector('.panel');
    console.log('test 1c: status states');

    UI.setStatus('busy', 'thinking…');
    check('busy state set', panel.classList.contains('busy'));
    check('note shown', root.querySelector('.note').textContent === 'thinking…');

    UI.setStatus('ready', '');
    check('ready replaces busy', panel.classList.contains('ready') && !panel.classList.contains('busy'));

    UI.setStatus('error', 'engine failed');
    check('error replaces ready', panel.classList.contains('error') && !panel.classList.contains('ready'));

    UI.setStatus('', '');
    check('neutral clears them all', !/ready|busy|error/.test(panel.className));
  }

  {
    const win = load();
    const recorded = [];
    const UI = win.ChessCoachUI;
    UI.build(
      { onSetting: (k, v) => recorded.push([k, v]), onAnalyse: () => {}, onStop: () => {} },
      { strength: 0, movetime: 1000, multipv: 3, panelPos: null, panelSettingsOpen: false }
    );
    const root = win.document.getElementById('eclipse-chess-host').shadowRoot;
    const panel = root.querySelector('.panel');
    const gear = [...root.querySelectorAll('.iconbtn')].find((b) => b.title === 'Settings');
    console.log('test 1d: settings disclosure');

    check('closed by default', !panel.classList.contains('open'));
    gear.dispatchEvent(new win.Event('click'));
    check('gear opens the settings', panel.classList.contains('open'));
    check('gear marked active', gear.className.includes('on'));
    check('choice persisted', recorded.some(([k, v]) => k === 'panelSettingsOpen' && v === true));
    gear.dispatchEvent(new win.Event('click'));
    check('gear closes them again', !panel.classList.contains('open'));

    const win2 = load();
    win2.ChessCoachUI.build(
      { onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} },
      { strength: 0, movetime: 1000, multipv: 3, panelPos: null, panelSettingsOpen: true }
    );
    const panel2 = win2.document.getElementById('eclipse-chess-host').shadowRoot.querySelector('.panel');
    check('reopens in the remembered state', panel2.classList.contains('open'));
  }

  {
    const win = load();
    const recorded = [];
    const UI = win.ChessCoachUI;
    UI.build(
      { onSetting: (k, v) => recorded.push([k, v]), onAnalyse: () => {}, onStop: () => {} },
      { strength: 0, searchMode: 'time', movetime: 1000, depth: 18, multipv: 3, panelPos: null }
    );
    const root = win.document.getElementById('eclipse-chess-host').shadowRoot;
    const rowOf = (input) => input.closest('.row');
    const ranges = root.querySelectorAll('input[type=range]');
    const timeRow = rowOf(ranges[0]);
    const depthRow = rowOf(ranges[1]);
    const [segTime, segDepth] = root.querySelectorAll('.segbtn');
    console.log('test 1e: time / depth limit');

    check('time is the default limit', segTime.className.includes('on') && !segDepth.className.includes('on'));
    check('only the time slider is shown', timeRow.style.display !== 'none' && depthRow.style.display === 'none');
    check('depth slider carries the setting', ranges[1].value === '18');

    segDepth.dispatchEvent(new win.Event('click'));
    check('switching reports the mode', recorded.some(([k, v]) => k === 'searchMode' && v === 'depth'));
    check('depth replaces time', depthRow.style.display !== 'none' && timeRow.style.display === 'none');
    check('depth button active', segDepth.className.includes('on') && !segTime.className.includes('on'));

    ranges[1].value = '24';
    ranges[1].dispatchEvent(new win.Event('input'));
    check('label follows the slider', root.querySelectorAll('.val')[1].textContent === '24');
    ranges[1].dispatchEvent(new win.Event('change'));
    check('depth reported as a number', recorded.some(([k, v]) => k === 'depth' && v === 24));

    segTime.dispatchEvent(new win.Event('click'));
    check('and back to time', timeRow.style.display !== 'none' && depthRow.style.display === 'none');

    const win2 = load();
    win2.ChessCoachUI.build(
      { onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} },
      { strength: 0, searchMode: 'depth', movetime: 1000, depth: 22, multipv: 3, panelPos: null }
    );
    const root2 = win2.document.getElementById('eclipse-chess-host').shadowRoot;
    const [, segDepth2] = root2.querySelectorAll('.segbtn');
    check('remembered on rebuild', segDepth2.className.includes('on'));
  }

  {
    const win = load();
    const UI = win.ChessCoachUI;
    UI.build({ onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} }, { strength: 0, movetime: 1000, multipv: 3, panelPos: null });
    const board = fakeBoard(win, false);
    UI.attachBoard(board);
    UI.drawMoves([{ from: 'e2', to: 'e4', primary: true }], false);
    await tick();
    const svg = win.document.getElementById('eclipse-chess-host').shadowRoot.querySelector('.arrows');
    console.log('test 2: arrow geometry, white at the bottom');
    check('overlay tracks the board rect', svg.style.left === '100px' && svg.style.width === '400px');
    const tip = tipOf(svg);
    check('arrow points at e4 (4.5, 4.5)', near(tip.x, 4.5) && near(tip.y, 4.5), JSON.stringify(tip));
    const line = svg.querySelector('line');
    check('arrow starts from e2 side (x ~ 4.5)', near(Number(line.getAttribute('x1')), 4.5), line.getAttribute('x1'));
    check('arrow starts below its tip (y1 > y2)', Number(line.getAttribute('y1')) > Number(line.getAttribute('y2')));
    check('engine choice drawn in green', svg.querySelector('polygon').getAttribute('fill') === '#6fae2f');
  }

  {
    const win = load();
    const UI = win.ChessCoachUI;
    UI.build({ onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} }, { strength: 0, movetime: 1000, multipv: 3, panelPos: null });
    const board = fakeBoard(win, true);
    UI.attachBoard(board);
    UI.drawMoves([{ from: 'e2', to: 'e4', primary: true }], true);
    await tick();
    const svg = win.document.getElementById('eclipse-chess-host').shadowRoot.querySelector('.arrows');
    console.log('test 3: arrow geometry, flipped board');
    const tip = tipOf(svg);
    check('arrow points at e4 mirrored (3.5, 3.5)', near(tip.x, 3.5) && near(tip.y, 3.5), JSON.stringify(tip));
    const line = svg.querySelector('line');
    check('arrow starts from e2 mirrored (y1 < y2)', Number(line.getAttribute('y1')) < Number(line.getAttribute('y2')));
  }

  {
    const win = load();
    const UI = win.ChessCoachUI;
    UI.build({ onSetting: () => {}, onAnalyse: () => {}, onStop: () => {} }, { strength: 0, movetime: 1000, multipv: 3, panelPos: null });
    const board = fakeBoard(win, false);
    UI.attachBoard(board);
    UI.drawMoves(
      [
        { from: 'g1', to: 'f3', primary: true },
        { from: 'b1', to: 'c3', primary: false }
      ],
      false
    );
    await tick();
    const svg = win.document.getElementById('eclipse-chess-host').shadowRoot.querySelector('.arrows');
    console.log('test 4: alternatives');
    check('two arrows drawn', svg.querySelectorAll('g').length === 2);
    const fills = [...svg.querySelectorAll('polygon')].map((p) => p.getAttribute('fill'));
    check('alternative is blue', fills.includes('#4a90d9'));
    check('best move painted last', fills[fills.length - 1] === '#6fae2f');
    const widths = [...svg.querySelectorAll('line')].map((l) => Number(l.getAttribute('stroke-width')));
    check('alternative arrow is thinner', Math.min(...widths) < Math.max(...widths));

    UI.clearArrows();
    check('clearArrows empties the layer', svg.querySelectorAll('g').length === 0);

    board.remove();
    UI.syncArrows();
    await tick();
    check('overlay hides when the board is gone', svg.style.display === 'none');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

run().catch((err) => {
  console.error('harness error:', err);
  process.exit(1);
});
