import { applySoftmaxProbabilities } from './softmax.js';
import {
  DEFAULT_ANALYSIS_OPTIONS,
  type AnalysisOptions,
  type AnalysisUpdate,
  type EngineTransportMode,
  type PvLine,
} from './types.js';
import { parseUciInfoLine } from './uci-parser.js';

export type AnalysisListener = (update: AnalysisUpdate) => void;

export interface EngineClientConfig {
  mode: EngineTransportMode;
  workerUrl?: string;
  wsUrl?: string;
}

/**
 * Manages UCI communication with either a Stockfish WASM Web Worker
 * or an optional Local WebSocket Bridge (ws://localhost:8765).
 */
export class ChessEngineClient {
  private worker: Worker | null = null;
  private ws: WebSocket | null = null;
  private config: EngineClientConfig;
  private options: AnalysisOptions = { ...DEFAULT_ANALYSIS_OPTIONS };
  private listeners = new Set<AnalysisListener>();

  private currentFen: string = '';
  private startTimeMs: number = 0;
  private pvMap = new Map<1 | 2 | 3, PvLine>();
  private isReady = false;

  constructor(config: EngineClientConfig) {
    this.config = config;
  }

  public async init(): Promise<void> {
    if (this.config.mode === 'wasm') {
      if (!this.config.workerUrl) {
        throw new Error('workerUrl is required for WASM mode');
      }
      this.worker = new Worker(this.config.workerUrl);
      this.worker.onmessage = (event: MessageEvent<string>) => {
        this.handleUciMessage(String(event.data));
      };
      this.worker.onerror = (err) => {
        console.error('[ChessEngineClient] Worker error:', err);
      };
    } else {
      const wsUrl = this.config.wsUrl ?? 'ws://localhost:8765';
      await new Promise<void>((resolve, reject) => {
        this.ws = new WebSocket(wsUrl);
        this.ws.onopen = () => resolve();
        this.ws.onerror = (err) => reject(err);
        this.ws.onmessage = (event: MessageEvent<string>) => {
          this.handleUciMessage(String(event.data));
        };
      });
    }

    this.sendCommand('uci');
    this.sendCommand(`setoption name MultiPV value ${this.options.multiPv}`);
    this.sendCommand('isready');
  }

  public subscribe(listener: AnalysisListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public updateOptions(partial: Partial<AnalysisOptions>): void {
    const prevMultiPv = this.options.multiPv;
    this.options = { ...this.options, ...partial };
    if (partial.multiPv && partial.multiPv !== prevMultiPv) {
      this.sendCommand(`setoption name MultiPV value ${this.options.multiPv}`);
    }
    if (this.currentFen) {
      this.analyzeFen(this.currentFen);
    }
  }

  public analyzeFen(fen: string): void {
    this.currentFen = fen;
    this.pvMap.clear();
    this.startTimeMs = performance.now();

    this.sendCommand('stop');
    this.sendCommand(`position fen ${fen}`);
    this.sendCommand(
      `go movetime ${this.options.movetimeMs} depth ${this.options.maxDepth}`,
    );
  }

  public stop(): void {
    this.sendCommand('stop');
  }

  public destroy(): void {
    this.stop();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.listeners.clear();
  }

  private sendCommand(cmd: string): void {
    if (this.worker) {
      this.worker.postMessage(cmd);
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(cmd);
    }
  }

  private handleUciMessage(raw: string): void {
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      if (line === 'readyok') {
        this.isReady = true;
        continue;
      }

      if (line.startsWith('bestmove')) {
        this.emitUpdate(true);
        continue;
      }

      const parsed = parseUciInfoLine(line);
      if (parsed && parsed.multipv <= this.options.multiPv) {
        this.pvMap.set(parsed.multipv, parsed);
        this.emitUpdate(false);
      }
    }
  }

  private emitUpdate(isFinal: boolean): void {
    if (!this.currentFen || this.pvMap.size === 0) {
      return;
    }

    const sorted = Array.from(this.pvMap.values()).sort(
      (a, b) => a.multipv - b.multipv,
    );
    const withProbabilities = applySoftmaxProbabilities(
      sorted,
      this.options.temperature,
    );
    const latencyMs = Math.round(performance.now() - this.startTimeMs);

    const update: AnalysisUpdate = {
      fen: this.currentFen,
      lines: withProbabilities,
      latencyMs,
      isFinal,
    };

    for (const listener of this.listeners) {
      listener(update);
    }
  }

  public get ready(): boolean {
    return this.isReady;
  }
}
