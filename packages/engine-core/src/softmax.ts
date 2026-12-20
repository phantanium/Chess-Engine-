import type { EngineScore, PvLine } from './types.js';

/**
 * Normalizes a centipawn or mate score into a continuous centipawn-equivalent value.
 * Mate scores are mapped to +/-10000cp, penalized by mate distance so faster mates rank higher.
 */
export function normalizeScoreToCp(score: EngineScore): number {
  if (score.type === 'cp') {
    return score.value;
  }
  const mateDistance = Math.abs(score.value);
  const clampedDistance = Math.min(mateDistance, 50);
  if (score.value > 0) {
    return 10000 - clampedDistance * 100;
  }
  if (score.value < 0) {
    return -10000 + clampedDistance * 100;
  }
  // mate 0 (already mated)
  return -10000;
}

/**
 * Applies numerically stable Softmax over candidate PV lines and returns
 * integer percentages that sum to exactly 100%.
 */
export function applySoftmaxProbabilities(
  lines: PvLine[],
  temperature: number = 100,
): PvLine[] {
  if (lines.length === 0) {
    return [];
  }

  const safeTemp = Math.max(1, temperature);
  const cpScores = lines.map((line) => normalizeScoreToCp(line.score));
  const maxCp = Math.max(...cpScores);

  const weights = cpScores.map((cp) => Math.exp((cp - maxCp) / safeTemp));
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);

  const rawPercentages = weights.map((w) => (w / sumWeights) * 100);
  const rounded = rawPercentages.map((p) => Math.floor(p));
  let remainder = 100 - rounded.reduce((acc, p) => acc + p, 0);

  // Distribute remainder to candidates with largest fractional parts
  const fractionalOrder = rawPercentages
    .map((p, idx) => ({ idx, frac: p - Math.floor(p) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < fractionalOrder.length && remainder > 0; i++) {
    rounded[fractionalOrder[i].idx] += 1;
    remainder -= 1;
  }

  return lines.map((line, idx) => ({
    ...line,
    probability: rounded[idx],
  }));
}
