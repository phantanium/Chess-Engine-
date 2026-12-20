import React, { useEffect, useRef } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { BoardOrientation, PvLine } from '@repo/engine-core';
import { SvgArrowOverlay } from './SvgArrowOverlay';

interface AnalysisBoardProps {
  fen: string;
  orientation: BoardOrientation;
  lines: PvLine[];
  showArrows: boolean;
  visibleArrows: 1 | 2 | 3;
  onMove: (newFen: string) => void;
}

function getLegalDests(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  const moves = chess.moves({ verbose: true });
  for (const m of moves) {
    const from = m.from as Key;
    const to = m.to as Key;
    const existing = dests.get(from) ?? [];
    existing.push(to);
    dests.set(from, existing);
  }
  return dests;
}

export const AnalysisBoard: React.FC<AnalysisBoardProps> = ({
  fen,
  orientation,
  lines,
  showArrows,
  visibleArrows,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);

  useEffect(() => {
    if (!boardRef.current) return;
    const chess = new Chess(fen);
    const turnColor = chess.turn() === 'w' ? 'white' : 'black';

    const api = Chessground(boardRef.current, {
      fen,
      orientation,
      turnColor,
      movable: {
        free: false,
        color: 'both',
        dests: getLegalDests(chess),
      },
      events: {
        move: (orig: Key, dest: Key) => {
          const current = new Chess(fen);
          try {
            current.move({
              from: orig as Square,
              to: dest as Square,
              promotion: 'q',
            });
            onMove(current.fen());
          } catch {
            // Invalid move ignored
          }
        },
      },
    });

    cgRef.current = api;
    return () => {
      api.destroy();
      cgRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cgRef.current) return;
    const chess = new Chess(fen);
    const turnColor = chess.turn() === 'w' ? 'white' : 'black';

    cgRef.current.set({
      fen,
      orientation,
      turnColor,
      movable: {
        color: 'both',
        dests: getLegalDests(chess),
      },
    });
  }, [fen, orientation]);

  return (
    <div className="relative aspect-square w-full max-w-[600px] select-none">
      <div ref={boardRef} className="h-full w-full rounded-lg overflow-hidden shadow-2xl" />
      {showArrows && (
        <SvgArrowOverlay
          lines={lines}
          orientation={orientation}
          visibleCount={visibleArrows}
        />
      )}
    </div>
  );
};
