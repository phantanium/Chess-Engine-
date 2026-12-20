import {
  app,
  BrowserWindow,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  screen,
} from 'electron';
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import * as path from 'path';
import { Chess } from 'chess.js';

interface BoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let selectorWindow: BrowserWindow | null = null;
let boardRect: BoardRect = { x: 200, y: 150, width: 560, height: 560 };

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 450,
    height: 720,
    title: 'Chess Analysis Overlay',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
    if (selectorWindow && !selectorWindow.isDestroyed()) {
      selectorWindow.close();
    }
    app.quit();
  });
}

function createOverlayWindow(): void {
  overlayWindow = new BrowserWindow({
    x: boardRect.x,
    y: boardRect.y,
    width: boardRect.width,
    height: boardRect.height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    resizable: false,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.loadFile(path.join(__dirname, '../renderer/overlay.html'));
}

function openRegionSelector(): void {
  if (selectorWindow && !selectorWindow.isDestroyed()) {
    selectorWindow.focus();
    return;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.bounds;

  selectorWindow = new BrowserWindow({
    x: 0,
    y: 0,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  selectorWindow.setAlwaysOnTop(true, 'screen-saver');
  selectorWindow.loadFile(path.join(__dirname, '../renderer/selector.html'));

  selectorWindow.on('closed', () => {
    selectorWindow = null;
  });
}

app.whenReady().then(() => {
  createMainWindow();
  createOverlayWindow();

  globalShortcut.register('CommandOrControl+Shift+A', () => {
    mainWindow?.webContents.send('trigger-capture');
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

ipcMain.handle('get-board-rect', () => boardRect);

ipcMain.on('open-region-selector', () => {
  openRegionSelector();
});

ipcMain.on('region-selected', (_event, rect: BoardRect) => {
  if (rect.width >= 80 && rect.height >= 80) {
    boardRect = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };

    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setBounds(boardRect);
    }
    mainWindow?.webContents.send('board-rect-updated', boardRect);
  }
  if (selectorWindow && !selectorWindow.isDestroyed()) {
    selectorWindow.close();
  }
});

ipcMain.on('cancel-region-selector', () => {
  if (selectorWindow && !selectorWindow.isDestroyed()) {
    selectorWindow.close();
  }
});

ipcMain.on('update-overlay-arrows', (_event, payload: unknown) => {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('render-arrows', payload);
  }
});

ipcMain.on('toggle-overlay', (_event, visible: boolean) => {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  if (visible) {
    overlayWindow.showInactive();
  } else {
    overlayWindow.hide();
  }
});

ipcMain.handle('capture-board-screen', async () => {
  const primaryDisplay = screen.getPrimaryDisplay();
  const scaleFactor = primaryDisplay.scaleFactor || 1;
  const { width, height } = primaryDisplay.bounds;

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * scaleFactor),
      height: Math.round(height * scaleFactor),
    },
  });

  if (sources.length === 0) {
    return null;
  }

  const cropped = sources[0].thumbnail.crop({
    x: Math.round(boardRect.x * scaleFactor),
    y: Math.round(boardRect.y * scaleFactor),
    width: Math.round(boardRect.width * scaleFactor),
    height: Math.round(boardRect.height * scaleFactor),
  });

  return {
    dataUrl: cropped.toDataURL(),
    rect: boardRect,
  };
});

// --- Chess Game State & Move Detection ---
let chess = new Chess();

function getBoardOccupancy(game: Chess, orientation: 'white' | 'black'): boolean[][] {
  const board = game.board(); // 8x8, [0][0] is a8
  const occ: boolean[][] = Array.from({ length: 8 }, () => Array(8).fill(false));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      const screenR = orientation === 'black' ? 7 - r : r;
      const screenC = orientation === 'black' ? 7 - c : c;
      occ[screenR][screenC] = piece !== null;
    }
  }
  return occ;
}

function countGridMatches(a: boolean[][], b: boolean[][]): number {
  let matches = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (a[r][c] === b[r][c]) matches++;
    }
  }
  return matches;
}

ipcMain.handle('get-fen', () => chess.fen());

