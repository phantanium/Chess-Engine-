import { ChessEngineClient, type AnalysisOptions } from '@repo/engine-core';

const ANALYSIS_TIMEOUT_MS = 5000;
const MAX_RESTART_ATTEMPTS = 3;

let activeTabId: number | null = null;
let lastRequestedFen: string | null = null;
let lastOptions: Partial<AnalysisOptions> | null = null;
let analysisTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
let restartAttempts = 0;
let restartPromise: Promise<void> | null = null;

const engine = new ChessEngineClient({
  mode: 'wasm',
  workerUrl: chrome.runtime.getURL('stockfish.js'),
  readyTimeoutMs: 15000,
});

function clearAnalysisTimeout(): void {
  if (analysisTimeoutTimer !== null) {
    clearTimeout(analysisTimeoutTimer);
    analysisTimeoutTimer = null;
  }
}

function sendErrorToActiveTab(message: string): void {
  if (activeTabId !== null) {
    chrome.runtime
      .sendMessage({
        type: 'ANALYSIS_ERROR',
        tabId: activeTabId,
        error: message,
      })
      .catch(() => {});
  }
}

function scheduleAnalysisTimeout(fen: string): void {
  clearAnalysisTimeout();
  analysisTimeoutTimer = setTimeout(() => {
    if (engine.currentState === 'analyzing' && lastRequestedFen === fen) {
      console.warn('[Offscreen] Analysis timeout, stopping and retrying...');
      engine.stop();
      sendErrorToActiveTab('Analysis timeout - retrying...');
      restartAndReanalyze(fen).catch(() => {});
    }
  }, ANALYSIS_TIMEOUT_MS);
}

async function restartAndReanalyze(fenToRetry?: string): Promise<void> {
  if (restartPromise) {
    await restartPromise;
    return;
  }

  if (restartAttempts >= MAX_RESTART_ATTEMPTS) {
    sendErrorToActiveTab('Engine crashed repeatedly');
    return;
  }

  restartAttempts += 1;
  const backoffMs = 1000 * restartAttempts;
  sendErrorToActiveTab(`Restarting engine (${restartAttempts}/${MAX_RESTART_ATTEMPTS})...`);

  restartPromise = (async () => {
    await new Promise((resolve) => setTimeout(resolve, backoffMs));
    await engine.restart();
    if (lastOptions) {
      engine.updateOptions(lastOptions);
    }
    restartAttempts = 0;
    const fen = fenToRetry ?? lastRequestedFen;
    if (fen) {
      engine.analyzeFen(fen);
      scheduleAnalysisTimeout(fen);
    }
  })()
    .catch((err) => {
      console.error('[Offscreen] Engine restart failed:', err);
      sendErrorToActiveTab('Engine restart failed');
    })
    .finally(() => {
      restartPromise = null;
    });

  await restartPromise;
}

engine.subscribe((update) => {
  if (update.isFinal || update.lines.length > 0) {
    clearAnalysisTimeout();
  }
  restartAttempts = 0;
  if (activeTabId !== null) {
    chrome.runtime
      .sendMessage({
        type: 'ANALYSIS_UPDATE',
        tabId: activeTabId,
        update,
      })
      .catch(() => {});
  }
});

engine.onError((err) => {
  clearAnalysisTimeout();
  console.error('[Offscreen] Engine error:', err);
  sendErrorToActiveTab(`Engine error: ${err.message}`);
  void restartAndReanalyze();
});

let readyPromise: Promise<void> = engine.init().catch((err) => {
  console.error('[Offscreen] Engine init failed:', err);
  sendErrorToActiveTab('Engine init failed - retrying...');
});

async function ensureEngineReady(): Promise<void> {
  await readyPromise;
  if (!engine.ready || engine.currentState === 'error') {
    readyPromise = restartAndReanalyze();
    await readyPromise;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'OFFSCREEN_PING' || message?.type === 'HEARTBEAT') {
    sendResponse({ ok: true, state: engine.currentState, ready: engine.ready });
    return false;
  }

  if (message?.type === 'ANALYZE_FEN') {
    if (typeof message.tabId === 'number') {
      activeTabId = message.tabId;
    }
    const fen = String(message.fen ?? '');
    if (!fen) {
      sendResponse({ ok: false, error: 'Missing FEN' });
      return false;
    }
    lastRequestedFen = fen;

    ensureEngineReady()
      .then(() => {
        if (!engine.ready) {
          sendErrorToActiveTab('Engine not ready');
          return;
        }
        engine.analyzeFen(fen);
        scheduleAnalysisTimeout(fen);
      })
      .catch((err) => {
        console.error('[Offscreen] ANALYZE_FEN failed:', err);
        sendErrorToActiveTab('Analyze failed');
      });
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'STOP_ANALYSIS') {
    clearAnalysisTimeout();
    lastRequestedFen = null;
    engine.stop();
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'UPDATE_OPTIONS') {
    lastOptions = { ...(lastOptions ?? {}), ...(message.options ?? {}) };
    ensureEngineReady()
      .then(() => {
        engine.updateOptions(message.options);
      })
      .catch((err) => {
        console.error('[Offscreen] UPDATE_OPTIONS failed:', err);
      });
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
