import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChessEngineClient,
  DEFAULT_ANALYSIS_OPTIONS,
  type AnalysisOptions,
  type BoardOrientation,
  type EngineTransportMode,
  type PvLine,
} from '@repo/engine-core';
import { AnalysisBoard } from './components/AnalysisBoard';
import { ControlPanel } from './components/ControlPanel';
import { EvalBar } from './components/EvalBar';

const INITIAL_FEN = new Chess().fen();

export function App() {
  const [fen, setFen] = useState(INITIAL_FEN);
  const [orientation, setOrientation] = useState<BoardOrientation>('white');
  const [options, setOptions] = useState<AnalysisOptions>(
    DEFAULT_ANALYSIS_OPTIONS,
  );
  const [lines, setLines] = useState<PvLine[]>([]);
  const [latencyMs, setLatencyMs] = useState(0);
  const [showArrows, setShowArrows] = useState(true);
  const [transportMode, setTransportMode] =
    useState<EngineTransportMode>('wasm');

  const engineRef = useRef<ChessEngineClient | null>(null);

  useEffect(() => {
    const client = new ChessEngineClient({
      mode: transportMode,
      workerUrl: '/stockfish.js',
      wsUrl: 'ws://localhost:8765',
    });

    const unsub = client.subscribe((update) => {
      setLines(update.lines);
      setLatencyMs(update.latencyMs);
    });

    client
      .init()
      .then(() => {
        client.analyzeFen(fen);
      })
      .catch((err) => {
        console.warn('[App] Engine init warning:', err);
      });

    engineRef.current = client;
    return () => {
      unsub();
      client.destroy();
      engineRef.current = null;
    };
  }, [transportMode]);

  useEffect(() => {
    engineRef.current?.analyzeFen(fen);
  }, [fen]);

  const handleUpdateOptions = useCallback((partial: Partial<AnalysisOptions>) => {
    setOptions((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.updateOptions(partial);
      return next;
    });
  }, []);

  const handleLoadFen = useCallback((rawFen: string) => {
    try {
      const c = new Chess(rawFen.trim());
      setFen(c.fen());
    } catch {
      alert('Invalid FEN string');
    }
  }, []);

  const handleLoadPgn = useCallback((rawPgn: string) => {
    try {
      const c = new Chess();
      c.loadPgn(rawPgn.trim());
      setFen(c.fen());
    } catch {
      alert('Invalid PGN');
    }
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <header className="mx-auto mb-6 max-w-6xl">
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Real-Time Chess Analysis &amp; Multi-PV Suite
        </h1>
        <p className="text-sm text-slate-400">
          Stockfish WASM / WS Bridge • Multi-PV = 3 • Softmax Probability Overlay
        </p>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col items-start justify-center gap-6 lg:flex-row">
        <div className="flex h-[600px] w-full max-w-[650px] items-stretch gap-3">
          <EvalBar
            score={lines[0]?.score ?? null}
            orientation={orientation}
          />
          <AnalysisBoard
            fen={fen}
            orientation={orientation}
            lines={lines}
            showArrows={showArrows}
            visibleArrows={options.multiPv}
            onMove={setFen}
          />
        </div>

        <ControlPanel
          fen={fen}
          options={options}
          lines={lines}
          latencyMs={latencyMs}
          transportMode={transportMode}
          showArrows={showArrows}
          onLoadFen={handleLoadFen}
          onLoadPgn={handleLoadPgn}
          onFlipBoard={() =>
            setOrientation((o) => (o === 'white' ? 'black' : 'white'))
          }
          onResetBoard={() => setFen(INITIAL_FEN)}
          onUpdateOptions={handleUpdateOptions}
          onToggleArrows={() => setShowArrows((s) => !s)}
          onChangeTransport={setTransportMode}
        />
      </main>
    </div>
  );
}
export default App;
