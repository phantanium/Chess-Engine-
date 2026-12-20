export type BoardOrientation = 'white' | 'black';

export interface EngineScore {
  type: 'cp' | 'mate';
  value: number;
}

export interface PvLine {
  multipv: 1 | 2 | 3;
  depth: number;
  score: EngineScore;
  pv: string[];
  bestMove: string;
  /** Softmax probability percentage (0..100) */
  probability?: number;
}

export interface AnalysisOptions {
  movetimeMs: number;
  maxDepth: number;
  multiPv: 1 | 2 | 3;
  temperature: number;
  continuous: boolean;
}

export interface AnalysisUpdate {
  fen: string;
  lines: PvLine[];
  latencyMs: number;
  isFinal: boolean;
}

export type EngineTransportMode = 'wasm' | 'websocket';

export const DEFAULT_ANALYSIS_OPTIONS: AnalysisOptions = {
  movetimeMs: 250,
  maxDepth: 16,
  multiPv: 3,
  temperature: 100,
  continuous: true,
};

export const RANK_COLORS: Record<1 | 2 | 3, string> = {
  1: '#2563EB', // Blue (Best move)
  2: '#EAB308', // Yellow (Moderate / Okay move)
  3: '#EF4444', // Red (Less accurate move)
};
