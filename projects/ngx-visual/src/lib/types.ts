import { InjectionToken, Signal, TemplateRef, WritableSignal } from '@angular/core';

export interface IPoint {
  x: number;
  y: number;
}

export interface ISize {
  width: number;
  height: number;
}

export interface IRect extends IPoint, ISize {}

export interface IViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface IVisualNode<T = unknown> {
  id: string;
  type: string;
  position: IPoint;
  data?: T;
}

export interface IVisualEdge<T = unknown> {
  id: string;
  source: string;
  sourcePort?: string;
  target: string;
  targetPort?: string;
  label?: string;
  data?: T;
}

export type PortKind = 'input' | 'output';
export type PortSide = 'left' | 'right' | 'top' | 'bottom';

export interface IConnection {
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export type ConnectionValidator = (connection: IConnection) => boolean;

export interface IPortRegistration {
  nodeId: string;
  portId: string;
  kind: PortKind;
  side: PortSide;
  offset: IPoint;
}

export interface IPendingConnection {
  fixedNode: string;
  fixedPort: string;
  fixedKind: PortKind;
  cursorWorld: IPoint;
  editingEdgeId?: string;
}

export interface IConnectionDropEvent {
  fixedNode: string;
  fixedPort: string;
  fixedKind: PortKind;
  worldPosition: IPoint;
  event: PointerEvent;
}

export interface ISelection {
  nodes: string[];
  edges: string[];
}

export interface INodeContextMenuEvent<T = unknown> {
  node: IVisualNode<T>;
  worldPosition: IPoint;
  event: MouseEvent;
}

export interface IEdgeContextMenuEvent<T = unknown> {
  edge: IVisualEdge<T>;
  worldPosition: IPoint;
  event: MouseEvent;
}

export interface ICanvasContextMenuEvent {
  worldPosition: IPoint;
  event: MouseEvent;
}

export interface INodeTemplateContext<T = unknown> {
  $implicit: IVisualNode<T>;
  selected: boolean;
}

export interface IAutoLayoutOptions {
  direction?: 'LR' | 'TB';
  layerGap?: number;
  nodeGap?: number;
  sizes?: ReadonlyMap<string, ISize>;
  defaultSize?: ISize;
}

export interface ICanvasController {
  nodes: WritableSignal<IVisualNode[]>;
  edges: WritableSignal<IVisualEdge[]>;
  viewport: WritableSignal<IViewport>;
  selectedNodeIds: Signal<ReadonlySet<string>>;
  selectedEdgeIds: Signal<ReadonlySet<string>>;
  nodeSizes: Signal<ReadonlyMap<string, ISize>>;
  canvasSize: Signal<ISize>;
  pendingConnection: Signal<IPendingConnection | null>;
  readonlyMode: Signal<boolean>;
  registerPort(registration: IPortRegistration): void;
  unregisterPort(nodeId: string, portId: string): void;
  registerPortMeasurer(nodeId: string, measure: () => void): () => void;
  measureNodePorts(nodeId: string): void;
  setNodeSize(nodeId: string, size: ISize | null): void;
  templateFor(type: string): TemplateRef<INodeTemplateContext> | null;
  startNodeDrag(nodeId: string, event: PointerEvent): void;
  startConnection(nodeId: string, portId: string, kind: PortKind, event: PointerEvent): void;
  isValidTarget(nodeId: string, portId: string, kind: PortKind): boolean;
  selectNode(nodeId: string, additive: boolean): void;
  emitNodeContextMenu(node: IVisualNode, event: MouseEvent): void;
  screenToWorld(point: IPoint): IPoint;
  setViewport(viewport: IViewport): void;
  zoomIn(): void;
  zoomOut(): void;
  fitView(): void;
  undo(): void;
  redo(): void;
  canUndo: Signal<boolean>;
  canRedo: Signal<boolean>;
}

export const NGX_VISUAL_CANVAS = new InjectionToken<ICanvasController>('NGX_VISUAL_CANVAS');
