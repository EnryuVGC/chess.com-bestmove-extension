const OFFSCREEN_URL = 'offscreen.html';
let creating = null;

async function hasOffscreen() {
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
    });
    return contexts.length > 0;
  }
  return false;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (creating) return creating;
  creating = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_URL,
      reasons: ['WORKERS'],
      justification: 'Runs the Stockfish WebAssembly engine in a Web Worker.'
    })
    .catch((err) => {
      if (!String(err).includes('Only a single offscreen')) throw err;
    })
    .finally(() => {
      creating = null;
    });
  return creating;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.target === 'background') {
    const tabId = sender.tab && sender.tab.id;
    (async () => {
      try {
        await ensureOffscreen();
        chrome.runtime.sendMessage({ ...msg.payload, target: 'offscreen', tabId }).catch(() => {});
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (msg.target === 'tab-relay') {
    const { tabId, payload } = msg;
    if (typeof tabId === 'number') {
      chrome.tabs.sendMessage(tabId, { ...payload, target: 'content' }).catch(() => {});
    }
  }
});
