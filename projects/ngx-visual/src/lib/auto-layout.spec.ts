import { describe, expect, it } from 'vitest';
import { autoLayout } from './auto-layout';
import { IVisualEdge, IVisualNode } from './types';

const node = (id: string): IVisualNode => ({ id, type: 'test', position: { x: 0, y: 0 } });
const edge = (source: string, target: string): IVisualEdge => ({
  id: `${source}-${target}`,
  source,
  target,
});

describe('autoLayout', () => {
  it('returns the input for an empty graph', () => {
    expect(autoLayout([], [])).toEqual([]);
  });

  it('lays out a chain left to right', () => {
    const nodes = [node('a'), node('b'), node('c')];
    const edges = [edge('a', 'b'), edge('b', 'c')];
    const result = autoLayout(nodes, edges);
    const byId = new Map(result.map((n) => [n.id, n]));
    expect(byId.get('a')!.position.x).toBeLessThan(byId.get('b')!.position.x);
    expect(byId.get('b')!.position.x).toBeLessThan(byId.get('c')!.position.x);
  });

  it('lays out a chain top to bottom when direction is TB', () => {
    const nodes = [node('a'), node('b')];
    const result = autoLayout(nodes, [edge('a', 'b')], { direction: 'TB' });
    const byId = new Map(result.map((n) => [n.id, n]));
    expect(byId.get('a')!.position.y).toBeLessThan(byId.get('b')!.position.y);
    expect(byId.get('a')!.position.x).toBe(byId.get('b')!.position.x);
  });

  it('separates siblings in the same layer', () => {
    const nodes = [node('a'), node('b'), node('c')];
    const edges = [edge('a', 'b'), edge('a', 'c')];
    const result = autoLayout(nodes, edges);
    const byId = new Map(result.map((n) => [n.id, n]));
    expect(byId.get('b')!.position.x).toBe(byId.get('c')!.position.x);
    expect(byId.get('b')!.position.y).not.toBe(byId.get('c')!.position.y);
  });

  it('places a node after its deepest predecessor', () => {
    const nodes = [node('a'), node('b'), node('c'), node('d')];
    const edges = [edge('a', 'b'), edge('b', 'd'), edge('a', 'c'), edge('c', 'd'), edge('b', 'c')];
    const result = autoLayout(nodes, edges);
    const byId = new Map(result.map((n) => [n.id, n]));
    expect(byId.get('c')!.position.x).toBeGreaterThan(byId.get('b')!.position.x);
    expect(byId.get('d')!.position.x).toBeGreaterThan(byId.get('c')!.position.x);
  });

  it('does not hang on cycles', () => {
    const nodes = [node('a'), node('b')];
    const edges = [edge('a', 'b'), edge('b', 'a')];
    const result = autoLayout(nodes, edges);
    expect(result).toHaveLength(2);
    expect(result[0].position.x).not.toBe(result[1].position.x);
  });

  it('uses provided sizes for spacing', () => {
    const nodes = [node('a'), node('b')];
    const sizes = new Map([
      ['a', { width: 400, height: 50 }],
      ['b', { width: 100, height: 50 }],
    ]);
    const result = autoLayout(nodes, [edge('a', 'b')], { sizes, layerGap: 100 });
    const byId = new Map(result.map((n) => [n.id, n]));
    expect(byId.get('b')!.position.x).toBe(500);
  });

  describe('nested', () => {
    const child = (id: string, parentId: string): IVisualNode => ({ ...node(id), parentId });
    const sizes = new Map([
      ['a', { width: 100, height: 40 }],
      ['b', { width: 100, height: 40 }],
      ['start', { width: 100, height: 40 }],
      ['end', { width: 100, height: 40 }],
    ]);
    const padding = { top: 30, right: 10, bottom: 10, left: 10 };
    const nodes = [node('start'), node('group'), child('a', 'group'), child('b', 'group'), node('end')];
    const edges = [edge('start', 'a'), edge('a', 'b'), edge('b', 'end')];
    const result = autoLayout(nodes, edges, { direction: 'TB', sizes, padding, layerGap: 50 });
    const byId = new Map(result.map((n) => [n.id, n]));

    it('positions children relative to the container, inside its padding', () => {
      expect(byId.get('a')!.position).toEqual({ x: 10, y: 30 });
      expect(byId.get('b')!.position).toEqual({ x: 10, y: 120 });
    });

    it('orders the container between the nodes its children connect to', () => {
      const y = (id: string) => byId.get(id)!.position.y;
      expect(y('start')).toBeLessThan(y('group'));
      expect(y('group')).toBeLessThan(y('end'));
    });

    it('reserves the container size computed from its children', () => {
      // children span 130 high + 40 padding = 170, so the next layer starts 170 + 50 lower
      expect(byId.get('end')!.position.y - byId.get('group')!.position.y).toBe(220);
      // container is 120 wide and centred on the same axis as the 100 wide nodes
      expect(byId.get('group')!.position.x).toBe(-60);
      expect(byId.get('start')!.position.x).toBe(-50);
    });
  });
});
