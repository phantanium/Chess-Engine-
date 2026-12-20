import React from 'react';
import {
  buildArrowGeometry,
  type BoardOrientation,
  type PvLine,
} from '@repo/engine-core';

interface SvgArrowOverlayProps {
  lines: PvLine[];
  orientation: BoardOrientation;
  visibleCount?: 1 | 2 | 3;
}

export const SvgArrowOverlay: React.FC<SvgArrowOverlayProps> = ({
  lines,
  orientation,
  visibleCount = 3,
}) => {
  const arrows = lines
    .slice(0, visibleCount)
    .map((line) =>
      buildArrowGeometry(
        line.bestMove,
        line.multipv,
        line.probability ?? 0,
        orientation,
        800,
      ),
    )
    .filter((a): a is NonNullable<typeof a> => a !== null)
    // Render Rank #3 first, Rank #1 last so Rank #1 is always on top
    .reverse();

  return (
    <svg
      viewBox="0 0 800 800"
      className="pointer-events-none absolute inset-0 h-full w-full z-20"
      aria-hidden="true"
    >
      <defs>
        {(['1', '2', '3'] as const).map((rank) => {
          const color =
            rank === '1' ? '#2563EB' : rank === '2' ? '#F59E0B' : '#EF4444';
          return (
            <marker
              key={rank}
              id={`arrowhead-${rank}`}
              markerWidth="4"
              markerHeight="4"
              refX="2.5"
              refY="2"
              orient="auto"
            >
              <polygon points="0 0, 4 2, 0 4" fill={color} />
            </marker>
          );
        })}
      </defs>

      {arrows.map((arrow) => {
        const dx = arrow.to.x - arrow.from.x;
        const dy = arrow.to.y - arrow.from.y;
        const len = Math.hypot(dx, dy) || 1;
        // Shorten the line slightly so the arrowhead sits cleanly on the target square
        const shorten = 22;
        const x2 = arrow.to.x - (dx / len) * shorten;
        const y2 = arrow.to.y - (dy / len) * shorten;

        return (
          <g key={`${arrow.rank}-${arrow.move}`} opacity={arrow.rank === 1 ? 0.92 : 0.82}>
            <line
              x1={arrow.from.x}
              y1={arrow.from.y}
              x2={x2}
              y2={y2}
              stroke={arrow.color}
              strokeWidth={arrow.rank === 1 ? 14 : 11}
              strokeLinecap="round"
              markerEnd={`url(#arrowhead-${arrow.rank})`}
            />
            <g transform={`translate(${arrow.to.x}, ${arrow.to.y - 24})`}>
              <rect
                x="-24"
                y="-13"
                width="48"
                height="24"
                rx="12"
                fill={arrow.color}
                stroke="#0F172A"
                strokeWidth="2"
              />
              <text
                x="0"
                y="4"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="13"
                fontWeight="700"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
              >
                {arrow.probability}%
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
};
