import { RANK_COLORS, type BoardOrientation } from './types.js';

export interface Point2D {
  x: number;
  y: number;
}

export interface ArrowGeometry {
  from: Point2D;
  to: Point2D;
  color: string;
  rank: 1 | 2 | 3;
  probability: number;
  move: string;
}

/**
 * Converts an algebraic square (e.g. "e2") to center coordinates within a 0..boardSize SVG viewBox.
 */
export function squareToPoint(
  square: string,
  orientation: BoardOrientation,
  boardSize: number = 800,
): Point2D {
  const fileChar = square.charCodeAt(0) - 97; // 'a' = 0 .. 'h' = 7
  const rankChar = Number.parseInt(square[1], 10) - 1; // '1' = 0 .. '8' = 7
  const sqSize = boardSize / 8;

  const col = orientation === 'white' ? fileChar : 7 - fileChar;
  const row = orientation === 'white' ? 7 - rankChar : rankChar;

  return {
    x: (col + 0.5) * sqSize,
    y: (row + 0.5) * sqSize,
  };
}

/**
 * Builds SVG arrow geometry from a UCI move (e.g. "e2e4") and rank.
 */
export function buildArrowGeometry(
  move: string,
  rank: 1 | 2 | 3,
  probability: number,
  orientation: BoardOrientation,
  boardSize: number = 800,
): ArrowGeometry | null {
  if (move.length < 4) {
    return null;
  }
  const fromSq = move.slice(0, 2);
  const toSq = move.slice(2, 4);

  return {
    from: squareToPoint(fromSq, orientation, boardSize),
    to: squareToPoint(toSq, orientation, boardSize),
    color: RANK_COLORS[rank],
    rank,
    probability,
    move,
  };
}
