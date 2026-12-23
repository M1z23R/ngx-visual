import { describe, expect, it } from 'vitest';
import {
  assignLanes,
  polylineMidpoint,
  roundedPath,
  simplifyPolyline,
  stepPoints,
} from './routing';
import { IPoint, PortSide } from './types';

const p = (x: number, y: number): IPoint => ({ x, y });

describe('stepPoints', () => {
  const cases: {
    name: string;
    source: IPoint;
    sourceSide: PortSide;
    target: IPoint;
    targetSide: PortSide;
    gutter?: number;
    expected: IPoint[];
  }[] = [
    {
      name: 'straight down between stacked nodes',
      source: p(100, 40),
      sourceSide: 'bottom',
      target: p(100, 120),
      targetSide: 'top',
      expected: [p(100, 40), p(100, 120)],
    },
    {
      name: 'facing vertical ports that are not aligned',
      source: p(0, 0),
      sourceSide: 'bottom',
      target: p(100, 100),
      targetSide: 'top',
      expected: [p(0, 0), p(0, 50), p(100, 50), p(100, 100)],
    },
    {
      name: 'facing horizontal ports',
      source: p(0, 0),
      sourceSide: 'right',
      target: p(200, 80),
      targetSide: 'left',
      expected: [p(0, 0), p(100, 0), p(100, 80), p(200, 80)],
    },
    {
      name: 'horizontal ports with the target behind the source',
      source: p(200, 0),
      sourceSide: 'right',
      target: p(0, 100),
      targetSide: 'left',
      expected: [p(200, 0), p(224, 0), p(224, 50), p(-24, 50), p(-24, 100), p(0, 100)],
    },
    {
      name: 'loop back along the right side',
      source: p(200, 300),
      sourceSide: 'right',
      target: p(200, 100),
      targetSide: 'right',
      expected: [p(200, 300), p(224, 300), p(224, 100), p(200, 100)],
    },
    {
      name: 'loop back using an explicit gutter',
      source: p(200, 300),
      sourceSide: 'right',
      target: p(180, 100),
      targetSide: 'right',
      gutter: 260,
      expected: [p(200, 300), p(260, 300), p(260, 100), p(180, 100)],
    },
    {
      name: 'loop along the left side clears the leftmost port',
      source: p(0, 0),
      sourceSide: 'left',
      target: p(40, 200),
      targetSide: 'left',
      expected: [p(0, 0), p(-24, 0), p(-24, 200), p(40, 200)],
    },
    {
      name: 'both ports on the bottom',
      source: p(0, 0),
      sourceSide: 'bottom',
      target: p(200, 40),
      targetSide: 'bottom',
      expected: [p(0, 0), p(0, 64), p(200, 64), p(200, 40)],
    },
    {
      name: 'right port into a top port with a single corner',
      source: p(0, 0),
      sourceSide: 'right',
      target: p(100, 100),
      targetSide: 'top',
      expected: [p(0, 0), p(100, 0), p(100, 100)],
    },
    {
      name: 'right port into a top port that sits above the source',
      source: p(0, 100),
      sourceSide: 'right',
      target: p(100, 0),
      targetSide: 'top',
      expected: [p(0, 100), p(24, 100), p(24, -24), p(100, -24), p(100, 0)],
    },
    {
      name: 'bottom port into a left port with a single corner',
      source: p(0, 0),
      sourceSide: 'bottom',
      target: p(100, 100),
      targetSide: 'left',
      expected: [p(0, 0), p(0, 100), p(100, 100)],
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      expect(
        stepPoints(c.source, c.sourceSide, c.target, c.targetSide, { gutter: c.gutter }),
      ).toEqual(c.expected);
    });
  }

  it('only ever produces horizontal or vertical segments', () => {
    const sides: PortSide[] = ['left', 'right', 'top', 'bottom'];
    const targets = [p(150, 90), p(-150, 90), p(150, -90), p(-150, -90), p(10, 5)];
    for (const sourceSide of sides) {
      for (const targetSide of sides) {
        for (const target of targets) {
          const points = stepPoints(p(0, 0), sourceSide, target, targetSide);
          for (let i = 1; i < points.length; i++) {
            const straight = points[i].x === points[i - 1].x || points[i].y === points[i - 1].y;
            expect(straight, `${sourceSide}->${targetSide} to ${target.x},${target.y}`).toBe(true);
          }
        }
      }
    }
  });
});

describe('simplifyPolyline', () => {
  it('drops duplicates and points inside a straight run', () => {
    expect(simplifyPolyline([p(0, 0), p(0, 0), p(0, 10), p(0, 20), p(5, 20), p(9, 20)])).toEqual([
      p(0, 0),
      p(0, 20),
      p(9, 20),
    ]);
  });
});

describe('roundedPath', () => {
  const cases: { name: string; points: IPoint[]; radius: number; expected: string }[] = [
    { name: 'no points', points: [], radius: 8, expected: '' },
    { name: 'a straight line', points: [p(0, 0), p(10, 0)], radius: 8, expected: 'M 0 0 L 10 0' },
    {
      name: 'one rounded corner',
      points: [p(0, 0), p(100, 0), p(100, 100)],
      radius: 10,
      expected: 'M 0 0 L 90 0 Q 100 0 100 10 L 100 100',
    },
    {
      name: 'radius limited by a short segment',
      points: [p(0, 0), p(8, 0), p(8, 100)],
      radius: 10,
      expected: 'M 0 0 L 4 0 Q 8 0 8 4 L 8 100',
    },
    {
      name: 'sharp corners when the radius is zero',
      points: [p(0, 0), p(10, 0), p(10, 10)],
      radius: 0,
      expected: 'M 0 0 L 10 0 L 10 10',
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      expect(roundedPath(c.points, c.radius)).toBe(c.expected);
    });
  }
});

describe('polylineMidpoint', () => {
  const cases: { name: string; points: IPoint[]; expected: IPoint }[] = [
    { name: 'single segment', points: [p(0, 0), p(10, 0)], expected: p(5, 0) },
    { name: 'around a corner', points: [p(0, 0), p(10, 0), p(10, 30)], expected: p(10, 10) },
    { name: 'a single point', points: [p(3, 4)], expected: p(3, 4) },
    { name: 'nothing', points: [], expected: p(0, 0) },
  ];
  for (const c of cases) {
    it(c.name, () => {
      expect(polylineMidpoint(c.points)).toEqual(c.expected);
    });
  }
});

describe('assignLanes', () => {
  const lanes = (items: [string, number, number, number?][]) =>
    Object.fromEntries(
      assignLanes(items.map(([id, start, end, base = 0]) => ({ id, start, end, base }))),
    );

  it('shares a lane between edges that do not overlap', () => {
    expect(
      lanes([
        ['a', 0, 10],
        ['b', 20, 30],
      ]),
    ).toEqual({ a: 0, b: 0 });
  });

  it('puts the shorter of two nested edges on the inner lane', () => {
    expect(
      lanes([
        ['outer', 0, 100],
        ['inner', 40, 60],
      ]),
    ).toEqual({ inner: 0, outer: 1 });
  });

  it('separates edges that end on the same port', () => {
    expect(
      lanes([
        ['a', 0, 50],
        ['b', 50, 80],
        ['c', 0, 200],
      ]),
    ).toEqual({ b: 0, a: 1, c: 2 });
  });

  it('ignores edges whose channels are far apart', () => {
    expect(
      lanes([
        ['a', 0, 100, 0],
        ['b', 0, 90, 500],
      ]),
    ).toEqual({ a: 0, b: 0 });
  });
});
