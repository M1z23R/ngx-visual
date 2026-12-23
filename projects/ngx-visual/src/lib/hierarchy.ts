import { boundsOfRects } from './geometry';
import { IPadding, IPoint, IRect, ISize, IVisualNode } from './types';

export const DEFAULT_NODE_SIZE: ISize = { width: 180, height: 80 };
export const DEFAULT_CONTAINER_SIZE: ISize = { width: 240, height: 140 };
export const DEFAULT_CONTAINER_PADDING: IPadding = { top: 48, right: 24, bottom: 24, left: 24 };

export interface IHierarchy {
  byId: Map<string, IVisualNode>;
  /** Parent of each nested node. Missing parents and parent cycles are treated as top level. */
  parentOf: Map<string, string>;
  /** Children per parent id; top-level nodes are under `null`. */
  childrenOf: Map<string | null, IVisualNode[]>;
  depthOf: Map<string, number>;
  /** Nodes that have children or are flagged `container`. */
  containers: Set<string>;
  /** Nodes that sit inside a collapsed container. */
  hidden: Set<string>;
}

export function buildHierarchy(nodes: IVisualNode[]): IHierarchy {
  const byId = new Map<string, IVisualNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const parentOf = new Map<string, string>();
  for (const node of nodes) {
    const parentId = node.parentId;
    if (parentId === undefined || parentId === node.id || !byId.has(parentId)) {
      continue;
    }
    let cursor: string | undefined = parentId;
    const seen = new Set<string>([node.id]);
    let cyclic = false;
    while (cursor !== undefined) {
      if (seen.has(cursor)) {
        cyclic = true;
        break;
      }
      seen.add(cursor);
      const next: string | undefined = byId.get(cursor)?.parentId;
      cursor = next !== undefined && byId.has(next) ? next : undefined;
    }
    if (!cyclic) {
      parentOf.set(node.id, parentId);
    }
  }

  const childrenOf = new Map<string | null, IVisualNode[]>();
  const containers = new Set<string>();
  for (const node of nodes) {
    const parentId = parentOf.get(node.id) ?? null;
    const list = childrenOf.get(parentId) ?? [];
    list.push(node);
    childrenOf.set(parentId, list);
    if (parentId !== null) {
      containers.add(parentId);
    }
    if (node.container) {
      containers.add(node.id);
    }
  }

  const depthOf = new Map<string, number>();
  const hidden = new Set<string>();
  const visit = (parentId: string | null, depth: number, concealed: boolean): void => {
    for (const child of childrenOf.get(parentId) ?? []) {
      depthOf.set(child.id, depth);
      if (concealed) {
        hidden.add(child.id);
      }
      visit(child.id, depth + 1, concealed || !!child.collapsed);
    }
  };
  visit(null, 0, false);

  return { byId, parentOf, childrenOf, depthOf, containers, hidden };
}

/** The ids plus everything nested inside them. */
export function withDescendants(ids: Iterable<string>, hierarchy: IHierarchy): Set<string> {
  const result = new Set<string>();
  const add = (id: string): void => {
    if (result.has(id)) {
      return;
    }
    result.add(id);
    for (const child of hierarchy.childrenOf.get(id) ?? []) {
      add(child.id);
    }
  };
  for (const id of ids) {
    add(id);
  }
  return result;
}

/** The node itself, or the collapsed container that is standing in for it. */
export function visibleAncestor(id: string, hierarchy: IHierarchy): string {
  let current = id;
  while (hierarchy.hidden.has(current)) {
    const parent = hierarchy.parentOf.get(current);
    if (parent === undefined) {
      break;
    }
    current = parent;
  }
  return current;
}

export function isAncestor(ancestorId: string, id: string, hierarchy: IHierarchy): boolean {
  let cursor = hierarchy.parentOf.get(id);
  while (cursor !== undefined) {
    if (cursor === ancestorId) {
      return true;
    }
    cursor = hierarchy.parentOf.get(cursor);
  }
  return false;
}

/**
 * World-space rectangle of every node. Positions of nested nodes are relative
 * to their parent's position; an open container's rectangle wraps its children
 * plus padding.
 */
export function computeFrames(
  hierarchy: IHierarchy,
  sizes: ReadonlyMap<string, ISize>,
  padding: IPadding = DEFAULT_CONTAINER_PADDING,
): Map<string, IRect> {
  const frames = new Map<string, IRect>();

  const place = (node: IVisualNode, parentOrigin: IPoint): IRect => {
    const origin = { x: parentOrigin.x + node.position.x, y: parentOrigin.y + node.position.y };
    const children = hierarchy.childrenOf.get(node.id) ?? [];
    const childFrames = children.map((child) => place(child, origin));

    let frame: IRect;
    if (!hierarchy.containers.has(node.id)) {
      frame = { ...origin, ...(sizes.get(node.id) ?? DEFAULT_NODE_SIZE) };
    } else {
      const pad = node.padding ?? padding;
      const bounds = boundsOfRects(childFrames);
      const x = bounds ? bounds.x - pad.left : origin.x;
      const y = bounds ? bounds.y - pad.top : origin.y;
      if (node.collapsed) {
        frame = { x, y, ...(sizes.get(node.id) ?? node.size ?? DEFAULT_NODE_SIZE) };
      } else if (bounds) {
        frame = {
          x,
          y,
          width: Math.max(bounds.x + bounds.width + pad.right - x, node.size?.width ?? 0),
          height: Math.max(bounds.y + bounds.height + pad.bottom - y, node.size?.height ?? 0),
        };
      } else {
        frame = { x, y, ...(node.size ?? DEFAULT_CONTAINER_SIZE) };
      }
    }
    frames.set(node.id, frame);
    return frame;
  };

  for (const root of hierarchy.childrenOf.get(null) ?? []) {
    place(root, { x: 0, y: 0 });
  }
  return frames;
}
