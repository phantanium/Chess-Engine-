let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL('offscreen.html');
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [offscreenUrl],
  });

  if (existingContexts.length > 0) {
    return;
  }

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Run Stockfish WASM Web Worker without page CSP restrictions.',
  });

  await creatingOffscreen;
  creatingOffscreen = null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'ANALYZE_FEN' || message?.type === 'UPDATE_OPTIONS') {
    if (message?.type === 'ANALYZE_FEN') {
      console.log('[Background] ANALYZE_FEN:', message.fen);
    }
    ensureOffscreenDocument()
      .then(() => {
        chrome.runtime.sendMessage({
          ...message,
          tabId: sender.tab?.id,
        });
        sendResponse({ ok: true });
      })
      .catch((err) => {
        console.error('[Background] Offscreen error:', err);
        sendResponse({ ok: false });
      });
    return true;
  }

  if (message?.type === 'ANALYSIS_UPDATE' && typeof message.tabId === 'number') {
    console.log('[Background] ANALYSIS_UPDATE:', message.update?.lines?.length, 'lines,', message.update?.latencyMs, 'ms');
    chrome.tabs.sendMessage(message.tabId, message).catch(() => {});
  }
});
