const DEFAULTS = {
  enabled: true,
  auto: true,
  onlyMyTurn: true,
  arrows: true,
  strength: 0,
  searchMode: 'time',
  movetime: 1000,
  depth: 18,
  multipv: 3
};

const PRESETS = [
  { label: 'Full strength', value: 0 },
  { label: 'Elo 1320', value: 1320 },
  { label: 'Elo 1500', value: 1500 },
  { label: 'Elo 1700', value: 1700 },
  { label: 'Elo 1900', value: 1900 },
  { label: 'Elo 2200', value: 2200 },
  { label: 'Elo 2500', value: 2500 },
  { label: 'Elo 2800', value: 2800 }
];

const $ = (id) => document.getElementById(id);
const fmtTime = (ms) => (ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms');

async function init() {
  for (const p of PRESETS) {
    const opt = document.createElement('option');
    opt.value = String(p.value);
    opt.textContent = p.label;
    $('strength').appendChild(opt);
  }

  const settings = await chrome.storage.sync.get(DEFAULTS);
  for (const key of ['enabled', 'auto', 'onlyMyTurn', 'arrows']) {
    $(key).checked = !!settings[key];
    $(key).addEventListener('change', () => chrome.storage.sync.set({ [key]: $(key).checked }));
  }

  $('strength').value = String(settings.strength);
  $('strength').addEventListener('change', () =>
    chrome.storage.sync.set({ strength: Number($('strength').value) })
  );

  const bindRange = (id, label, format) => {
    $(id).value = String(settings[id]);
    $(label).textContent = format(settings[id]);
    $(id).addEventListener('input', () => ($(label).textContent = format(Number($(id).value))));
    $(id).addEventListener('change', () => chrome.storage.sync.set({ [id]: Number($(id).value) }));
  };
  bindRange('movetime', 'movetimeVal', fmtTime);
  bindRange('depth', 'depthVal', (n) => `${n}`);
  bindRange('multipv', 'multipvVal', (n) => `${n}`);

  const showLimit = (mode) => {
    $('timeRow').style.display = mode === 'depth' ? 'none' : '';
    $('depthRow').style.display = mode === 'depth' ? '' : 'none';
  };
  $('searchMode').value = settings.searchMode;
  showLimit(settings.searchMode);
  $('searchMode').addEventListener('change', () => {
    showLimit($('searchMode').value);
    chrome.storage.sync.set({ searchMode: $('searchMode').value });
  });

  $('analyse').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { target: 'content', type: 'analyse-now' }).catch(() => {});
    }
    window.close();
  });

  try {
    const cfg = await (await fetch(chrome.runtime.getURL('engine/engine.json'))).json();
    $('engineNote').textContent = `${cfg.name}, Alt+A to analyse`;
  } catch {
    $('engineNote').textContent = 'Engine files missing, see README.';
  }
}

init();
