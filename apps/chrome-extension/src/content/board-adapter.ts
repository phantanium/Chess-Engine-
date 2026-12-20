import type { BoardOrientation } from '@repo/engine-core';

export interface BoardSnapshot {
  boardElement: HTMLElement;
  fen: string;
  orientation: BoardOrientation;
}

export type BoardGrid = (string | null)[][];

const INITIAL_BOARD_PLACEMENT =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

const FILES = 'abcdefgh';

const PIECE_MAP: Record<string, string> = {
  wp: 'P', wn: 'N', wb: 'B', wr: 'R', wq: 'Q', wk: 'K',
  bp: 'p', bn: 'n', bb: 'b', br: 'r', bq: 'q', bk: 'k',
  'white pawn': 'P', 'white knight': 'N', 'white bishop': 'B',
  'white rook': 'R', 'white queen': 'Q', 'white king': 'K',
  'black pawn': 'p', 'black knight': 'n', 'black bishop': 'b',
  'black rook': 'r', 'black queen': 'q', 'black king': 'k',
};

export function gridToFenBoard(grid: BoardGrid): string {
  return grid
    .map((row) => {
      let empty = 0;
      let out = '';
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += cell;
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join('/');
}

function isWhitePiece(piece: string | null): boolean {
  return piece !== null && piece === piece.toUpperCase();
}

function isBlackPiece(piece: string | null): boolean {
  return piece !== null && piece === piece.toLowerCase();
}

function squareName(rankIdx: number, fileIdx: number): string {
  return `${FILES[fileIdx]}${8 - rankIdx}`;
}

/**
 * Tracks chess game state (turn, castling rights, en passant, move counters)
 * across board DOM snapshots without requiring a heavy external dependency.
 */
export class FenStateTracker {
  private prevGrid: BoardGrid | null = null;
  private prevPlacement = '';
  private turn: 'w' | 'b' = 'w';
  private castling = { K: true, Q: true, k: true, q: true };
  private enPassant = '-';
  private halfmove = 0;
  private fullmove = 1;

  public reset(): void {
    this.prevGrid = null;
    this.prevPlacement = '';
    this.turn = 'w';
    this.castling = { K: true, Q: true, k: true, q: true };
    this.enPassant = '-';
    this.halfmove = 0;
    this.fullmove = 1;
  }

  public update(grid: BoardGrid, domMoveCountHint?: number | null): string {
    const placement = gridToFenBoard(grid);

    // Reset state when a fresh starting position is detected.
    if (placement === INITIAL_BOARD_PLACEMENT && this.prevPlacement !== INITIAL_BOARD_PLACEMENT) {
      this.reset();
      this.prevGrid = grid.map((r) => [...r]);
      this.prevPlacement = placement;
      return `${placement} w KQkq - 0 1`;
    }

    // First snapshot (possibly joining mid-game).
    if (!this.prevGrid) {
      this.updateCastlingFromOccupancy(grid);
      if (typeof domMoveCountHint === 'number' && domMoveCountHint >= 0) {
        this.turn = domMoveCountHint % 2 === 0 ? 'w' : 'b';
        this.fullmove = Math.floor(domMoveCountHint / 2) + 1;
      }
      this.prevGrid = grid.map((r) => [...r]);
      this.prevPlacement = placement;
      return this.formatFen(placement);
    }

    // Unchanged board placement.
    if (placement === this.prevPlacement) {
      return this.formatFen(placement);
    }

    // Diff previous vs current grid to detect which color moved, pawn pushes, and captures.
    const vacated: Array<{ r: number; f: number; piece: string }> = [];
    const occupied: Array<{ r: number; f: number; piece: string; prev: string | null }> = [];

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const before = this.prevGrid[r][f];
        const after = grid[r][f];
        if (before === after) continue;
        if (before && !after) {
          vacated.push({ r, f, piece: before });
        } else if (after) {
          occupied.push({ r, f, piece: after, prev: before });
        }
      }
    }

    const whiteMoved = occupied.some((c) => isWhitePiece(c.piece));
    const blackMoved = occupied.some((c) => isBlackPiece(c.piece));
    const captureOccurred = occupied.some((c) => c.prev !== null);
    const pawnMoved = vacated.some((c) => c.piece.toLowerCase() === 'p');

    let movedColor: 'w' | 'b' | null = null;
    if (whiteMoved && !blackMoved) movedColor = 'w';
    else if (blackMoved && !whiteMoved) movedColor = 'b';
    else if (typeof domMoveCountHint === 'number' && domMoveCountHint > 0) {
      // Ambiguous jump (e.g. multiple moves skipped / navigation)
      this.turn = domMoveCountHint % 2 === 0 ? 'w' : 'b';
      this.fullmove = Math.floor(domMoveCountHint / 2) + 1;
    }

    if (movedColor) {
      this.turn = movedColor === 'w' ? 'b' : 'w';
      if (movedColor === 'b') {
        this.fullmove += 1;
      }
      if (captureOccurred || pawnMoved) {
        this.halfmove = 0;
      } else {
        this.halfmove += 1;
      }
    }

    // Detect en passant target square on a clean 2-square pawn push.
    this.enPassant = '-';
    if (movedColor && vacated.length === 1 && occupied.length === 1) {
      const from = vacated[0];
      const to = occupied[0];
      if (from.piece === 'P' && to.piece === 'P' && from.f === to.f && from.r === 6 && to.r === 4) {
        this.enPassant = squareName(5, from.f);
      } else if (
        from.piece === 'p' &&
        to.piece === 'p' &&
        from.f === to.f &&
        from.r === 1 &&
        to.r === 3
      ) {
        this.enPassant = squareName(2, from.f);
      }
    }

    // Castling rights can only ever be lost during a game.
    this.updateCastlingFromOccupancy(grid);

    this.prevGrid = grid.map((r) => [...r]);
    this.prevPlacement = placement;
    return this.formatFen(placement);
  }

  private updateCastlingFromOccupancy(grid: BoardGrid): void {
    if (grid[7][4] !== 'K') {
      this.castling.K = false;
      this.castling.Q = false;
    }
    if (grid[7][7] !== 'R') this.castling.K = false;
    if (grid[7][0] !== 'R') this.castling.Q = false;

    if (grid[0][4] !== 'k') {
      this.castling.k = false;
      this.castling.q = false;
    }
    if (grid[0][7] !== 'r') this.castling.k = false;
    if (grid[0][0] !== 'r') this.castling.q = false;
  }

  private getCastlingString(): string {
    let out = '';
    if (this.castling.K) out += 'K';
    if (this.castling.Q) out += 'Q';
    if (this.castling.k) out += 'k';
    if (this.castling.q) out += 'q';
    return out || '-';
  }

  private formatFen(placement: string): string {
    return `${placement} ${this.turn} ${this.getCastlingString()} ${this.enPassant} ${this.halfmove} ${this.fullmove}`;
  }
}

