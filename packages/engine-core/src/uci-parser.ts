import type { EngineScore, PvLine } from './types.js';

/**
 * Parses a single UCI `info` line into a PvLine if it contains depth, score, and pv.
 * Returns null for non-PV info lines (e.g. currmove, string, nodes-only).
 */
export function parseUciInfoLine(line: string): PvLine | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) {
    return null;
  }

  const tokens = trimmed.split(/\s+/);
  let depth: number | null = null;
  let multipv: 1 | 2 | 3 = 1;
  let score: EngineScore | null = null;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];

    if (token === 'depth' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[++i], 10);
      if (!Number.isNaN(parsed)) {
        depth = parsed;
      }
    } else if (token === 'multipv' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[++i], 10);
      if (parsed === 1 || parsed === 2 || parsed === 3) {
        multipv = parsed;
      } else {
        return null;
      }
    } else if (token === 'score' && i + 2 < tokens.length) {
      const scoreType = tokens[++i];
      const scoreVal = Number.parseInt(tokens[++i], 10);
      if ((scoreType === 'cp' || scoreType === 'mate') && !Number.isNaN(scoreVal)) {
        score = { type: scoreType, value: scoreVal };
      }
    } else if (token === 'pv') {
      pv = tokens.slice(i + 1).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
      break;
    }
  }

  if (depth === null || score === null || pv.length === 0) {
    return null;
  }

  return {
    multipv,
    depth,
    score,
    pv,
    bestMove: pv[0],
  };
}
