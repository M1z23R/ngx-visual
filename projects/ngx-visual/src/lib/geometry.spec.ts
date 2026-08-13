import { describe, expect, it } from 'vitest';
import {
  bezierMidpoint,
  bezierPath,
  boundsOfRects,
  clamp,
  normalizedRect,
  rectsIntersect,
  snapPoint,
} from './geometry';

describe('clamp', () => {
  it('clamps below, inside and above the range', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(15, 0, 10)).toBe(10);
  });
});

describe('bezierPath', () => {
  it('starts at the source and ends at the target', () => {
    const path = bezierPath({ x: 0, y: 0 }, 'right', { x: 100, y: 50 }, 'left');
    expect(path.startsWith('M 0 0 C')).toBe(true);
    expect(path.endsWith('100 50')).toBe(true);
  });

  it('pushes control points along the side normals', () => {
    const path = bezierPath({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left');
    const [, control] = path.split('C');
    const [c1] = control.trim().split(',');
    const [c1x, c1y] = c1.trim().split(' ').map(Number);
    expect(c1x).toBeGreaterThan(0);
    expect(c1y).toBe(0);
  });
});

describe('bezierMidpoint', () => {
  it('is the horizontal midpoint of a symmetric edge', () => {
    const mid = bezierMidpoint({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left');
    expect(mid.x).toBeCloseTo(50);
    expect(mid.y).toBeCloseTo(0);
  });
});

describe('rectsIntersect', () => {
  it('detects overlap and separation', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsIntersect(a, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(rectsIntersect(a, { x: 20, y: 0, width: 5, height: 5 })).toBe(false);
    expect(rectsIntersect(a, { x: 10, y: 0, width: 5, height: 5 })).toBe(false);
  });
});

describe('normalizedRect', () => {
  it('normalizes any two corners', () => {
    expect(normalizedRect({ x: 10, y: 20 }, { x: 0, y: 5 })).toEqual({
      x: 0,
      y: 5,
      width: 10,
      height: 15,
    });
  });
});

describe('boundsOfRects', () => {
  it('returns null for an empty list', () => {
    expect(boundsOfRects([])).toBeNull();
  });

  it('unions all rects', () => {
    expect(
      boundsOfRects([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 50, y: -20, width: 10, height: 10 },
      ]),
    ).toEqual({ x: 0, y: -20, width: 60, height: 30 });
  });
});

describe('snapPoint', () => {
  it('rounds to the nearest grid intersection', () => {
    expect(snapPoint({ x: 27, y: -14 }, 20)).toEqual({ x: 20, y: -20 });
    expect(snapPoint({ x: 30, y: 10 }, 20)).toEqual({ x: 40, y: 20 });
  });
});
