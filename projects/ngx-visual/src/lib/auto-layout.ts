import { boundsOfRects } from './geometry';
import { DEFAULT_CONTAINER_PADDING, DEFAULT_CONTAINER_SIZE, buildHierarchy } from './hierarchy';
import { IAutoLayoutOptions, IPoint, ISize, IVisualEdge, IVisualNode } from './types';

const DEFAULT_SIZE: ISize = { width: 180, height: 80 };

export function autoLayout(
  nodes: IVisualNode[],
  edges: IVisualEdge[],
  options: IAutoLayoutOptions = {},
): IVisualNode[] {
  if (nodes.length === 0) {
    return nodes;
  }
  const hierarchy = buildHierarchy(nodes);
  if (hierarchy.containers.size === 0) {
    return layoutFlat(nodes, edges, options);
  }

  // Nested graphs are laid out inside-out: each container's children first, so
  // the container's own size is known by the time its level is arranged.
  const defaultSize = options.defaultSize ?? DEFAULT_SIZE;
  const padding = options.padding ?? DEFAULT_CONTAINER_PADDING;
  const sizes = new Map<string, ISize>(options.sizes ?? []);
  const positions = new Map<string, IPoint>();

  // Walks an edge endpoint up to the node that represents it at the given level.
  const liftTo = (id: string, scope: string | null): string | undefined => {
    let cursor: string | undefined = id;
    while (cursor !== undefined) {
      const parent: string | undefined = hierarchy.parentOf.get(cursor);
      if ((parent ?? null) === scope) {
        return cursor;
      }
      cursor = parent;
    }
    return undefined;
  };

  const layoutScope = (scope: string | null): ISize | null => {
    const children = hierarchy.childrenOf.get(scope) ?? [];
    for (const child of children) {
      if (!hierarchy.containers.has(child.id)) {
        continue;
      }
      const inner = layoutScope(child.id);
      if (child.collapsed) {
        sizes.set(child.id, sizes.get(child.id) ?? child.size ?? defaultSize);
      } else {
        sizes.set(child.id, inner ?? child.size ?? DEFAULT_CONTAINER_SIZE);
      }
    }
    if (children.length === 0) {
      return null;
    }
    const scopeEdges: IVisualEdge[] = [];
    for (const edge of edges) {
      const source = liftTo(edge.source, scope);
      const target = liftTo(edge.target, scope);
      if (source !== undefined && target !== undefined && source !== target) {
        scopeEdges.push({ ...edge, source, target });
      }
    }
    const laidOut = layoutFlat(children, scopeEdges, { ...options, sizes });
    if (scope === null) {
      for (const node of laidOut) {
        positions.set(node.id, node.position);
      }
      return null;
    }
    const owner = hierarchy.byId.get(scope)!;
    const pad = owner.padding ?? padding;
    const bounds = boundsOfRects(
      laidOut.map((n) => ({ ...n.position, ...(sizes.get(n.id) ?? defaultSize) })),
    )!;
    for (const node of laidOut) {
      positions.set(node.id, {
        x: node.position.x - bounds.x + pad.left,
        y: node.position.y - bounds.y + pad.top,
      });
    }
    return {
      width: Math.max(bounds.width + pad.left + pad.right, owner.size?.width ?? 0),
      height: Math.max(bounds.height + pad.top + pad.bottom, owner.size?.height ?? 0),
    };
  };
  layoutScope(null);

  return nodes.map((node) => ({ ...node, position: positions.get(node.id) ?? node.position }));
}

function layoutFlat(
  nodes: IVisualNode[],
  edges: IVisualEdge[],
  options: IAutoLayoutOptions = {},
): IVisualNode[] {
  if (nodes.length === 0) {
    return nodes;
  }
  const direction = options.direction ?? 'LR';
  const layerGap = options.layerGap ?? 120;
  const nodeGap = options.nodeGap ?? 40;
  const defaultSize = options.defaultSize ?? DEFAULT_SIZE;
  const sizeOf = (id: string): ISize => options.sizes?.get(id) ?? defaultSize;

  const ids = new Set(nodes.map((n) => n.id));
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target) {
      continue;
    }
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge.target);
    outgoing.set(edge.source, list);
  }

  const layerOf = new Map<string, number>();
  const inStack = new Set<string>();
  const assign = (id: string, layer: number): void => {
    if (inStack.has(id)) {
      return;
    }
    const current = layerOf.get(id);
    if (current !== undefined && current >= layer) {
      return;
    }
    layerOf.set(id, layer);
    inStack.add(id);
    for (const next of outgoing.get(id) ?? []) {
      assign(next, layer + 1);
    }
    inStack.delete(id);
  };
  const hasIncoming = new Set(
    edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => e.target),
  );
  for (const node of nodes) {
    if (!hasIncoming.has(node.id)) {
      assign(node.id, 0);
    }
  }
  for (const node of nodes) {
    if (!layerOf.has(node.id)) {
      assign(node.id, 0);
    }
  }

  const layers: string[][] = [];
  for (const node of nodes) {
    const layer = layerOf.get(node.id)!;
    (layers[layer] ??= []).push(node.id);
  }

  const orderOf = new Map<string, number>();
  layers.forEach((layer) => layer.forEach((id, i) => orderOf.set(id, i)));
  const incoming = new Map<string, string[]>();
  for (const [source, targets] of outgoing) {
    for (const target of targets) {
      const list = incoming.get(target) ?? [];
      list.push(source);
      incoming.set(target, list);
    }
  }
  const sortByBarycenter = (layer: string[], neighborsOf: Map<string, string[]>): void => {
    const scores = new Map<string, number>();
    for (const id of layer) {
      const neighbors = neighborsOf.get(id) ?? [];
      const values = neighbors
        .map((n) => orderOf.get(n))
        .filter((v): v is number => v !== undefined);
      scores.set(
        id,
        values.length > 0
          ? values.reduce((a, b) => a + b, 0) / values.length
          : (orderOf.get(id) ?? 0),
      );
    }
    layer.sort((a, b) => scores.get(a)! - scores.get(b)!);
    layer.forEach((id, i) => orderOf.set(id, i));
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < layers.length; i++) {
      sortByBarycenter(layers[i], incoming);
    }
    for (let i = layers.length - 2; i >= 0; i--) {
      sortByBarycenter(layers[i], outgoing);
    }
  }

  const horizontal = direction === 'LR';
  const mainSize = (s: ISize): number => (horizontal ? s.width : s.height);
  const crossSize = (s: ISize): number => (horizontal ? s.height : s.width);

  const layerMain: number[] = [];
  let mainOffset = 0;
  for (const layer of layers) {
    layerMain.push(mainOffset);
    const extent = Math.max(...layer.map((id) => mainSize(sizeOf(id))));
    mainOffset += extent + layerGap;
  }

  const positions = new Map<string, { x: number; y: number }>();
  layers.forEach((layer, layerIndex) => {
    const total =
      layer.reduce((sum, id) => sum + crossSize(sizeOf(id)), 0) + nodeGap * (layer.length - 1);
    let crossOffset = -total / 2;
    for (const id of layer) {
      const size = sizeOf(id);
      positions.set(
        id,
        horizontal
          ? { x: layerMain[layerIndex], y: crossOffset }
          : { x: crossOffset, y: layerMain[layerIndex] },
      );
      crossOffset += crossSize(size) + nodeGap;
    }
  });

  return nodes.map((node) => ({ ...node, position: positions.get(node.id) ?? node.position }));
}
