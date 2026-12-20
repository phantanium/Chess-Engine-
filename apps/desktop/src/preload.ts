import { contextBridge, ipcRenderer } from 'electron';

export interface BoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

contextBridge.exposeInMainWorld('desktopAPI', {
  getBoardRect: (): Promise<BoardRect> => ipcRenderer.invoke('get-board-rect'),
  openRegionSelector: (): void => ipcRenderer.send('open-region-selector'),
  sendRegionSelected: (rect: BoardRect): void =>
    ipcRenderer.send('region-selected', rect),
  cancelRegionSelector: (): void => ipcRenderer.send('cancel-region-selector'),
  captureBoardScreen: (): Promise<{ dataUrl: string; rect: BoardRect } | null> =>
    ipcRenderer.invoke('capture-board-screen'),
  updateOverlayArrows: (payload: unknown): void =>
    ipcRenderer.send('update-overlay-arrows', payload),
  toggleOverlay: (visible: boolean): void =>
    ipcRenderer.send('toggle-overlay', visible),
  onRenderArrows: (callback: (payload: unknown) => void): void => {
    ipcRenderer.on('render-arrows', (_event, payload) => callback(payload));
  },
  onBoardRectUpdated: (callback: (rect: BoardRect) => void): void => {
    ipcRenderer.on('board-rect-updated', (_event, rect) => callback(rect));
  },
  onTriggerCapture: (callback: () => void): void => {
    ipcRenderer.on('trigger-capture', () => callback());
  },
  getFen: (): Promise<string> => ipcRenderer.invoke('get-fen'),
  resetGame: (): Promise<string> => ipcRenderer.invoke('reset-game'),
  setFen: (fen: string): Promise<{ ok: boolean; fen?: string; error?: string }> =>
    ipcRenderer.invoke('set-fen', fen),
  detectMove: (
    occ: boolean[][],
    orientation: 'white' | 'black'
  ): Promise<{
    moved: boolean;
    fen: string;
    lastMoveSan?: string;
    lastMoveUci?: string;
    confidence?: number;
  }> => ipcRenderer.invoke('detect-move', occ, orientation),
  analyzeFen: (
    fen: string,
    depth: number,
    multiPv: number
  ): Promise<Array<{ uci: string; evalText: string; multipv: number }>> =>
    ipcRenderer.invoke('analyze-fen', fen, depth, multiPv),
});
