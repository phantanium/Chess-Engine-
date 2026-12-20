const HEARTBEAT_INTERVAL_MS = 20000;
const OFFSCREEN_READY_ATTEMPTS = 10;
const OFFSCREEN_READY_DELAY_MS = 100;

let creatingOffscreen: Promise<void> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

async function waitForOffscreenReady(): Promise<void> {
  for (let i = 0; i < OFFSCREEN_READY_ATTEMPTS; i++) {
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'OFFSCREEN_PING' });
      if (resp?.ok) {
        return;
      }
    } catch {
      // Offscreen listener may not be registered yet.
    }
    await new Promise((resolve) => setTimeout(resolve, OFFSCREEN_READY_DELAY_MS));
  }
}

function startHeartbeat(): void {
  if (heartbeatTimer !== null) return;
  heartbeatTimer = setInterval(async () => {
    try {
      const offscreenUrl = chrome.runtime.getURL('offscreen.html');
      const existingContexts = await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        documentUrls: [offscreenUrl],
      });
      if (existingContexts.length === 0) {
        stopHeartbeat();
        return;
      }
      await chrome.runtime.sendMessage({ type: 'HEARTBEAT' });
    } catch {
      // Ignore transient ping errors; next ANALYZE_FEN will recreate if needed.
    }
  }, HEARTBEAT_INTERVAL_MS);
}

function stopHeartbeat(): void {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL('offscreen.html');
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [offscreenUrl],
  });

  if (existingContexts.length > 0) {
    startHeartbeat();
    return;
  }

  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: 'offscreen.html',
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification:
          'Run Stockfish WASM Web Worker without page CSP restrictions.',
      })
      .finally(() => {
        creatingOffscreen = null;
      });
  }

  await creatingOffscreen;
  await waitForOffscreenReady();
  startHeartbeat();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (
    message?.type === 'ANALYZE_FEN' ||
    message?.type === 'UPDATE_OPTIONS' ||
    message?.type === 'STOP_ANALYSIS'
  ) {
    if (message?.type === 'ANALYZE_FEN') {
      console.log('[Background] ANALYZE_FEN:', message.fen);
    }
    ensureOffscreenDocument()
      .then(() => {
        return chrome.runtime.sendMessage({
          ...message,
          tabId: sender.tab?.id,
        });
      })
      .then(() => {
        sendResponse({ ok: true });
      })
      .catch((err) => {
        console.error('[Background] Offscreen error:', err);
        sendResponse({ ok: false, error: String(err) });
      });
    return true;
  }

  if (
    (message?.type === 'ANALYSIS_UPDATE' || message?.type === 'ANALYSIS_ERROR') &&
    typeof message.tabId === 'number'
  ) {
    if (message.type === 'ANALYSIS_UPDATE') {
      console.log(
        '[Background] ANALYSIS_UPDATE:',
        message.update?.lines?.length,
        'lines,',
        message.update?.latencyMs,
        'ms',
      );
    }
    chrome.tabs.sendMessage(message.tabId, message).catch(() => {});
  }

  return false;
});
