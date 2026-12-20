import {
  DEFAULT_ANALYSIS_OPTIONS,
  type AnalysisOptions,
  type AnalysisUpdate,
} from '@repo/engine-core';
import { scrapeBoardSnapshot } from './board-adapter';
import { SvgBoardOverlay } from './overlay';
import { FloatingHud } from './hud';

function bootstrap(): void {
  const initial = scrapeBoardSnapshot();
  if (!initial) {
    return;
  }

  let options: AnalysisOptions = { ...DEFAULT_ANALYSIS_OPTIONS };
  let lastFen = '';
  let debounceTimer: number | null = null;

  const overlay = new SvgBoardOverlay(initial.boardElement);

  const hud = new FloatingHud(options, {
    onToggleOverlay: (enabled) => overlay.setVisible(enabled),
    onUpdateOptions: (partial) => {
      options = { ...options, ...partial };
      chrome.runtime.sendMessage({
        type: 'UPDATE_OPTIONS',
        options: partial,
      });
    },
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'ANALYSIS_UPDATE' && message.update) {
      const update = message.update as AnalysisUpdate;
      const snap = scrapeBoardSnapshot();
      const orientation = snap?.orientation ?? initial.orientation;
      overlay.render(update.lines, orientation, options.multiPv);
      hud.setLatency(update.latencyMs);
      hud.setStatus(`Active (${update.lines.length} PV)`);
    }
  });

  const triggerEvaluation = () => {
    const snap = scrapeBoardSnapshot();
    if (!snap || snap.fen === lastFen) {
      return;
    }
    lastFen = snap.fen;
    hud.setStatus(`Sending FEN...`);
    chrome.runtime.sendMessage(
      {
        type: 'ANALYZE_FEN',
        fen: snap.fen,
      },
      (resp) => {
        if (chrome.runtime.lastError) {
          hud.setStatus(`Err: ${chrome.runtime.lastError.message}`);
        } else if (resp?.ok) {
          hud.setStatus(`Analyzing...`);
        }
      },
    );
  };

  triggerEvaluation();

  // Debounced MutationObserver to avoid redundant computation during piece animations
  const observer = new MutationObserver(() => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(triggerEvaluation, 60);
  });

  observer.observe(initial.boardElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style'],
  });

  window.addEventListener('beforeunload', () => {
    observer.disconnect();
    overlay.destroy();
    hud.destroy();
  });
}

bootstrap();
