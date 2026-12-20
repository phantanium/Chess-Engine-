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
export type EngineState = 'idle' | 'initializing' | 'analyzing' | 'error';
export type EngineErrorListener = (error: Error) => void;
export type EngineStateListener = (state: EngineState) => void;

export interface EngineClientConfig {
  mode: EngineTransportMode;
  workerUrl?: string;
  wsUrl?: string;
  readyTimeoutMs?: number;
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
  private errorListeners = new Set<EngineErrorListener>();
  private stateListeners = new Set<EngineStateListener>();

  private currentFen: string = '';
  private pendingFen: string | null = null;
  private startTimeMs: number = 0;
  private pvMap = new Map<1 | 2 | 3, PvLine>();
  private isReady = false;
  private state: EngineState = 'idle';
  private awaitingStopBeforeStart = false;
  private stopSafetyTimer: ReturnType<typeof setTimeout> | null = null;
  private readyResolve: (() => void) | null = null;
  private readyReject: ((err: Error) => void) | null = null;
  private readyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: EngineClientConfig) {
    this.config = config;
  }

  public async init(): Promise<void> {
    this.setState('initializing');
    this.isReady = false;
    this.clearTimers();

    try {
      if (this.config.mode === 'wasm') {
        if (!this.config.workerUrl) {
          throw new Error('workerUrl is required for WASM mode');
        }
        this.worker = new Worker(this.config.workerUrl);
        this.worker.onmessage = (event: MessageEvent<string>) => {
          this.handleUciMessage(String(event.data));
        };
        this.worker.onerror = (event) => {
          const err = new Error(event.message || 'Stockfish worker error');
          console.error('[ChessEngineClient] Worker error:', err);
          this.handleEngineError(err);
        };
      } else {
        const wsUrl = this.config.wsUrl ?? 'ws://localhost:8765';
        await new Promise<void>((resolve, reject) => {
          this.ws = new WebSocket(wsUrl);
          this.ws.onopen = () => resolve();
          this.ws.onerror = () => reject(new Error('WebSocket connection error'));
          this.ws.onclose = () => {
            if (this.state !== 'idle') {
              this.handleEngineError(new Error('WebSocket disconnected'));
            }
          };
          this.ws.onmessage = (event: MessageEvent<string>) => {
            this.handleUciMessage(String(event.data));
          };
        });
      }

      const readyPromise = new Promise<void>((resolve, reject) => {
        this.readyResolve = resolve;
        this.readyReject = reject;
        const timeoutMs = this.config.readyTimeoutMs ?? 15000;
        this.readyTimer = setTimeout(() => {
          const err = new Error(`Engine readyok timeout after ${timeoutMs}ms`);
          this.readyResolve = null;
          this.readyReject = null;
          reject(err);
        }, timeoutMs);
      });

      this.sendCommand('uci');
      this.sendCommand(`setoption name MultiPV value ${this.options.multiPv}`);
      this.sendCommand('isready');

      await readyPromise;
      this.setState('idle');
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (this.state !== 'error') {
        this.handleEngineError(error);
      }
      throw error;
    }
  }

  public async restart(): Promise<void> {
    this.teardownTransport();
    this.currentFen = '';
    this.pendingFen = null;
    this.pvMap.clear();
    this.awaitingStopBeforeStart = false;
    await this.init();
  }

  public subscribe(listener: AnalysisListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onError(listener: EngineErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  public onStateChange(listener: EngineStateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public updateOptions(partial: Partial<AnalysisOptions>): void {
    const prevMultiPv = this.options.multiPv;
    this.options = { ...this.options, ...partial };
    if (partial.multiPv && partial.multiPv !== prevMultiPv) {
      this.sendCommand(`setoption name MultiPV value ${this.options.multiPv}`);
    }
    if (this.currentFen && this.isReady) {
      this.analyzeFen(this.currentFen);
    }
  }

  public analyzeFen(fen: string): void {
    if (!this.isReady) {
      this.pendingFen = fen;
      return;
    }

    if (this.state === 'analyzing' || this.awaitingStopBeforeStart) {
      // Queue latest FEN and wait for the current search's `bestmove` so stale
      // info lines from the previous search are never attributed to the new FEN.
      this.pendingFen = fen;
      this.awaitingStopBeforeStart = true;
      this.sendCommand('stop');
      this.scheduleStopSafetyTimer();
      return;
    }

    this.startSearch(fen);
  }

  public stop(): void {
    this.pendingFen = null;
    this.awaitingStopBeforeStart = false;
    this.clearStopSafetyTimer();
    if (this.state === 'analyzing') {
      this.sendCommand('stop');
      this.setState('idle');
    }
  }

  public destroy(): void {
    this.pendingFen = null;
    this.awaitingStopBeforeStart = false;
    this.clearTimers();
    if (this.state === 'analyzing') {
      this.sendCommand('stop');
    }
    this.teardownTransport();
    this.listeners.clear();
    this.errorListeners.clear();
    this.stateListeners.clear();
    this.setState('idle');
  }

  private startSearch(fen: string): void {
    this.currentFen = fen;
    this.pendingFen = null;
    this.awaitingStopBeforeStart = false;
    this.clearStopSafetyTimer();
    this.pvMap.clear();
    this.startTimeMs = performance.now();
    this.setState('analyzing');

    this.sendCommand(`position fen ${fen}`);
    this.sendCommand(
      `go movetime ${this.options.movetimeMs} depth ${this.options.maxDepth}`,
    );
  }

  private scheduleStopSafetyTimer(): void {
    this.clearStopSafetyTimer();
    // Fallback in case the engine fails to echo bestmove after stop.
    this.stopSafetyTimer = setTimeout(() => {
      if (this.awaitingStopBeforeStart && this.pendingFen) {
        const nextFen = this.pendingFen;
        this.startSearch(nextFen);
      }
    }, 300);
  }

  private clearStopSafetyTimer(): void {
    if (this.stopSafetyTimer !== null) {
      clearTimeout(this.stopSafetyTimer);
      this.stopSafetyTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearStopSafetyTimer();
    if (this.readyTimer !== null) {
      clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
  }

  private teardownTransport(): void {
    this.isReady = false;
    this.clearTimers();
    if (this.readyReject) {
      const reject = this.readyReject;
      this.readyResolve = null;
      this.readyReject = null;
      reject(new Error('Engine transport closed'));
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private setState(next: EngineState): void {
    if (this.state === next) return;
    this.state = next;
    for (const listener of this.stateListeners) {
      listener(next);
    }
  }

  private handleEngineError(err: Error): void {
    this.clearTimers();
    this.isReady = false;
    this.awaitingStopBeforeStart = false;
    this.setState('error');
    if (this.readyReject) {
      const reject = this.readyReject;
      this.readyResolve = null;
      this.readyReject = null;
      reject(err);
    }
    for (const listener of this.errorListeners) {
      listener(err);
    }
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
        if (this.readyTimer !== null) {
          clearTimeout(this.readyTimer);
          this.readyTimer = null;
        }
        if (this.readyResolve) {
          const resolve = this.readyResolve;
          this.readyResolve = null;
          this.readyReject = null;
          resolve();
        }
        if (this.pendingFen && this.state !== 'analyzing') {
          const nextFen = this.pendingFen;
          this.startSearch(nextFen);
        }
        continue;
      }

      if (line.startsWith('bestmove')) {
        this.clearStopSafetyTimer();
        if (this.awaitingStopBeforeStart && this.pendingFen) {
          // Discard final emission for the superseded position and start the queued FEN.
          const nextFen = this.pendingFen;
          this.startSearch(nextFen);
          continue;
        }
        this.emitUpdate(true);
        this.setState('idle');
        continue;
      }

      // Drop late info lines from a search we are actively stopping.
      if (this.awaitingStopBeforeStart) {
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

  public get currentState(): EngineState {
    return this.state;
  }
}
