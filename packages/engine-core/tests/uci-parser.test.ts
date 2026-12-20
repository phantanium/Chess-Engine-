import { describe, expect, it } from 'vitest';
import { parseUciInfoLine } from '../src/uci-parser.js';

describe('parseUciInfoLine', () => {
  it('parses standard multipv centipawn line', () => {
    const line =
      'info depth 18 seldepth 24 multipv 1 score cp 35 nodes 12345 nps 500000 pv e2e4 e7e5 g1f3';
    const parsed = parseUciInfoLine(line);
    expect(parsed).toEqual({
      multipv: 1,
      depth: 18,
      score: { type: 'cp', value: 35 },
      pv: ['e2e4', 'e7e5', 'g1f3'],
      bestMove: 'e2e4',
    });
  });

  it('parses negative mate score on multipv 2', () => {
    const line = 'info depth 12 multipv 2 score mate -3 pv d1h5 g7g6';
    const parsed = parseUciInfoLine(line);
    expect(parsed).toEqual({
      multipv: 2,
      depth: 12,
      score: { type: 'mate', value: -3 },
      pv: ['d1h5', 'g7g6'],
      bestMove: 'd1h5',
    });
  });

  it('returns null for currmove or non-info lines', () => {
    expect(parseUciInfoLine('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseUciInfoLine('bestmove e2e4 ponder e7e5')).toBeNull();
  });
});
