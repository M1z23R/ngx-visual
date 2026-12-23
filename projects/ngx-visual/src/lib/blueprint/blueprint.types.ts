import { IVisualEdge, IVisualNode } from '../types';

export type BlueprintStageKind = 'start' | 'end' | 'stage';
export type BlueprintStageStatus = 'idle' | 'running' | 'done' | 'failed';
export type BlueprintLinkRoute = 'flow' | 'left' | 'right';

export interface IBlueprintStage<T = unknown> {
  id: string;
  name: string;
  /** `start` and `end` get their own icons; everything else is a `stage`. */
  kind?: BlueprintStageKind;
  /** Nests this stage inside another one, which is then drawn as a group. */
  parentId?: string;
  status?: BlueprintStageStatus;
  /** Short text on the right of the card, e.g. "3 runs". Groups default to their stage count. */
  meta?: string;
  /** Group only: line at the bottom of the frame, e.g. "Orchestrated by ...". */
  caption?: string;
  /** Replaces the default icon glyph. */
  icon?: string;
  /** Any CSS colour; tints the icon. */
  color?: string;
  data?: T;
}

export interface IBlueprintLink {
  id?: string;
  source: string;
  target: string;
  label?: string;
  /** Draws the link as a moving dashed line, e.g. for the transition currently running. */
  animated?: boolean;
  /**
   * Where the link runs. Left out, it is chosen for you: straight down when
   * nothing is in the way, down the left side when it skips over stages, and
   * up the right side when it loops back.
   */
  route?: BlueprintLinkRoute;
}

export interface IBlueprintStageContext {
  $implicit: IBlueprintStage;
  selected: boolean;
  group: boolean;
  collapsed: boolean;
  childCount: number;
}

export interface IBlueprintGraph {
  nodes: IVisualNode<IBlueprintStage>[];
  edges: IVisualEdge<IBlueprintLink>[];
}
