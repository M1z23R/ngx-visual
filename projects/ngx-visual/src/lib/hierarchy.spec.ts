import { describe, expect, it } from 'vitest';
import {
  buildHierarchy,
  computeFrames,
  isAncestor,
  visibleAncestor,
  withDescendants,
} from './hierarchy';
import { IPadding, ISize, IVisualNode } from './types';

const node = (id: string, x = 0, y = 0, extra: Partial<IVisualNode> = {}): IVisualNode => ({
  id,
  type: 'test',
  position: { x, y },
  ...extra,
});

const PAD: IPadding = { top: 40, right: 10, bottom: 10, left: 10 };
const SIZES = new Map<string, ISize>([
  ['a', { width: 100, height: 50 }],
  ['b', { width: 100, height: 50 }],
  ['x', { width: 60, height: 30 }],
]);

describe('buildHierarchy', () => {
  it('records parents, depth and containers', () => {
    const h = buildHierarchy([
      node('g'),
      node('a', 0, 0, { parentId: 'g' }),
      node('inner', 0, 0, { parentId: 'g' }),
      node('b', 0, 0, { parentId: 'inner' }),
      node('empty', 0, 0, { container: true }),
    ]);
    expect([...h.containers].sort()).toEqual(['empty', 'g', 'inner']);
    expect(Object.fromEntries(h.depthOf)).toEqual({ g: 0, a: 1, inner: 1, b: 2, empty: 0 });
    expect(h.childrenOf.get('g')!.map((n) => n.id)).toEqual(['a', 'inner']);
  });

  it('treats unknown parents and parent cycles as top level', () => {
    const h = buildHierarchy([
      node('orphan', 0, 0, { parentId: 'missing' }),
      node('p', 0, 0, { parentId: 'q' }),
      node('q', 0, 0, { parentId: 'p' }),
      node('self', 0, 0, { parentId: 'self' }),
    ]);
    expect(h.parentOf.size).toBe(0);
    expect(h.childrenOf.get(null)!.map((n) => n.id)).toEqual(['orphan', 'p', 'q', 'self']);
  });

  it('hides everything below a collapsed container', () => {
    const h = buildHierarchy([
      node('g', 0, 0, { collapsed: true }),
      node('inner', 0, 0, { parentId: 'g' }),
      node('b', 0, 0, { parentId: 'inner' }),
      node('x'),
    ]);
    expect([...h.hidden].sort()).toEqual(['b', 'inner']);
    expect(visibleAncestor('b', h)).toBe('g');
    expect(visibleAncestor('x', h)).toBe('x');
  });
});

describe('withDescendants / isAncestor', () => {
  const h = buildHierarchy([
    node('g'),
    node('inner', 0, 0, { parentId: 'g' }),
    node('b', 0, 0, { parentId: 'inner' }),
    node('x'),
  ]);

  it('expands ids to everything nested inside them', () => {
    expect([...withDescendants(['g'], h)].sort()).toEqual(['b', 'g', 'inner']);
    expect([...withDescendants(['x', 'inner'], h)].sort()).toEqual(['b', 'inner', 'x']);
  });

  it('answers ancestry', () => {
    expect(isAncestor('g', 'b', h)).toBe(true);
    expect(isAncestor('b', 'g', h)).toBe(false);
    expect(isAncestor('g', 'g', h)).toBe(false);
  });
});

describe('computeFrames', () => {
  const frames = (nodes: IVisualNode[]) =>
    Object.fromEntries(computeFrames(buildHierarchy(nodes), SIZES, PAD));

  it('resolves nested positions against the parent position', () => {
    const f = frames([node('g', 100, 100), node('a', 20, 50, { parentId: 'g' })]);
    expect(f['a']).toEqual({ x: 120, y: 150, width: 100, height: 50 });
  });

  it('wraps an open container around its children plus padding', () => {
    const f = frames([
      node('g', 100, 100),
      node('a', 0, 0, { parentId: 'g' }),
      node('b', 0, 100, { parentId: 'g' }),
    ]);
    expect(f['g']).toEqual({ x: 90, y: 60, width: 120, height: 200 });
  });

  it('follows a child dragged above and left of the container position', () => {
    const f = frames([node('g', 100, 100), node('a', -50, -50, { parentId: 'g' })]);
    expect(f['g']).toEqual({ x: 40, y: 10, width: 120, height: 100 });
  });

  it('respects a minimum size and per-node padding', () => {
    const f = frames([
      node('g', 0, 0, {
        size: { width: 400, height: 20 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
      }),
      node('a', 0, 0, { parentId: 'g' }),
    ]);
    expect(f['g']).toEqual({ x: 0, y: 0, width: 400, height: 50 });
  });

  it('wraps nested containers', () => {
    const f = frames([
      node('g', 0, 0),
      node('inner', 100, 100, { parentId: 'g' }),
      node('a', 0, 0, { parentId: 'inner' }),
    ]);
    expect(f['inner']).toEqual({ x: 90, y: 60, width: 120, height: 100 });
    expect(f['g']).toEqual({ x: 80, y: 20, width: 140, height: 150 });
  });

  it('keeps a collapsed container where its frame was and uses its measured size', () => {
    const f = frames([
      node('x', 100, 100, { collapsed: true }),
      node('a', 0, 0, { parentId: 'x' }),
    ]);
    expect(f['x']).toEqual({ x: 90, y: 60, width: 60, height: 30 });
  });

  it('gives an empty container its declared or default size', () => {
    const f = frames([
      node('g', 5, 5, { container: true }),
      node('sized', 0, 0, { container: true, size: { width: 300, height: 200 } }),
    ]);
    expect(f['g']).toEqual({ x: 5, y: 5, width: 240, height: 140 });
    expect(f['sized']).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  });
});
