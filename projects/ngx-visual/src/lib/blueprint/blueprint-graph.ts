import { autoLayout } from '../auto-layout';
import { buildHierarchy, computeFrames, isAncestor, visibleAncestor } from '../hierarchy';
import { IPadding, IRect, ISize, IVisualEdge, IVisualNode } from '../types';
import {
  BlueprintLinkRoute,
  IBlueprintGraph,
  IBlueprintLink,
  IBlueprintStage,
} from './blueprint.types';

export const BLUEPRINT_NODE_TYPE = 'ngx-blueprint-stage';

export interface IBlueprintGraphOptions {
  stageSize: ISize;
  padding: IPadding;
  layerGap: number;
  nodeGap: number;
  collapsed?: ReadonlySet<string>;
}

const PORTS: Record<BlueprintLinkRoute, { sourcePort: string; targetPort: string }> = {
  flow: { sourcePort: 'out', targetPort: 'in' },
  left: { sourcePort: 'l-out', targetPort: 'l-in' },
  right: { sourcePort: 'r-out', targetPort: 'r-in' },
};

/**
 * Decides how a link travels between two laid-out stages: straight down when
 * the target is below and nothing sits between them, down the left side when
 * something does, and up the right side when the target is not below at all.
 */
export function pickRoute(
  source: IRect,
  target: IRect,
  obstacles: readonly IRect[],
): BlueprintLinkRoute {
  const sourceBottom = source.y + source.height;
  if (target.y < sourceBottom) {
    return 'right';
  }
  const sourceCenter = source.x + source.width / 2;
  const targetCenter = target.x + target.width / 2;
  const left = Math.min(sourceCenter, targetCenter);
  const right = Math.max(sourceCenter, targetCenter);
  const blocked = obstacles.some(
    (o) => o.y < target.y && o.y + o.height > sourceBottom && o.x <= right && o.x + o.width >= left,
  );
  return blocked ? 'left' : 'flow';
}

/** Turns plain stages and links into positioned canvas nodes and routed edges. */
export function buildBlueprintGraph(
  stages: readonly IBlueprintStage[],
  links: readonly IBlueprintLink[],
  options: IBlueprintGraphOptions,
): IBlueprintGraph {
  const collapsed = options.collapsed ?? new Set<string>();
  const ids = new Set(stages.map((s) => s.id));
  const known = links.filter((l) => ids.has(l.source) && ids.has(l.target));

  const sizes = new Map<string, ISize>(stages.map((s) => [s.id, options.stageSize]));
  const nodes = autoLayout(
    stages.map((stage): IVisualNode<IBlueprintStage> => ({
      id: stage.id,
      type: BLUEPRINT_NODE_TYPE,
      position: { x: 0, y: 0 },
      parentId: stage.parentId,
      collapsed: collapsed.has(stage.id),
      data: stage,
    })),
    known.map((l, i) => ({ id: `layout-${i}`, source: l.source, target: l.target })),
    {
      direction: 'TB',
      sizes,
      padding: options.padding,
      layerGap: options.layerGap,
      nodeGap: options.nodeGap,
    },
  ) as IVisualNode<IBlueprintStage>[];

  const hierarchy = buildHierarchy(nodes);
  const frames = computeFrames(hierarchy, sizes, options.padding);
  const visible = nodes.filter((n) => !hierarchy.hidden.has(n.id));

  const edges = new Map<string, IVisualEdge<IBlueprintLink>>();
  for (const link of known) {
    // Links into a collapsed group attach to the group; links wholly inside it disappear.
    const source = visibleAncestor(link.source, hierarchy);
    const target = visibleAncestor(link.target, hierarchy);
    if (source === target && (source !== link.source || target !== link.target)) {
      continue;
    }
    const obstacles = visible
      .filter(
        (n) =>
          n.id !== source &&
          n.id !== target &&
          !isAncestor(n.id, source, hierarchy) &&
          !isAncestor(n.id, target, hierarchy) &&
          !isAncestor(source, n.id, hierarchy) &&
          !isAncestor(target, n.id, hierarchy),
      )
      .map((n) => frames.get(n.id)!);
    const route =
      link.route ??
      (source === target
        ? 'right'
        : pickRoute(frames.get(source)!, frames.get(target)!, obstacles));
    const lifted = source !== link.source || target !== link.target;
    const id = !lifted && link.id !== undefined ? link.id : `${source}>${target}:${route}`;
    const existing = edges.get(id);
    if (existing) {
      // Several hidden links can land on the same pair once a group is collapsed.
      edges.set(id, {
        ...existing,
        label: existing.label ?? link.label,
        animated: existing.animated || !!link.animated,
      });
      continue;
    }
    edges.set(id, {
      id,
      source,
      target,
      ...PORTS[route],
      type: 'step',
      label: link.label,
      animated: !!link.animated,
      data: link,
    });
  }

  return { nodes, edges: [...edges.values()] };
}
