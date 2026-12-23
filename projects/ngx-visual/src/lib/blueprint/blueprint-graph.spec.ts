import { describe, expect, it } from 'vitest';
import { IRect } from '../types';
import { buildBlueprintGraph, pickRoute } from './blueprint-graph';
import { IBlueprintLink, IBlueprintStage } from './blueprint.types';

const rect = (x: number, y: number, width = 100, height = 40): IRect => ({ x, y, width, height });

describe('pickRoute', () => {
  const cases: {
    name: string;
    source: IRect;
    target: IRect;
    obstacles: IRect[];
    expected: string;
  }[] = [
    {
      name: 'target directly below',
      source: rect(0, 0),
      target: rect(0, 80),
      obstacles: [],
      expected: 'flow',
    },
    {
      name: 'target below and to the side',
      source: rect(0, 0),
      target: rect(200, 80),
      obstacles: [],
      expected: 'flow',
    },
    {
      name: 'a stage sits between them',
      source: rect(0, 0),
      target: rect(0, 160),
      obstacles: [rect(0, 80)],
      expected: 'left',
    },
    {
      name: 'a stage beside the path does not block it',
      source: rect(0, 0),
      target: rect(0, 160),
      obstacles: [rect(300, 80)],
      expected: 'flow',
    },
    {
      name: 'target above the source',
      source: rect(0, 160),
      target: rect(0, 0),
      obstacles: [],
      expected: 'right',
    },
    {
      name: 'target level with the source',
      source: rect(0, 0),
      target: rect(200, 0),
      obstacles: [],
      expected: 'right',
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      expect(pickRoute(c.source, c.target, c.obstacles)).toBe(c.expected);
    });
  }
});

describe('buildBlueprintGraph', () => {
  const options = {
    stageSize: { width: 200, height: 40 },
    padding: { top: 50, right: 60, bottom: 40, left: 60 },
    layerGap: 30,
    nodeGap: 40,
  };
  const stages: IBlueprintStage[] = [
    { id: 'start', name: 'Start', kind: 'start' },
    { id: 'work', name: 'work' },
    { id: 'spec', name: 'spec', parentId: 'work' },
    { id: 'build', name: 'build', parentId: 'work' },
    { id: 'review', name: 'review', parentId: 'work' },
    { id: 'end', name: 'End', kind: 'end' },
  ];
  const links: IBlueprintLink[] = [
    { source: 'start', target: 'spec' },
    { source: 'spec', target: 'build' },
    { source: 'build', target: 'review' },
    { source: 'review', target: 'build', label: 'changes' },
    { source: 'spec', target: 'review' },
    { source: 'review', target: 'end' },
    { source: 'start', target: 'end' },
    { source: 'start', target: 'ghost' },
  ];
  const ports = (graph: ReturnType<typeof buildBlueprintGraph>) =>
    Object.fromEntries(graph.edges.map((e) => [`${e.source}>${e.target}`, e.sourcePort]));

  it('routes forward, skipping and looping links through different ports', () => {
    const graph = buildBlueprintGraph(stages, links, options);
    expect(ports(graph)).toEqual({
      'start>spec': 'out',
      'spec>build': 'out',
      'build>review': 'out',
      'review>build': 'r-out',
      'spec>review': 'l-out',
      'review>end': 'out',
      'start>end': 'l-out',
    });
    expect(graph.edges.every((e) => e.type === 'step')).toBe(true);
  });

  it('nests stages and lays them out top to bottom', () => {
    const graph = buildBlueprintGraph(stages, links, options);
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    expect(byId.get('spec')!.parentId).toBe('work');
    expect(byId.get('spec')!.position).toEqual({ x: 60, y: 50 });
    expect(byId.get('build')!.position).toEqual({ x: 60, y: 120 });
    expect(byId.get('start')!.position.y).toBeLessThan(byId.get('work')!.position.y);
    expect(byId.get('work')!.position.y).toBeLessThan(byId.get('end')!.position.y);
  });

  it('reattaches links to a collapsed group and drops the ones inside it', () => {
    const graph = buildBlueprintGraph(stages, links, { ...options, collapsed: new Set(['work']) });
    expect(ports(graph)).toEqual({
      'start>work': 'out',
      'work>end': 'out',
      'start>end': 'l-out',
    });
    expect(graph.nodes.find((n) => n.id === 'work')!.collapsed).toBe(true);
  });

  it('keeps a caller-supplied id, routes an explicit route, and loops a self link', () => {
    const graph = buildBlueprintGraph(
      stages,
      [
        { id: 'mine', source: 'start', target: 'end', route: 'right', animated: true },
        { source: 'build', target: 'build' },
      ],
      options,
    );
    expect(graph.edges.map((e) => [e.id, e.sourcePort, e.animated])).toEqual([
      ['mine', 'r-out', true],
      ['build>build:right', 'r-out', false],
    ]);
  });
});
