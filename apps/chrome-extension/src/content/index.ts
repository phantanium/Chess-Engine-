import {
  DEFAULT_ANALYSIS_OPTIONS,
  type AnalysisOptions,
  type AnalysisUpdate,
  type BoardOrientation,
} from '@repo/engine-core';
import { findBoardElement, scrapeBoardSnapshot } from './board-adapter';
import { SvgBoardOverlay } from './overlay';
import { FloatingHud } from './hud';

const ANIMATION_DEBOUNCE_MS = 180;

function isUserTurn(fen: string, orientation: BoardOrientation): boolean {
  const activeColor = fen.split(' ')[1];
  if (activeColor !== 'w' && activeColor !== 'b') {
    return true;
  }
  return (orientation === 'white' && activeColor === 'w') ||
    (orientation === 'black' && activeColor === 'b');
}

function startWithBoard(initialBoard: HTMLElement): void {
  let options: AnalysisOptions = { ...DEFAULT_ANALYSIS_OPTIONS };
  let lastFen = '';
  let debounceTimer: number | null = null;
  let currentBoard: HTMLElement = initialBoard;

  const overlay = new SvgBoardOverlay(initialBoard);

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
      if (!snap) return;
      if (!overlay.isAttachedTo(snap.boardElement)) {
        rebindBoard(snap.boardElement);
      }
      // Never draw arrows on the opponent's turn or for a stale FEN.
      if (!isUserTurn(snap.fen, snap.orientation) || update.fen !== lastFen) {
        return;
      }
      overlay.render(update.lines, snap.orientation, options.multiPv);
      hud.setLatency(update.latencyMs);
      hud.setStatus(`Active (${update.lines.length} PV)`);
    } else if (message?.type === 'ANALYSIS_ERROR') {
      hud.setStatus(String(message.error ?? 'Engine error'));
    }
  });

  const triggerEvaluation = () => {
    const snap = scrapeBoardSnapshot();
    if (!snap) {
      return;
    }
    if (!overlay.isAttachedTo(snap.boardElement)) {
      rebindBoard(snap.boardElement);
    }
    if (!isUserTurn(snap.fen, snap.orientation)) {
      if (snap.fen !== lastFen) {
        lastFen = snap.fen;
        overlay.clear();
        hud.setStatus("Opponent's turn");
        chrome.runtime.sendMessage({ type: 'STOP_ANALYSIS' }).catch(() => {});
      }
      return;
    }
    if (snap.fen === lastFen) {
      return;
    }
    lastFen = snap.fen;
    hud.setStatus('Sending FEN...');
    chrome.runtime.sendMessage(
      {
        type: 'ANALYZE_FEN',
        fen: snap.fen,
      },
      (resp) => {
        if (chrome.runtime.lastError) {
          hud.setStatus(`Err: ${chrome.runtime.lastError.message}`);
        } else if (resp?.ok) {
          hud.setStatus('Analyzing...');
        } else if (resp?.error) {
          hud.setStatus(`Err: ${resp.error}`);
        }
      },
    );
  };

  // Observe the board for structural piece moves and class/style position updates,
  // while explicitly ignoring mutations produced by our own SVG arrow overlay.
  const boardObserver = new MutationObserver((mutations) => {
    const hasRelevantMutation = mutations.some((mutation) => {
      if (overlay.containsNode(mutation.target)) {
        return false;
      }
      if (mutation.type === 'childList') {
        const added = Array.from(mutation.addedNodes);
        const removed = Array.from(mutation.removedNodes);
        const allOurs =
          added.length + removed.length > 0 &&
          added.every((n) => overlay.containsNode(n)) &&
          removed.every((n) => overlay.containsNode(n));
        if (allOurs) return false;
      }
      return true;
    });

    if (!hasRelevantMutation) {
      return;
    }

    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(triggerEvaluation, ANIMATION_DEBOUNCE_MS);
  });

  const observeBoard = (board: HTMLElement) => {
    boardObserver.disconnect();
    // Keep class/style observation because Chess.com updates `.square-XY` classes
    // and Lichess updates `style="transform: translate(...)"` on piece moves.
    boardObserver.observe(board, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
  };

  const rebindBoard = (nextBoard: HTMLElement) => {
    currentBoard = nextBoard;
    overlay.attach(nextBoard);
    observeBoard(nextBoard);
  };

  observeBoard(currentBoard);
  triggerEvaluation();

  // Watch for React/SPA re-renders replacing the board element or detaching the SVG.
  const lifecycleObserver = new MutationObserver(() => {
    const activeBoard = findBoardElement();
    if (!activeBoard) return;
    if (activeBoard !== currentBoard || !overlay.isAttachedTo(activeBoard)) {
      rebindBoard(activeBoard);
      lastFen = '';
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(triggerEvaluation, ANIMATION_DEBOUNCE_MS);
    }
  });

  lifecycleObserver.observe(document.body, {
    childList: true,
    subtree: true,
  });

  window.addEventListener('beforeunload', () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    boardObserver.disconnect();
    lifecycleObserver.disconnect();
    overlay.destroy();
    hud.destroy();
  });
}

function bootstrap(): void {
  const initialBoard = findBoardElement();
  if (initialBoard) {
    startWithBoard(initialBoard);
    return;
  }

  // SPA fallback: wait for Chess.com/Lichess to mount the board element.
  const mountObserver = new MutationObserver(() => {
    const board = findBoardElement();
    if (board) {
      mountObserver.disconnect();
      startWithBoard(board);
    }
  });
  mountObserver.observe(document.body, {
    childList: true,
    subtree: true,
  });
}

bootstrap();
