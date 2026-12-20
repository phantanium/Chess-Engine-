import {
  RANK_COLORS,
  buildArrowGeometry,
  type BoardOrientation,
  type PvLine,
} from '@repo/engine-core';

const SVG_NS = 'http://www.w3.org/2000/svg';

export class SvgBoardOverlay {
  private svg: SVGSVGElement;
  private currentContainer: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('viewBox', '0 0 800 800');
    this.svg.setAttribute('data-chess-overlay', 'true');
    Object.assign(this.svg.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '999',
    });

    this.attach(container);
  }

  public attach(container: HTMLElement): void {
    if (this.currentContainer === container && this.svg.isConnected) {
      return;
    }
    if (getComputedStyle(container).position === 'static') {
      container.style.position = 'relative';
    }
    container.appendChild(this.svg);
    this.currentContainer = container;
  }

  public containsNode(node: Node): boolean {
    return node === this.svg || this.svg.contains(node);
  }

  public isAttachedTo(container: HTMLElement): boolean {
    return this.currentContainer === container && this.svg.isConnected;
  }

  public setVisible(visible: boolean): void {
    this.svg.style.display = visible ? 'block' : 'none';
  }

  public clear(): void {
    this.svg.innerHTML = '';
  }

  public render(
    lines: PvLine[],
    orientation: BoardOrientation,
    visibleCount: 1 | 2 | 3,
  ): void {
    this.svg.innerHTML = '';

    if (lines.length === 0) {
      return;
    }

    const defs = document.createElementNS(SVG_NS, 'defs');
    ([1, 2, 3] as const).forEach((rank) => {
      const color = RANK_COLORS[rank];
      const marker = document.createElementNS(SVG_NS, 'marker');
      marker.setAttribute('id', `ext-arrow-${rank}`);
      marker.setAttribute('markerWidth', '4');
      marker.setAttribute('markerHeight', '4');
      marker.setAttribute('refX', '2.5');
      marker.setAttribute('refY', '2');
      marker.setAttribute('orient', 'auto');
      const poly = document.createElementNS(SVG_NS, 'polygon');
      poly.setAttribute('points', '0 0, 4 2, 0 4');
      poly.setAttribute('fill', color);
      marker.appendChild(poly);
      defs.appendChild(marker);
    });
    this.svg.appendChild(defs);

    const sortedLines = [...lines]
      .sort((a, b) => a.multipv - b.multipv)
      .slice(0, visibleCount);

    const arrows = sortedLines
      .map((l) =>
        buildArrowGeometry(
          l.bestMove,
          l.multipv,
          l.probability ?? 0,
          orientation,
          800,
        ),
      )
      .filter((a): a is NonNullable<typeof a> => a !== null)
      .reverse();

    for (const arrow of arrows) {
      const dx = arrow.to.x - arrow.from.x;
      const dy = arrow.to.y - arrow.from.y;
      const len = Math.hypot(dx, dy) || 1;
      const x2 = arrow.to.x - (dx / len) * 22;
      const y2 = arrow.to.y - (dy / len) * 22;

      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(arrow.from.x));
      line.setAttribute('y1', String(arrow.from.y));
      line.setAttribute('x2', String(x2));
      line.setAttribute('y2', String(y2));
      line.setAttribute('stroke', arrow.color);
      line.setAttribute('stroke-width', arrow.rank === 1 ? '14' : '11');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', `url(#ext-arrow-${arrow.rank})`);
      line.setAttribute('opacity', arrow.rank === 1 ? '0.92' : '0.82');
      this.svg.appendChild(line);

      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('transform', `translate(${arrow.to.x}, ${arrow.to.y - 24})`);

      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', '-24');
      rect.setAttribute('y', '-13');
      rect.setAttribute('width', '48');
      rect.setAttribute('height', '24');
      rect.setAttribute('rx', '12');
      rect.setAttribute('fill', arrow.color);
      rect.setAttribute('stroke', '#0F172A');
      rect.setAttribute('stroke-width', '2');

      const text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', '0');
      text.setAttribute('y', '4');
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('fill', arrow.rank === 2 ? '#0F172A' : '#FFFFFF');
      text.setAttribute('font-size', '13');
      text.setAttribute('font-weight', '700');
      text.textContent = `${arrow.probability}%`;

      g.appendChild(rect);
      g.appendChild(text);
      this.svg.appendChild(g);
    }
  }

  public destroy(): void {
    this.svg.remove();
    this.currentContainer = null;
  }
}
