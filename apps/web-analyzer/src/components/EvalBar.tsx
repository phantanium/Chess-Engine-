import React from 'react';
import type { BoardOrientation, EngineScore } from '@repo/engine-core';

interface EvalBarProps {
  score: EngineScore | null;
  orientation: BoardOrientation;
}

export const EvalBar: React.FC<EvalBarProps> = ({ score, orientation }) => {
  let whitePercent = 50;
  let label = '0.0';

  if (score) {
    if (score.type === 'mate') {
      whitePercent = score.value > 0 ? 100 : 0;
      label = `M${Math.abs(score.value)}`;
    } else {
      const clampedCp = Math.max(-1000, Math.min(1000, score.value));
      whitePercent = 50 + (clampedCp / 1000) * 50;
      const pawns = (score.value / 100).toFixed(1);
      label = score.value > 0 ? `+${pawns}` : pawns;
    }
  }

  const topIsBlack = orientation === 'white';
  const topHeight = topIsBlack ? 100 - whitePercent : whitePercent;

  return (
    <div className="relative flex h-full w-8 flex-col overflow-hidden rounded-md border border-slate-700 bg-slate-900 select-none">
      <div
        className={`w-full transition-all duration-300 ${
          topIsBlack ? 'bg-slate-900' : 'bg-slate-100'
        }`}
        style={{ height: `${topHeight}%` }}
      />
      <div
        className={`w-full flex-1 transition-all duration-300 ${
          topIsBlack ? 'bg-slate-100' : 'bg-slate-900'
        }`}
      />
      <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[10px] font-bold text-amber-400 drop-shadow">
        {label}
      </span>
    </div>
  );
};
