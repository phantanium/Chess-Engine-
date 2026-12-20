import type { BoardOrientation } from '@repo/engine-core';

export interface BoardSnapshot {
  boardElement: HTMLElement;
  fen: string;
  orientation: BoardOrientation;
}

const PIECE_MAP: Record<string, string> = {
  wp: 'P', wn: 'N', wb: 'B', wr: 'R', wq: 'Q', wk: 'K',
  bp: 'p', bn: 'n', bb: 'b', br: 'r', bq: 'q', bk: 'k',
  'white pawn': 'P', 'white knight': 'N', 'white bishop': 'B',
  'white rook': 'R', 'white queen': 'Q', 'white king': 'K',
  'black pawn': 'p', 'black knight': 'n', 'black bishop': 'b',
  'black rook': 'r', 'black queen': 'q', 'black king': 'k',
};

function gridToFenBoard(grid: (string | null)[][]): string {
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

/**
 * Scrapes Chess.com or Lichess.org board DOM into a FEN string and orientation.
 */
export function scrapeBoardSnapshot(): BoardSnapshot | null {
  // 1. Chess.com
  const chessComBoard = document.querySelector<HTMLElement>('wc-chess-board, .board');
  if (chessComBoard) {
    const orientation: BoardOrientation = chessComBoard.classList.contains('flipped')
      ? 'black'
      : 'white';
    const grid: (string | null)[][] = Array.from({ length: 8 }, () =>
      Array(8).fill(null),
    );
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
    return {
      boardElement: chessComBoard,
      fen: `${gridToFenBoard(grid)} w KQkq - 0 1`,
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
    const grid: (string | null)[][] = Array.from({ length: 8 }, () =>
      Array(8).fill(null),
    );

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

    return {
      boardElement: lichessBoard,
      fen: `${gridToFenBoard(grid)} w KQkq - 0 1`,
      orientation,
    };
  }

  return null;
}
