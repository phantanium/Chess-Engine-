import { describe, expect, it } from 'vitest';
import { buildArrowGeometry, squareToPoint } from '../src/svg-geometry.js';

describe('svg-geometry', () => {
  it('maps a1 and h8 correctly for white orientation', () => {
    expect(squareToPoint('a1', 'white', 800)).toEqual({ x: 50, y: 750 });
    expect(squareToPoint('h8', 'white', 800)).toEqual({ x: 750, y: 50 });
  });

  it('maps a1 and h8 correctly for black orientation', () => {
    expect(squareToPoint('a1', 'black', 800)).toEqual({ x: 750, y: 50 });
    expect(squareToPoint('h8', 'black', 800)).toEqual({ x: 50, y: 750 });
  });

  it('builds arrow geometry with rank color', () => {
    const arrow = buildArrowGeometry('e2e4', 1, 68, 'white', 800);
    expect(arrow).not.toBeNull();
    expect(arrow?.color).toBe('#2563EB');
    expect(arrow?.probability).toBe(68);
  });
});
