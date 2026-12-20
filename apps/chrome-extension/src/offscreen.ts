import { ChessEngineClient } from '@repo/engine-core';

let activeTabId: number | null = null;

const engine = new ChessEngineClient({
  mode: 'wasm',
  workerUrl: chrome.runtime.getURL('stockfish.js'),
});

engine.subscribe((update) => {
  if (activeTabId !== null) {
    chrome.runtime.sendMessage({
      type: 'ANALYSIS_UPDATE',
      tabId: activeTabId,
      update,
    });
  }
});

const readyPromise = engine.init().catch((err) => {
  console.error('[Offscreen] Engine init failed:', err);
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'ANALYZE_FEN') {
    if (typeof message.tabId === 'number') {
      activeTabId = message.tabId;
    }
    readyPromise.then(() => {
      engine.analyzeFen(message.fen);
    });
  } else if (message?.type === 'UPDATE_OPTIONS') {
    readyPromise.then(() => {
      engine.updateOptions(message.options);
    });
  }
});
