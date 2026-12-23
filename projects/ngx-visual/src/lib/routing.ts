import { IPoint, PortSide } from './types';

const NORMALS: Record<PortSide, IPoint> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

const isHorizontal = (side: PortSide): boolean => side === 'left' || side === 'right';

export interface IStepOptions {
  /** Distance an edge travels straight out of a port before it may turn. */
  offset?: number;
  /**
   * Coordinate of the shared channel used when both ports face the same way
   * (x for left/right ports, y for top/bottom ports).
   */
  gutter?: number;
}

/** Drops repeated points and points that sit in the middle of a straight run. */
export function simplifyPolyline(points: IPoint[]): IPoint[] {
  const out: IPoint[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) {
      continue;
    }
    const prev = out[out.length - 2];
    if (
      last &&
      prev &&
      ((prev.x === last.x && last.x === p.x) || (prev.y === last.y && last.y === p.y))
    ) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

/** Right-angle route between two ports, as a list of corner points. */
export function stepPoints(
  source: IPoint,
  sourceSide: PortSide,
  target: IPoint,
  targetSide: PortSide,
  options: IStepOptions = {},
): IPoint[] {
  const offset = options.offset ?? 24;
  const ns = NORMALS[sourceSide];
  const nt = NORMALS[targetSide];
  const sg = { x: source.x + ns.x * offset, y: source.y + ns.y * offset };
  const tg = { x: target.x + nt.x * offset, y: target.y + nt.y * offset };
  const sH = isHorizontal(sourceSide);
  const tH = isHorizontal(targetSide);
  let mid: IPoint[];

  if (sH && tH) {
    if (sourceSide === targetSide) {
      const gx =
        options.gutter ?? (sourceSide === 'right' ? Math.max(sg.x, tg.x) : Math.min(sg.x, tg.x));
      mid = [
        { x: gx, y: source.y },
        { x: gx, y: target.y },
      ];
    } else if (sourceSide === 'right' ? sg.x <= tg.x : sg.x >= tg.x) {
      const mx = (source.x + target.x) / 2;
      mid = [
        { x: mx, y: source.y },
        { x: mx, y: target.y },
      ];
    } else {
      const my = (source.y + target.y) / 2;
      mid = [sg, { x: sg.x, y: my }, { x: tg.x, y: my }, tg];
    }
  } else if (!sH && !tH) {
    if (sourceSide === targetSide) {
      const gy =
        options.gutter ?? (sourceSide === 'bottom' ? Math.max(sg.y, tg.y) : Math.min(sg.y, tg.y));
      mid = [
        { x: source.x, y: gy },
        { x: target.x, y: gy },
      ];
    } else if (sourceSide === 'bottom' ? sg.y <= tg.y : sg.y >= tg.y) {
      const my = (source.y + target.y) / 2;
      mid = [
        { x: source.x, y: my },
        { x: target.x, y: my },
      ];
    } else {
      const mx = (source.x + target.x) / 2;
      mid = [sg, { x: mx, y: sg.y }, { x: mx, y: tg.y }, tg];
    }
  } else if (sH) {
    const corner = { x: target.x, y: source.y };
    const reachable =
      (corner.x - source.x) * ns.x >= offset && (corner.y - target.y) * nt.y >= offset;
    mid = reachable ? [corner] : [sg, { x: sg.x, y: tg.y }, tg];
  } else {
    const corner = { x: source.x, y: target.y };
    const reachable =
      (corner.y - source.y) * ns.y >= offset && (corner.x - target.x) * nt.x >= offset;
    mid = reachable ? [corner] : [sg, { x: tg.x, y: sg.y }, tg];
  }

  return simplifyPolyline([source, ...mid, target]);
}

/** SVG path through the points with each corner rounded by up to `radius`. */
export function roundedPath(points: IPoint[], radius = 8): string {
  if (points.length === 0) {
    return '';
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const corner = points[i];
    const next = points[i + 1];
    const inLength = Math.hypot(corner.x - prev.x, corner.y - prev.y);
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y);
    const r = Math.min(radius, inLength / 2, outLength / 2);
    if (r <= 0) {
      d += ` L ${corner.x} ${corner.y}`;
      continue;
    }
    const ax = corner.x + ((prev.x - corner.x) / inLength) * r;
    const ay = corner.y + ((prev.y - corner.y) / inLength) * r;
    const bx = corner.x + ((next.x - corner.x) / outLength) * r;
    const by = corner.y + ((next.y - corner.y) / outLength) * r;
    d += ` L ${ax} ${ay} Q ${corner.x} ${corner.y} ${bx} ${by}`;
  }
  if (points.length > 1) {
    const last = points[points.length - 1];
    d += ` L ${last.x} ${last.y}`;
  }
  return d;
}

/** Point halfway along the polyline's total length. */
export function polylineMidpoint(points: IPoint[]): IPoint {
  if (points.length === 0) {
    return { x: 0, y: 0 };
  }
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  let remaining = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > 0 && remaining <= length) {
      const t = remaining / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= length;
  }
  return { ...points[points.length - 1] };
}

export interface ILaneItem {
  id: string;
  /** Extent of the edge along its channel. */
  start: number;
  end: number;
  /** Where the channel sits before lanes are applied; far-apart channels never conflict. */
  base: number;
}

/**
 * Gives edges that share a channel their own lane so they do not draw on top
 * of each other. Shorter edges get the inner lanes, which keeps loops nested.
 */
export function assignLanes(items: ILaneItem[], proximity = 120): Map<string, number> {
  const lanes = new Map<string, number>();
  const placed: ILaneItem[] = [];
  const sorted = [...items].sort(
    (a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start || a.id.localeCompare(b.id),
  );
  for (const item of sorted) {
    const taken = new Set<number>();
    for (const other of placed) {
      if (
        item.start <= other.end &&
        other.start <= item.end &&
        Math.abs(item.base - other.base) < proximity
      ) {
        taken.add(lanes.get(other.id)!);
      }
    }
    let lane = 0;
    while (taken.has(lane)) {
      lane++;
    }
    lanes.set(item.id, lane);
    placed.push(item);
  }
  return lanes;
}
