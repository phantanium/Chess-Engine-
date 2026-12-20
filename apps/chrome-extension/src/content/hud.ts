import type { AnalysisOptions } from '@repo/engine-core';

export interface HudCallbacks {
  onToggleOverlay: (enabled: boolean) => void;
  onUpdateOptions: (partial: Partial<AnalysisOptions>) => void;
}

export class FloatingHud {
  private root: HTMLDivElement;
  private latencyEl: HTMLSpanElement;
  private statusEl: HTMLDivElement;
  private enabled = true;

  constructor(options: AnalysisOptions, callbacks: HudCallbacks) {
    this.root = document.createElement('div');
    Object.assign(this.root.style, {
      position: 'fixed',
      bottom: '16px',
      right: '16px',
      zIndex: '99999',
      width: '230px',
      background: 'rgba(15, 23, 42, 0.94)',
      color: '#F1F5F9',
      border: '1px solid #334155',
      borderRadius: '10px',
      padding: '12px',
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      fontSize: '12px',
      boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
    });

    this.root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
        <strong style="font-size:13px;">Multi-PV HUD</strong>
        <span id="hud-latency" style="color:#34D399;font-family:monospace;">0 ms</span>
      </div>
      <div id="hud-status" style="font-size:10px;color:#94A3B8;margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Initializing...</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span>Overlay</span>
        <button id="hud-toggle" style="background:#2563EB;color:#fff;border:none;border-radius:6px;padding:3px 10px;cursor:pointer;font-weight:600;">ON</button>
      </div>
      <label style="display:block;margin-bottom:6px;">
        Movetime: <span id="hud-mt-val">${options.movetimeMs}</span>ms
        <input id="hud-mt" type="range" min="50" max="500" step="50" value="${options.movetimeMs}" style="width:100%;" />
      </label>
      <label style="display:block;margin-bottom:6px;">
        Depth: <span id="hud-dp-val">${options.maxDepth}</span>
        <input id="hud-dp" type="range" min="10" max="22" step="1" value="${options.maxDepth}" style="width:100%;" />
      </label>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span>Arrows</span>
        <select id="hud-pv" style="background:#1E293B;color:#F8FAFC;border:1px solid #475569;border-radius:4px;padding:2px 6px;">
          <option value="1" ${options.multiPv === 1 ? 'selected' : ''}>1</option>
          <option value="2" ${options.multiPv === 2 ? 'selected' : ''}>2</option>
          <option value="3" ${options.multiPv === 3 ? 'selected' : ''}>3</option>
        </select>
      </div>
    `;

    document.body.appendChild(this.root);
    this.latencyEl = this.root.querySelector('#hud-latency')!;
    this.statusEl = this.root.querySelector('#hud-status')!;

    const toggleBtn = this.root.querySelector<HTMLButtonElement>('#hud-toggle')!;
    toggleBtn.addEventListener('click', () => {
      this.enabled = !this.enabled;
      toggleBtn.textContent = this.enabled ? 'ON' : 'OFF';
      toggleBtn.style.background = this.enabled ? '#2563EB' : '#475569';
      callbacks.onToggleOverlay(this.enabled);
    });

    const mtInput = this.root.querySelector<HTMLInputElement>('#hud-mt')!;
    const mtVal = this.root.querySelector('#hud-mt-val')!;
    mtInput.addEventListener('input', () => {
      mtVal.textContent = mtInput.value;
      callbacks.onUpdateOptions({ movetimeMs: Number(mtInput.value) });
    });

    const dpInput = this.root.querySelector<HTMLInputElement>('#hud-dp')!;
    const dpVal = this.root.querySelector('#hud-dp-val')!;
    dpInput.addEventListener('input', () => {
      dpVal.textContent = dpInput.value;
      callbacks.onUpdateOptions({ maxDepth: Number(dpInput.value) });
    });

    const pvSelect = this.root.querySelector<HTMLSelectElement>('#hud-pv')!;
    pvSelect.addEventListener('change', () => {
      callbacks.onUpdateOptions({
        multiPv: Number(pvSelect.value) as 1 | 2 | 3,
      });
    });
  }

  public setLatency(ms: number): void {
    this.latencyEl.textContent = `${ms} ms`;
  }

  public setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  public destroy(): void {
    this.root.remove();
  }
}