ipcMain.handle('reset-game', () => {
  chess = new Chess();
  return chess.fen();
});

ipcMain.handle('set-fen', (_event, fen: string) => {
  try {
    chess = new Chess(fen);
    return { ok: true, fen: chess.fen() };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

ipcMain.handle(
  'detect-move',
  (_event, occ: boolean[][], orientation: 'white' | 'black') => {
    const currentOcc = getBoardOccupancy(chess, orientation);
    const currentMatches = countGridMatches(occ, currentOcc);
    if (currentMatches === 64) {
      return { moved: false, fen: chess.fen() };
    }

    const legalMoves = chess.moves({ verbose: true });
    let bestMove: { san: string; uci: string } | null = null;
    let bestScore = -1;

    for (const m of legalMoves) {
      const testGame = new Chess(chess.fen());
      testGame.move(m);
      const nextOcc = getBoardOccupancy(testGame, orientation);
      const score = countGridMatches(occ, nextOcc);
      if (score > bestScore) {
        bestScore = score;
        bestMove = {
          san: m.san,
          uci: m.from + m.to + (m.promotion || ''),
        };
      }
    }

    // Require high confidence (>= 62/64 squares matching) and better than current
    if (bestMove && bestScore >= 62 && bestScore > currentMatches) {
      chess.move(bestMove.san);
      return {
        moved: true,
        fen: chess.fen(),
        lastMoveSan: bestMove.san,
        lastMoveUci: bestMove.uci,
        confidence: bestScore,
      };
    }

    return { moved: false, fen: chess.fen(), confidence: currentMatches };
  }
);

// --- Stockfish Engine ---
let sfProc: ChildProcessWithoutNullStreams | null = null;

function ensureStockfish(): ChildProcessWithoutNullStreams {
  if (sfProc && !sfProc.killed) return sfProc;
  const sfPath = require.resolve('stockfish/bin/stockfish-19-lite-single.js');
  sfProc = spawn(process.execPath, [sfPath], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  sfProc.stdin.write('uci\n');
  sfProc.stdin.write('isready\n');
  return sfProc;
}

interface AnalyzedMove {
  uci: string;
  evalText: string;
  multipv: number;
}

ipcMain.handle(
  'analyze-fen',
  async (_event, fen: string, depth: number, multiPv: number): Promise<AnalyzedMove[]> => {
    const proc = ensureStockfish();
    const clampedPv = Math.max(1, Math.min(5, multiPv || 2));
    const clampedDepth = Math.max(6, Math.min(20, depth || 12));

    return new Promise((resolve) => {
      const results = new Map<number, AnalyzedMove>();
      let buffer = '';

      const onData = (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('info ') && line.includes(' pv ')) {
            const pvMatch = line.match(/\bmultipv (\d+)/);
            const pvIdx = pvMatch ? parseInt(pvMatch[1], 10) : 1;
            const movesMatch = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
            if (!movesMatch) continue;

            let evalText = '';
            const mateMatch = line.match(/\bscore mate (-?\d+)/);
            const cpMatch = line.match(/\bscore cp (-?\d+)/);
            if (mateMatch) {
              const m = parseInt(mateMatch[1], 10);
              evalText = (m > 0 ? '#' : '-#') + Math.abs(m);
            } else if (cpMatch) {
              const cp = parseInt(cpMatch[1], 10) / 100;
              evalText = (cp >= 0 ? '+' : '') + cp.toFixed(2);
            }

            results.set(pvIdx, {
              uci: movesMatch[1],
              evalText,
              multipv: pvIdx,
            });
          } else if (line.startsWith('bestmove ')) {
            proc.stdout.off('data', onData);
            const sorted = Array.from(results.values()).sort(
              (a, b) => a.multipv - b.multipv
            );
            resolve(sorted);
          }
        }
      };

      proc.stdout.on('data', onData);
      proc.stdin.write(`stop\n`);
      proc.stdin.write(`setoption name MultiPV value ${clampedPv}\n`);
      proc.stdin.write(`position fen ${fen}\n`);
      proc.stdin.write(`go depth ${clampedDepth}\n`);
    });
  }
);
