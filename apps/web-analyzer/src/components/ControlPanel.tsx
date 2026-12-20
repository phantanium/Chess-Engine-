import React, { useState } from 'react';
import {
  RANK_COLORS,
  type AnalysisOptions,
  type EngineTransportMode,
  type PvLine,
} from '@repo/engine-core';

interface ControlPanelProps {
  fen: string;
  options: AnalysisOptions;
  lines: PvLine[];
  latencyMs: number;
  transportMode: EngineTransportMode;
  showArrows: boolean;
  onLoadFen: (fen: string) => void;
  onLoadPgn: (pgn: string) => void;
  onFlipBoard: () => void;
  onResetBoard: () => void;
  onUpdateOptions: (partial: Partial<AnalysisOptions>) => void;
  onToggleArrows: () => void;
  onChangeTransport: (mode: EngineTransportMode) => void;
}

const BULLET_PRESETS = [50, 100, 250, 500] as const;

export const ControlPanel: React.FC<ControlPanelProps> = ({
  fen,
  options,
  lines,
  latencyMs,
  transportMode,
  showArrows,
  onLoadFen,
  onLoadPgn,
  onFlipBoard,
  onResetBoard,
  onUpdateOptions,
  onToggleArrows,
  onChangeTransport,
}) => {
  const [fenInput, setFenInput] = useState(fen);
  const [pgnInput, setPgnInput] = useState('');

  return (
    <div className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-100">Multi-PV Engine</h2>
        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-mono text-emerald-400">
          {latencyMs} ms
        </span>
      </div>

      {/* Transport & Overlay Toggles */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={onToggleArrows}
          className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
            showArrows
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Overlay: {showArrows ? 'ON' : 'OFF'}
        </button>
        <button
          onClick={() =>
            onChangeTransport(transportMode === 'wasm' ? 'websocket' : 'wasm')
          }
          className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
        >
          Engine: {transportMode === 'wasm' ? 'WASM' : 'WS :8765'}
        </button>
      </div>

      {/* Bullet Presets */}
      <div>
        <label className="mb-1.5 block text-xs font-medium text-slate-400">
          Ultra-Low Latency (Movetime)
        </label>
        <div className="grid grid-cols-4 gap-2">
          {BULLET_PRESETS.map((ms) => (
            <button
              key={ms}
              onClick={() => onUpdateOptions({ movetimeMs: ms })}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                options.movetimeMs === ms
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {ms}ms
            </button>
          ))}
        </div>
      </div>

      {/* Sliders: Max Depth & Softmax Temperature */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="mb-1 flex justify-between text-xs text-slate-400">
            <span>Max Depth</span>
            <span className="font-mono text-slate-200">{options.maxDepth}</span>
          </label>
          <input
            type="range"
            min={10}
            max={22}
            value={options.maxDepth}
            onChange={(e) =>
              onUpdateOptions({ maxDepth: Number(e.target.value) })
            }
            className="w-full accent-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 flex justify-between text-xs text-slate-400">
            <span>Softmax Temp (T)</span>
            <span className="font-mono text-slate-200">{options.temperature}</span>
          </label>
          <input
            type="range"
            min={20}
            max={300}
            step={10}
            value={options.temperature}
            onChange={(e) =>
              onUpdateOptions({ temperature: Number(e.target.value) })
            }
            className="w-full accent-amber-500"
          />
        </div>
      </div>

      {/* Multi-PV Count & Continuous Analysis */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-400">Arrows:</span>
          {([1, 2, 3] as const).map((n) => (
            <button
              key={n}
              onClick={() => onUpdateOptions({ multiPv: n })}
              className={`h-7 w-7 rounded text-xs font-bold ${
                options.multiPv === n
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={options.continuous}
            onChange={(e) => onUpdateOptions({ continuous: e.target.checked })}
            className="accent-emerald-500"
          />
          Bidirectional
        </label>
      </div>

      {/* PV Lines List */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-slate-400">
          Top Candidate Moves
        </span>
        {lines.length === 0 ? (
          <div className="rounded-lg bg-slate-800/60 p-3 text-xs text-slate-500">
            Waiting for engine analysis...
          </div>
        ) : (
          lines.map((line) => (
            <div
              key={line.multipv}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: RANK_COLORS[line.multipv] }}
                />
                <span className="font-mono font-bold text-slate-100">
                  {line.bestMove}
                </span>
                <span className="text-slate-400">
                  {line.score.type === 'mate'
                    ? `M${line.score.value}`
                    : `${(line.score.value / 100).toFixed(2)}`}
                </span>
              </div>
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono font-semibold text-slate-200">
                {line.probability ?? 0}%
              </span>
            </div>
          ))
        )}
      </div>

      {/* Board Controls & FEN/PGN */}
      <div className="flex gap-2">
        <button
          onClick={onFlipBoard}
          className="flex-1 rounded-lg bg-slate-800 py-2 text-xs font-semibold hover:bg-slate-700"
        >
          Flip Board
        </button>
        <button
          onClick={onResetBoard}
          className="flex-1 rounded-lg bg-slate-800 py-2 text-xs font-semibold hover:bg-slate-700"
        >
          Reset
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={fenInput}
          onChange={(e) => setFenInput(e.target.value)}
          placeholder="Paste FEN..."
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        />
        <button
          onClick={() => onLoadFen(fenInput)}
          className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-600"
        >
          Load FEN
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={pgnInput}
          onChange={(e) => setPgnInput(e.target.value)}
          placeholder="Paste PGN..."
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        />
        <button
          onClick={() => onLoadPgn(pgnInput)}
          className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-600"
        >
          Load PGN
        </button>
      </div>
    </div>
  );
};
