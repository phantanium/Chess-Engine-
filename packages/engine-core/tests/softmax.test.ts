import { describe, expect, it } from 'vitest';
import { applySoftmaxProbabilities, normalizeScoreToCp } from '../src/softmax.js';
import type { PvLine } from '../src/types.js';

describe('softmax probability converter', () => {
  const sampleLines: PvLine[] = [
    { multipv: 1, depth: 15, score: { type: 'cp', value: 120 }, pv: ['e2e4'], bestMove: 'e2e4' },
    { multipv: 2, depth: 15, score: { type: 'cp', value: 40 }, pv: ['d2d4'], bestMove: 'd2d4' },
    { multipv: 3, depth: 15, score: { type: 'cp', value: -10 }, pv: ['c2c4'], bestMove: 'c2c4' },
  ];

  it('sums to exactly 100% and preserves rank order', () => {
    const res = applySoftmaxProbabilities(sampleLines, 100);
    const total = res.reduce((sum, l) => sum + (l.probability ?? 0), 0);
    expect(total).toBe(100);
    expect(res[0].probability!).toBeGreaterThan(res[1].probability!);
    expect(res[1].probability!).toBeGreaterThan(res[2].probability!);
  });

  it('sharpens distribution with lower temperature', () => {
    const sharp = applySoftmaxProbabilities(sampleLines, 25);
    const flat = applySoftmaxProbabilities(sampleLines, 300);
    expect(sharp[0].probability!).toBeGreaterThan(flat[0].probability!);
  });

  it('normalizes mate scores without NaN or Infinity', () => {
    expect(normalizeScoreToCp({ type: 'mate', value: 1 })).toBe(9900);
    expect(normalizeScoreToCp({ type: 'mate', value: -2 })).toBe(-9800);

    const mateLines: PvLine[] = [
      { multipv: 1, depth: 15, score: { type: 'mate', value: 2 }, pv: ['d1h5'], bestMove: 'd1h5' },
      { multipv: 2, depth: 15, score: { type: 'cp', value: 200 }, pv: ['e2e4'], bestMove: 'e2e4' },
      { multipv: 3, depth: 15, score: { type: 'mate', value: -1 }, pv: ['a2a3'], bestMove: 'a2a3' },
    ];
    const res = applySoftmaxProbabilities(mateLines, 100);
    const total = res.reduce((sum, l) => sum + (l.probability ?? 0), 0);
    expect(total).toBe(100);
    expect(res[0].probability).toBe(100);
  });
});
