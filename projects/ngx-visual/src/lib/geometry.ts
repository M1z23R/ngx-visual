import { IPoint, IRect, PortSide } from './types';

const SIDE_NORMALS: Record<PortSide, IPoint> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function bezierControlPoints(
  source: IPoint,
  sourceSide: PortSide,
  target: IPoint,
  targetSide: PortSide,
): [IPoint, IPoint] {
  const distance = Math.hypot(target.x - source.x, target.y - source.y);
  const offset = clamp(distance * 0.5, 40, 200);
  const ns = SIDE_NORMALS[sourceSide];
  const nt = SIDE_NORMALS[targetSide];
  return [
    { x: source.x + ns.x * offset, y: source.y + ns.y * offset },
    { x: target.x + nt.x * offset, y: target.y + nt.y * offset },
  ];
}

export function bezierPath(
  source: IPoint,
  sourceSide: PortSide,
  target: IPoint,
  targetSide: PortSide,
): string {
  const [c1, c2] = bezierControlPoints(source, sourceSide, target, targetSide);
  return `M ${source.x} ${source.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${target.x} ${target.y}`;
}

export function cubicPointAt(
  p0: IPoint,
  c1: IPoint,
  c2: IPoint,
  p1: IPoint,
  t: number,
): IPoint {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p1.y,
  };
}

export function bezierMidpoint(
  source: IPoint,
  sourceSide: PortSide,
  target: IPoint,
  targetSide: PortSide,
): IPoint {
  const [c1, c2] = bezierControlPoints(source, sourceSide, target, targetSide);
  return cubicPointAt(source, c1, c2, target, 0.5);
}

export function rectsIntersect(a: IRect, b: IRect): boolean {
  return (
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  );
}

export function normalizedRect(a: IPoint, b: IPoint): IRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function boundsOfRects(rects: IRect[]): IRect | null {
  if (rects.length === 0) {
    return null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function snapPoint(point: IPoint, gridSize: number): IPoint {
  return {
    x: Math.round(point.x / gridSize) * gridSize,
    y: Math.round(point.y / gridSize) * gridSize,
  };
}
