import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessEngineClient } from '../src/engine-client.js';

class MockWorker {
  public static instances: MockWorker[] = [];
  public sent: string[] = [];
  public terminated = false;
  public onmessage: ((event: MessageEvent<string>) => void) | null = null;
  public onerror: ((event: ErrorEvent) => void) | null = null;

  constructor(_url: string) {
    MockWorker.instances.push(this);
  }

  public postMessage(cmd: string): void {
    this.sent.push(cmd);
  }

  public terminate(): void {
    this.terminated = true;
  }

  public emitMessage(data: string): void {
    this.onmessage?.({ data } as MessageEvent<string>);
  }

  public emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }
}

describe('ChessEngineClient state management', () => {
  const originalWorker = globalThis.Worker;

  beforeEach(() => {
    MockWorker.instances = [];
    vi.stubGlobal('Worker', MockWorker);
  });

  afterEach(() => {
    vi.stubGlobal('Worker', originalWorker);
    vi.restoreAllMocks();
  });

  it('waits for readyok and sends queued FEN after init', async () => {
    const client = new ChessEngineClient({
      mode: 'wasm',
      workerUrl: 'stockfish.js',
    });

    const initPromise = client.init();
    const worker = MockWorker.instances[0];
    expect(client.currentState).toBe('initializing');
    expect(worker.sent).toEqual(['uci', 'setoption name MultiPV value 3', 'isready']);

    client.analyzeFen('fen-1');
    expect(worker.sent.some((c) => c.startsWith('position fen'))).toBe(false);

    worker.emitMessage('readyok');
    await initPromise;

    expect(client.ready).toBe(true);
    expect(worker.sent).toContain('position fen fen-1');
    client.destroy();
  });

  it('stops active search and drops stale info lines before starting new FEN', async () => {
    const client = new ChessEngineClient({
      mode: 'wasm',
      workerUrl: 'stockfish.js',
    });
    const updates: Array<{ fen: string; isFinal: boolean }> = [];
    client.subscribe((u) => updates.push({ fen: u.fen, isFinal: u.isFinal }));

    const initPromise = client.init();
    const worker = MockWorker.instances[0];
    worker.emitMessage('readyok');
    await initPromise;

    client.analyzeFen('fen-1');
    expect(client.currentState).toBe('analyzing');

    // Queue a newer FEN while fen-1 is still analyzing.
    client.analyzeFen('fen-2');
    expect(worker.sent).toContain('stop');
    expect(worker.sent).not.toContain('position fen fen-2');

    // Stale info + bestmove from fen-1 must be ignored.
    worker.emitMessage(
      'info depth 10 multipv 1 score cp 50 pv e2e4 e7e5',
    );
    expect(updates.length).toBe(0);

    worker.emitMessage('bestmove e2e4');
    expect(updates.length).toBe(0);
    expect(worker.sent).toContain('position fen fen-2');

    worker.emitMessage(
      'info depth 10 multipv 1 score cp 20 pv d2d4 d7d5',
    );
    worker.emitMessage('bestmove d2d4');

    expect(updates.every((u) => u.fen === 'fen-2')).toBe(true);
    expect(updates.some((u) => u.isFinal)).toBe(true);
    expect(client.currentState).toBe('idle');
    client.destroy();
  });

  it('reports worker errors and transitions state to error', async () => {
    const client = new ChessEngineClient({
      mode: 'wasm',
      workerUrl: 'stockfish.js',
    });
    const errors: string[] = [];
    client.onError((e) => errors.push(e.message));

    const initPromise = client.init();
    const worker = MockWorker.instances[0];
    worker.emitError('WASM crashed');

    await expect(initPromise).rejects.toThrow('WASM crashed');
    expect(client.currentState).toBe('error');
    expect(errors).toEqual(['WASM crashed']);
  });
});