const fenTracker = new FenStateTracker();

function detectDomMoveCount(site: 'chesscom' | 'lichess'): number | null {
  try {
    if (site === 'chesscom') {
      const nodes = document.querySelectorAll(
        'wc-simple-move-list .node, .move-list .node, [data-ply]',
      );
      if (nodes.length > 0) return nodes.length;
    } else {
      const nodes = document.querySelectorAll('l4x kwdb, rm6 kwdb');
      if (nodes.length > 0) return nodes.length;
    }
  } catch {
    // Ignore DOM query errors.
  }
  return null;
}

export function findBoardElement(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('wc-chess-board, .board') ??
    document.querySelector<HTMLElement>('cg-board')
  );
}

/**
 * Scrapes Chess.com or Lichess.org board DOM into a complete FEN string and orientation.
 */
export function scrapeBoardSnapshot(): BoardSnapshot | null {
  // 1. Chess.com
  const chessComBoard = document.querySelector<HTMLElement>('wc-chess-board, .board');
  if (chessComBoard) {
    const orientation: BoardOrientation = chessComBoard.classList.contains('flipped')
      ? 'black'
      : 'white';
    const grid: BoardGrid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const pieces = chessComBoard.querySelectorAll<HTMLElement>('.piece');
    pieces.forEach((el) => {
      const cls = el.className;
      const sqMatch = cls.match(/square-(\d)(\d)/);
      const pieceMatch = cls.match(/\b([wb][pnbrqk])\b/);
      if (sqMatch && pieceMatch) {
        const file = Number(sqMatch[1]) - 1;
        const rank = 8 - Number(sqMatch[2]);
        if (rank >= 0 && rank < 8 && file >= 0 && file < 8) {
          grid[rank][file] = PIECE_MAP[pieceMatch[1]] ?? null;
        }
      }
    });
    const moveHint = detectDomMoveCount('chesscom');
    return {
      boardElement: chessComBoard,
      fen: fenTracker.update(grid, moveHint),
      orientation,
    };
  }

  // 2. Lichess.org
  const lichessBoard = document.querySelector<HTMLElement>('cg-board');
  if (lichessBoard) {
    const wrap = lichessBoard.closest('.cg-wrap');
    const orientation: BoardOrientation = wrap?.classList.contains('orientation-black')
      ? 'black'
      : 'white';
    const rect = lichessBoard.getBoundingClientRect();
    const sqSize = rect.width / 8 || 1;
    const grid: BoardGrid = Array.from({ length: 8 }, () => Array(8).fill(null));

    const pieces = lichessBoard.querySelectorAll<HTMLElement>('piece');
    pieces.forEach((el) => {
      const style = el.style.transform;
      const match = style.match(/translate\(([\d.]+)px,\s*([\d.]+)px\)/);
      if (!match) return;
      const x = Number.parseFloat(match[1]);
      const y = Number.parseFloat(match[2]);
      const col = Math.round(x / sqSize);
      const row = Math.round(y / sqSize);

      const rank = orientation === 'white' ? row : 7 - row;
      const file = orientation === 'white' ? col : 7 - col;

      const color = el.classList.contains('white') ? 'white' : 'black';
      const role = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'].find((r) =>
        el.classList.contains(r),
      );
      if (role && rank >= 0 && rank < 8 && file >= 0 && file < 8) {
        grid[rank][file] = PIECE_MAP[`${color} ${role}`] ?? null;
      }
    });

    const moveHint = detectDomMoveCount('lichess');
    return {
      boardElement: lichessBoard,
      fen: fenTracker.update(grid, moveHint),
      orientation,
    };
  }

  return null;
}
