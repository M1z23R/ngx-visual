import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  TemplateRef,
  ViewEncapsulation,
  afterNextRender,
  computed,
  contentChildren,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  ConnectionValidator,
  IAutoLayoutOptions,
  ICanvasContextMenuEvent,
  ICanvasController,
  IConnection,
  IConnectionDropEvent,
  EdgeType,
  IPadding,
  IEdgeContextMenuEvent,
  INodeContextMenuEvent,
  INodeTemplateContext,
  IPendingConnection,
  IPoint,
  IPortRegistration,
  IRect,
  ISelection,
  ISize,
  IViewport,
  IVisualEdge,
  IVisualNode,
  NGX_VISUAL_CANVAS,
  PortKind,
  PortSide,
} from './types';
import {
  bezierMidpoint,
  bezierPath,
  boundsOfRects,
  clamp,
  normalizedRect,
  rectsIntersect,
  snapPoint,
} from './geometry';
import { autoLayout } from './auto-layout';
import {
  DEFAULT_CONTAINER_PADDING,
  DEFAULT_NODE_SIZE,
  buildHierarchy,
  computeFrames,
  isAncestor,
  visibleAncestor,
  withDescendants,
} from './hierarchy';
import { ILaneItem, assignLanes, polylineMidpoint, roundedPath, stepPoints } from './routing';
import { trackPointer } from './pointer';
import { uid } from './uid';
import { NodeTypeTemplateDirective } from './node-template.directive';
import { VisualNodeComponent } from './node.component';

interface IEndpoint {
  pos: IPoint;
  side: PortSide;
}

interface IEdgeView {
  edge: IVisualEdge;
  path: string;
  selected: boolean;
  active: boolean;
  marker: string;
  source: IPoint;
  target: IPoint;
  label: IPoint;
}

interface ISnapshot {
  nodes: IVisualNode[];
  edges: IVisualEdge[];
}

const HISTORY_LIMIT = 100;
const OPPOSITE_SIDE: Record<PortSide, PortSide> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

let instanceCounter = 0;

@Component({
  selector: 'ngx-visual',
  imports: [VisualNodeComponent],
  templateUrl: './canvas.component.html',
  styleUrl: './canvas.component.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NGX_VISUAL_CANVAS, useExisting: NgxVisualComponent }],
  host: {
    class: 'ngx-visual',
    tabindex: '0',
    '[style.background-size]': 'backgroundSize()',
    '[style.background-position]': 'backgroundPosition()',
    '(wheel)': 'onWheel($event)',
    '(pointerdown)': 'onCanvasPointerDown($event)',
    '(pointermove)': 'onHostPointerMove($event)',
    '(keydown)': 'onKeydown($event)',
    '(contextmenu)': 'onCanvasContextMenu($event)',
  },
})
export class NgxVisualComponent implements ICanvasController {
  readonly nodes = model<IVisualNode[]>([]);
  readonly edges = model<IVisualEdge[]>([]);
  readonly viewport = model<IViewport>({ x: 0, y: 0, zoom: 1 });

  readonly minZoom = input(0.1);
  readonly maxZoom = input(2.5);
  readonly snapToGrid = input(false);
  readonly gridSize = input(20);
  readonly panOnDrag = input(true);
  readonly readonlyMode = input(false, { alias: 'readonly' });
  readonly showArrows = input(true);
  readonly showGrid = input(true);
  readonly nativeContextMenu = input(false);
  readonly connectionValidator = input<ConnectionValidator | undefined>(undefined);
  readonly edgeType = input<EdgeType>('bezier');
  readonly edgeRadius = input(8);
  readonly edgeOffset = input(24);
  readonly edgeLaneGap = input(12);
  readonly highlightConnected = input(false);
  readonly containerPadding = input<IPadding>(DEFAULT_CONTAINER_PADDING);
  readonly fitViewOnInit = input(false);

  readonly connect = output<IVisualEdge>();
  readonly connectionDrop = output<IConnectionDropEvent>();
  readonly nodeContextMenu = output<INodeContextMenuEvent>();
  readonly edgeContextMenu = output<IEdgeContextMenuEvent>();
  readonly canvasContextMenu = output<ICanvasContextMenuEvent>();
  readonly selectionChange = output<ISelection>();
  readonly deleted = output<ISelection>();

  private readonly templates = contentChildren(NodeTypeTemplateDirective);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly markerId = `ngx-visual-arrow-${instanceCounter++}`;

  readonly selectedNodeIds = signal<ReadonlySet<string>>(new Set());
  readonly selectedEdgeIds = signal<ReadonlySet<string>>(new Set());
  readonly nodeSizes = signal<ReadonlyMap<string, ISize>>(new Map());
  readonly canvasSize = signal<ISize>({ width: 0, height: 0 });
  readonly pendingConnection = signal<IPendingConnection | null>(null);
  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  private readonly ports = signal<ReadonlyMap<string, IPortRegistration>>(new Map());
  private readonly undoStack = signal<ISnapshot[]>([]);
  private readonly redoStack = signal<ISnapshot[]>([]);
  private readonly clipboard = signal<ISnapshot | null>(null);
  private readonly boxRect = signal<IRect | null>(null);
  private readonly hoveredNodeId = signal<string | null>(null);
  private lastPointerWorld: IPoint | null = null;
  private pasteCount = 0;

  readonly readonly = computed(() => this.readonlyMode());

  private readonly hierarchy = computed(() => buildHierarchy(this.nodes()));

  readonly nodeFrames = computed<ReadonlyMap<string, IRect>>(() =>
    computeFrames(this.hierarchy(), this.nodeSizes(), this.containerPadding()),
  );

  readonly visibleNodes = computed(() => {
    const hidden = this.hierarchy().hidden;
    return hidden.size === 0 ? this.nodes() : this.nodes().filter((n) => !hidden.has(n.id));
  });

  readonly containerNodes = computed(() => {
    const containers = this.hierarchy().containers;
    return this.visibleNodes().filter((n) => containers.has(n.id));
  });

  readonly leafNodes = computed(() => {
    const containers = this.hierarchy().containers;
    return this.visibleNodes().filter((n) => !containers.has(n.id));
  });

  private readonly templateMap = computed(() => {
    const map = new Map<string, TemplateRef<INodeTemplateContext>>();
    for (const tpl of this.templates()) {
      map.set(tpl.ngxNodeType(), tpl.templateRef);
    }
    return map;
  });

  readonly viewportTransform = computed(() => {
    const { x, y, zoom } = this.viewport();
    return `translate(${x}px, ${y}px) scale(${zoom})`;
  });

  readonly backgroundSize = computed(() => {
    if (!this.showGrid()) {
      return '0 0';
    }
    const size = this.gridSize() * this.viewport().zoom;
    return `${size}px ${size}px`;
  });

  readonly backgroundPosition = computed(() => {
    const { x, y } = this.viewport();
    return `${x}px ${y}px`;
  });

  readonly edgeViews = computed<IEdgeView[]>(() => {
    const selected = this.selectedEdgeIds();
    const editingEdgeId = this.pendingConnection()?.editingEdgeId;
    const hierarchy = this.hierarchy();
    const defaultType = this.edgeType();
    const offset = this.edgeOffset();
    const laneGap = this.edgeLaneGap();

    let activeNodes: Set<string> | null = null;
    if (this.highlightConnected()) {
      activeNodes = new Set(this.selectedNodeIds());
      const hovered = this.hoveredNodeId();
      if (hovered !== null) {
        activeNodes.add(hovered);
      }
    }

    const resolved: {
      edge: IVisualEdge;
      type: EdgeType;
      source: IEndpoint;
      target: IEndpoint;
      sourceNode: string;
      targetNode: string;
    }[] = [];
    for (const edge of this.edges()) {
      if (edge.id === editingEdgeId) {
        continue;
      }
      const sourceNode = visibleAncestor(edge.source, hierarchy);
      const targetNode = visibleAncestor(edge.target, hierarchy);
      if (sourceNode === targetNode && (sourceNode !== edge.source || targetNode !== edge.target)) {
        continue;
      }
      const source = this.resolveEndpoint(edge.source, edge.sourcePort, 'output');
      const target = this.resolveEndpoint(edge.target, edge.targetPort, 'input');
      if (!source || !target) {
        continue;
      }
      resolved.push({
        edge,
        type: edge.type ?? defaultType,
        source,
        target,
        sourceNode,
        targetNode,
      });
    }

    // Step edges whose ports face the same way share a channel beside the nodes;
    // give each its own lane there.
    const gutters = new Map<string, number>();
    const laneItems: (ILaneItem & { side: PortSide })[] = [];
    for (const r of resolved) {
      if (r.type !== 'step' || r.source.side !== r.target.side) {
        continue;
      }
      const side = r.source.side;
      const horizontal = side === 'left' || side === 'right';
      const along = (p: IPoint) => (horizontal ? p.y : p.x);
      laneItems.push({
        id: r.edge.id,
        side,
        start: Math.min(along(r.source.pos), along(r.target.pos)),
        end: Math.max(along(r.source.pos), along(r.target.pos)),
        base: this.channelBase(r.source.pos, r.target.pos, side, r.sourceNode, r.targetNode),
      });
    }
    for (const side of ['left', 'right', 'top', 'bottom'] as PortSide[]) {
      const items = laneItems.filter((item) => item.side === side);
      if (items.length === 0) {
        continue;
      }
      const lanes = assignLanes(items);
      const sign = side === 'right' || side === 'bottom' ? 1 : -1;
      for (const item of items) {
        gutters.set(item.id, item.base + sign * (offset + lanes.get(item.id)! * laneGap));
      }
    }

    const views: IEdgeView[] = [];
    for (const r of resolved) {
      const isSelected = selected.has(r.edge.id);
      const active =
        activeNodes !== null &&
        (activeNodes.has(r.edge.source) ||
          activeNodes.has(r.edge.target) ||
          activeNodes.has(r.sourceNode) ||
          activeNodes.has(r.targetNode));
      const { path, label } = this.buildEdgePath(
        r.type,
        r.source,
        r.target,
        gutters.get(r.edge.id),
      );
      views.push({
        edge: r.edge,
        path,
        selected: isSelected,
        active,
        marker: this.markerId + (isSelected ? '-selected' : active ? '-active' : ''),
        source: r.source.pos,
        target: r.target.pos,
        label,
      });
    }
    // Highlighted edges are drawn last so they are not cut by the plain ones.
    const rank = (view: IEdgeView) => (view.selected ? 2 : view.active ? 1 : 0);
    return views.sort((a, b) => rank(a) - rank(b));
  });

  readonly selectedEdgeViews = computed(() => this.edgeViews().filter((ev) => ev.selected));

  readonly pendingPath = computed<string | null>(() => {
    const pending = this.pendingConnection();
    if (!pending) {
      return null;
    }
    const fixed = this.resolveEndpoint(pending.fixedNode, pending.fixedPort, pending.fixedKind);
    if (!fixed) {
      return null;
    }
    const cursor: IEndpoint = { pos: pending.cursorWorld, side: OPPOSITE_SIDE[fixed.side] };
    const type = this.edgeType();
    return pending.fixedKind === 'output'
      ? this.buildEdgePath(type, fixed, cursor).path
      : this.buildEdgePath(type, cursor, fixed).path;
  });

  readonly boxScreenRect = computed<IRect | null>(() => {
    const box = this.boxRect();
    if (!box) {
      return null;
    }
    const { x, y, zoom } = this.viewport();
    return {
      x: box.x * zoom + x,
      y: box.y * zoom + y,
      width: box.width * zoom,
      height: box.height * zoom,
    };
  });

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      const observer = new ResizeObserver(() => {
        this.canvasSize.set({ width: el.clientWidth, height: el.clientHeight });
      });
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });

    effect(() => {
      const nodeIds = new Set(this.nodes().map((n) => n.id));
      const edgeIds = new Set(this.edges().map((e) => e.id));
      untracked(() => {
        this.pruneSelection(this.selectedNodeIds, nodeIds);
        this.pruneSelection(this.selectedEdgeIds, edgeIds);
      });
    });

    // Fit once, as soon as the canvas and every rendered node have been measured.
    let fitted = false;
    effect(() => {
      if (fitted || !this.fitViewOnInit()) {
        return;
      }
      const visible = this.visibleNodes();
      const sizes = this.nodeSizes();
      if (
        this.canvasSize().width === 0 ||
        visible.length === 0 ||
        visible.some((n) => !sizes.has(n.id))
      ) {
        return;
      }
      fitted = true;
      untracked(() => this.fitView());
    });

    let lastEmitted = '';
    effect(() => {
      const selection = this.currentSelection();
      const key = JSON.stringify(selection);
      if (key !== lastEmitted) {
        lastEmitted = key;
        this.selectionChange.emit(selection);
      }
    });
  }

  templateFor(type: string): TemplateRef<INodeTemplateContext> | null {
    return this.templateMap().get(type) ?? null;
  }

  registerPort(registration: IPortRegistration): void {
    const key = `${registration.nodeId}:${registration.portId}`;
    const map = new Map(this.ports());
    map.set(key, registration);
    this.ports.set(map);
  }

  private readonly portMeasurers = new Map<string, Set<() => void>>();

  registerPortMeasurer(nodeId: string, measure: () => void): () => void {
    let set = this.portMeasurers.get(nodeId);
    if (!set) {
      set = new Set();
      this.portMeasurers.set(nodeId, set);
    }
    set.add(measure);
    return () => {
      set.delete(measure);
      if (set.size === 0) {
        this.portMeasurers.delete(nodeId);
      }
    };
  }

  measureNodePorts(nodeId: string): void {
    for (const measure of this.portMeasurers.get(nodeId) ?? []) {
      measure();
    }
  }

  unregisterPort(nodeId: string, portId: string): void {
    const key = `${nodeId}:${portId}`;
    if (!this.ports().has(key)) {
      return;
    }
    const map = new Map(this.ports());
    map.delete(key);
    this.ports.set(map);
  }

  setNodeSize(nodeId: string, size: ISize | null): void {
    const map = new Map(this.nodeSizes());
    if (size) {
      const existing = map.get(nodeId);
      if (existing && existing.width === size.width && existing.height === size.height) {
        return;
      }
      map.set(nodeId, size);
    } else {
      if (!map.has(nodeId)) {
        return;
      }
      map.delete(nodeId);
    }
    this.nodeSizes.set(map);
  }

  screenToWorld(point: IPoint): IPoint {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const { x, y, zoom } = this.viewport();
    return {
      x: (point.x - rect.left - x) / zoom,
      y: (point.y - rect.top - y) / zoom,
    };
  }

  worldToScreen(point: IPoint): IPoint {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const { x, y, zoom } = this.viewport();
    return {
      x: point.x * zoom + x + rect.left,
      y: point.y * zoom + y + rect.top,
    };
  }

  setViewport(viewport: IViewport): void {
    this.viewport.set({
      ...viewport,
      zoom: clamp(viewport.zoom, this.minZoom(), this.maxZoom()),
    });
  }

  zoomIn(): void {
    this.zoomAtCenter(this.viewport().zoom * 1.2);
  }

  zoomOut(): void {
    this.zoomAtCenter(this.viewport().zoom / 1.2);
  }

  fitView(padding = 60): void {
    const bounds = this.graphBounds();
    const { width, height } = this.canvasSize();
    if (!bounds || width === 0 || height === 0) {
      this.viewport.set({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const zoom = clamp(
      Math.min(
        (width - padding * 2) / Math.max(bounds.width, 1),
        (height - padding * 2) / Math.max(bounds.height, 1),
      ),
      this.minZoom(),
      this.maxZoom(),
    );
    this.viewport.set({
      x: width / 2 - (bounds.x + bounds.width / 2) * zoom,
      y: height / 2 - (bounds.y + bounds.height / 2) * zoom,
      zoom,
    });
  }

  graphBounds(): IRect | null {
    return boundsOfRects(this.visibleNodes().map((node) => this.nodeRect(node)));
  }

  nodeRect(node: IVisualNode): IRect {
    return (
      this.nodeFrames().get(node.id) ?? {
        ...node.position,
        ...(this.nodeSizes().get(node.id) ?? DEFAULT_NODE_SIZE),
      }
    );
  }

  isContainer(nodeId: string): boolean {
    return this.hierarchy().containers.has(nodeId);
  }

  childCount(nodeId: string): number {
    return this.hierarchy().childrenOf.get(nodeId)?.length ?? 0;
  }

  nodeDepth(nodeId: string): number {
    return this.hierarchy().depthOf.get(nodeId) ?? 0;
  }

  setHoveredNode(nodeId: string | null): void {
    this.hoveredNodeId.set(nodeId);
  }

  /** Opens or closes a container. Works in read-only mode; it changes the view, not the graph. */
  toggleCollapsed(nodeId: string): void {
    if (!this.isContainer(nodeId)) {
      return;
    }
    if (!this.readonly()) {
      this.pushHistory();
    }
    this.nodes.set(
      this.nodes().map((n) => (n.id === nodeId ? { ...n, collapsed: !n.collapsed } : n)),
    );
  }

  selectAll(): void {
    this.selectedNodeIds.set(new Set(this.nodes().map((n) => n.id)));
    this.selectedEdgeIds.set(new Set(this.edges().map((e) => e.id)));
  }

  clearSelection(): void {
    this.selectedNodeIds.set(new Set());
    this.selectedEdgeIds.set(new Set());
  }

  selectNode(nodeId: string, additive: boolean): void {
    if (additive) {
      const next = new Set(this.selectedNodeIds());
      next.add(nodeId);
      this.selectedNodeIds.set(next);
    } else {
      this.selectedNodeIds.set(new Set([nodeId]));
      this.selectedEdgeIds.set(new Set());
    }
  }

  selectEdge(edgeId: string, additive: boolean): void {
    if (additive) {
      const next = new Set(this.selectedEdgeIds());
      if (next.has(edgeId)) {
        next.delete(edgeId);
      } else {
        next.add(edgeId);
      }
      this.selectedEdgeIds.set(next);
    } else {
      this.selectedEdgeIds.set(new Set([edgeId]));
      this.selectedNodeIds.set(new Set());
    }
  }

  deleteSelection(): void {
    if (this.readonly()) {
      return;
    }
    const nodeIds = withDescendants(this.selectedNodeIds(), this.hierarchy());
    const edgeIds = this.selectedEdgeIds();
    if (nodeIds.size === 0 && edgeIds.size === 0) {
      return;
    }
    this.pushHistory();
    const removedEdges = this.edges().filter(
      (e) => edgeIds.has(e.id) || nodeIds.has(e.source) || nodeIds.has(e.target),
    );
    this.nodes.set(this.nodes().filter((n) => !nodeIds.has(n.id)));
    this.edges.set(this.edges().filter((e) => !removedEdges.includes(e)));
    this.deleted.emit({ nodes: [...nodeIds], edges: removedEdges.map((e) => e.id) });
    this.clearSelection();
  }

  copySelection(): void {
    const nodeIds = withDescendants(this.selectedNodeIds(), this.hierarchy());
    if (nodeIds.size === 0) {
      return;
    }
    this.clipboard.set({
      nodes: structuredClone(this.nodes().filter((n) => nodeIds.has(n.id))),
      edges: structuredClone(
        this.edges().filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)),
      ),
    });
    this.pasteCount = 0;
  }

  cutSelection(): void {
    if (this.readonly()) {
      return;
    }
    this.copySelection();
    this.deleteSelection();
  }

  paste(): void {
    if (this.readonly()) {
      return;
    }
    const clip = this.clipboard();
    if (!clip || clip.nodes.length === 0) {
      return;
    }
    this.pasteCount++;
    // Only the copied nodes whose parent was not copied are moved; nested ones follow.
    const clipIds = new Set(clip.nodes.map((n) => n.id));
    const isRoot = (n: IVisualNode) => n.parentId === undefined || !clipIds.has(n.parentId);
    const frames = this.nodeFrames();
    const anchor = boundsOfRects(
      clip.nodes
        .filter(isRoot)
        .map((n) => ({ ...(frames.get(n.id) ?? n.position), width: 0, height: 0 })),
    )!;
    const target = this.lastPointerWorld ?? { x: anchor.x + 40, y: anchor.y + 40 };
    const dx = target.x - anchor.x + (this.pasteCount - 1) * 24;
    const dy = target.y - anchor.y + (this.pasteCount - 1) * 24;
    const idMap = new Map<string, string>();
    for (const node of clip.nodes) {
      idMap.set(node.id, uid());
    }
    const existing = new Set(this.nodes().map((n) => n.id));
    const newNodes = clip.nodes.map((node) => {
      const copy: IVisualNode = { ...structuredClone(node), id: idMap.get(node.id)! };
      if (isRoot(node)) {
        copy.position = { x: node.position.x + dx, y: node.position.y + dy };
        if (copy.parentId !== undefined && !existing.has(copy.parentId)) {
          delete copy.parentId;
        }
      } else {
        copy.parentId = idMap.get(node.parentId!);
      }
      return copy;
    });
    const newEdges = clip.edges.map((edge) => ({
      ...structuredClone(edge),
      id: uid(),
      source: idMap.get(edge.source)!,
      target: idMap.get(edge.target)!,
    }));
    this.pushHistory();
    this.nodes.set([...this.nodes(), ...newNodes]);
    this.edges.set([...this.edges(), ...newEdges]);
    this.selectedNodeIds.set(new Set(newNodes.map((n) => n.id)));
    this.selectedEdgeIds.set(new Set());
  }

  pushHistory(): void {
    this.undoStack.update((stack) => [...stack.slice(-HISTORY_LIMIT + 1), this.snapshot()]);
    this.redoStack.set([]);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) {
      return;
    }
    const snapshot = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.redoStack.update((redo) => [...redo, this.snapshot()]);
    this.applySnapshot(snapshot);
  }

  redo(): void {
    const stack = this.redoStack();
    if (stack.length === 0) {
      return;
    }
    const snapshot = stack[stack.length - 1];
    this.redoStack.set(stack.slice(0, -1));
    this.undoStack.update((undo) => [...undo, this.snapshot()]);
    this.applySnapshot(snapshot);
  }

  applyAutoLayout(options: IAutoLayoutOptions = {}): void {
    if (this.readonly()) {
      return;
    }
    this.pushHistory();
    this.nodes.set(
      autoLayout(this.nodes(), this.edges(), {
        sizes: this.nodeSizes(),
        padding: this.containerPadding(),
        ...options,
      }),
    );
    this.fitView();
  }

  isValidTarget(nodeId: string, portId: string, kind: PortKind): boolean {
    const pending = this.pendingConnection();
    if (!pending || kind === pending.fixedKind) {
      return false;
    }
    return this.validateConnection(this.buildConnection(pending, nodeId, portId));
  }

  startNodeDrag(nodeId: string, event: PointerEvent): void {
    this.host.nativeElement.focus({ preventScroll: true });
    const additive = event.shiftKey;
    const wasSelected = this.selectedNodeIds().has(nodeId);
    if (!wasSelected) {
      this.selectNode(nodeId, additive);
    } else if (additive) {
      // toggled off on pointerup if no drag happened
    }
    if (this.readonly()) {
      return;
    }
    const startClient = { x: event.clientX, y: event.clientY };
    const before = this.snapshot();
    // A node nested in a selected container moves with it, so it is not moved a second time.
    const hierarchy = this.hierarchy();
    const dragged = this.selectedNodeIds();
    const origins = new Map<string, IPoint>();
    for (const node of this.nodes()) {
      if (!dragged.has(node.id)) {
        continue;
      }
      let ancestor = hierarchy.parentOf.get(node.id);
      while (ancestor !== undefined && !dragged.has(ancestor)) {
        ancestor = hierarchy.parentOf.get(ancestor);
      }
      if (ancestor === undefined) {
        origins.set(node.id, { ...node.position });
      }
    }
    let moved = false;
    trackPointer({
      move: (e) => {
        const zoom = this.viewport().zoom;
        const dx = (e.clientX - startClient.x) / zoom;
        const dy = (e.clientY - startClient.y) / zoom;
        if (!moved && Math.hypot(e.clientX - startClient.x, e.clientY - startClient.y) < 3) {
          return;
        }
        moved = true;
        const snap = this.snapToGrid();
        const grid = this.gridSize();
        this.nodes.set(
          this.nodes().map((node) => {
            const origin = origins.get(node.id);
            if (!origin) {
              return node;
            }
            let position = { x: origin.x + dx, y: origin.y + dy };
            if (snap) {
              position = snapPoint(position, grid);
            }
            return { ...node, position };
          }),
        );
      },
      up: () => {
        if (moved) {
          this.undoStack.update((stack) => [...stack.slice(-HISTORY_LIMIT + 1), before]);
          this.redoStack.set([]);
        } else if (additive && wasSelected) {
          const next = new Set(this.selectedNodeIds());
          next.delete(nodeId);
          this.selectedNodeIds.set(next);
        } else if (!additive && wasSelected) {
          this.selectNode(nodeId, false);
        }
      },
    });
  }

  startConnection(nodeId: string, portId: string, kind: PortKind, event: PointerEvent): void {
    if (this.readonly()) {
      return;
    }
    this.host.nativeElement.focus({ preventScroll: true });
    const fixed = this.resolveEndpoint(nodeId, portId, kind);
    this.trackConnection(
      {
        fixedNode: nodeId,
        fixedPort: portId,
        fixedKind: kind,
        cursorWorld: fixed?.pos ?? this.screenToWorld({ x: event.clientX, y: event.clientY }),
      },
      event,
    );
  }

  startEdgeReconnect(edge: IVisualEdge, end: 'source' | 'target', event: PointerEvent): void {
    if (this.readonly()) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const fixedKind: PortKind = end === 'source' ? 'input' : 'output';
    const fixedNode = end === 'source' ? edge.target : edge.source;
    const fixedPort =
      (end === 'source' ? edge.targetPort : edge.sourcePort) ??
      this.defaultPortId(fixedNode, fixedKind);
    this.trackConnection(
      {
        fixedNode,
        fixedPort,
        fixedKind,
        cursorWorld: this.screenToWorld({ x: event.clientX, y: event.clientY }),
        editingEdgeId: edge.id,
      },
      event,
    );
  }

  onEdgePointerDown(edge: IVisualEdge, event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    this.host.nativeElement.focus({ preventScroll: true });
    this.selectEdge(edge.id, event.shiftKey);
  }

  onEdgeContextMenu(edge: IVisualEdge, event: MouseEvent): void {
    event.stopPropagation();
    if (!this.nativeContextMenu()) {
      event.preventDefault();
    }
    this.edgeContextMenu.emit({
      edge,
      worldPosition: this.screenToWorld({ x: event.clientX, y: event.clientY }),
      event,
    });
  }

  emitNodeContextMenu(node: IVisualNode, event: MouseEvent): void {
    if (!this.nativeContextMenu()) {
      event.preventDefault();
    }
    this.nodeContextMenu.emit({
      node,
      worldPosition: this.screenToWorld({ x: event.clientX, y: event.clientY }),
      event,
    });
  }

  onCanvasContextMenu(event: MouseEvent): void {
    if (!this.nativeContextMenu()) {
      event.preventDefault();
    }
    this.canvasContextMenu.emit({
      worldPosition: this.screenToWorld({ x: event.clientX, y: event.clientY }),
      event,
    });
  }

  onWheel(event: WheelEvent): void {
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0015);
    const rect = this.host.nativeElement.getBoundingClientRect();
    this.zoomAtPoint(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      this.viewport().zoom * factor,
    );
  }

  onHostPointerMove(event: PointerEvent): void {
    this.lastPointerWorld = this.screenToWorld({ x: event.clientX, y: event.clientY });
  }

  onCanvasPointerDown(event: PointerEvent): void {
    if (event.button !== 0 && event.button !== 1) {
      return;
    }
    this.host.nativeElement.focus({ preventScroll: true });
    event.preventDefault();
    const pan = event.button === 1 || this.panOnDrag() !== event.shiftKey;
    if (pan) {
      const startClient = { x: event.clientX, y: event.clientY };
      const startViewport = this.viewport();
      let moved = false;
      trackPointer({
        move: (e) => {
          moved = true;
          this.viewport.set({
            x: startViewport.x + e.clientX - startClient.x,
            y: startViewport.y + e.clientY - startClient.y,
            zoom: startViewport.zoom,
          });
        },
        up: () => {
          if (!moved && !event.shiftKey) {
            this.clearSelection();
          }
        },
      });
    } else {
      const startWorld = this.screenToWorld({ x: event.clientX, y: event.clientY });
      const baseSelection = event.shiftKey ? this.selectedNodeIds() : new Set<string>();
      if (!event.shiftKey) {
        this.clearSelection();
      }
      trackPointer({
        move: (e) => {
          const currentWorld = this.screenToWorld({ x: e.clientX, y: e.clientY });
          const rect = normalizedRect(startWorld, currentWorld);
          this.boxRect.set(rect);
          const hits = new Set(baseSelection);
          const containers = this.hierarchy().containers;
          for (const node of this.visibleNodes()) {
            const frame = this.nodeRect(node);
            // A container has to be fully inside the box; otherwise selecting
            // anything nested in it would always grab the container too.
            const hit = containers.has(node.id)
              ? rect.x <= frame.x &&
                rect.y <= frame.y &&
                rect.x + rect.width >= frame.x + frame.width &&
                rect.y + rect.height >= frame.y + frame.height
              : rectsIntersect(rect, frame);
            if (hit) {
              hits.add(node.id);
            }
          }
          this.selectedNodeIds.set(hits);
        },
        up: () => {
          this.boxRect.set(null);
        },
      });
    }
  }

  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (
      target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
    ) {
      return;
    }
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      this.deleteSelection();
    } else if (ctrl && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      if (!this.readonly()) {
        this.undo();
      }
    } else if (ctrl && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault();
      if (!this.readonly()) {
        this.redo();
      }
    } else if (ctrl && key === 'c') {
      this.copySelection();
    } else if (ctrl && key === 'x') {
      event.preventDefault();
      this.cutSelection();
    } else if (ctrl && key === 'v') {
      this.paste();
    } else if (ctrl && key === 'a') {
      event.preventDefault();
      this.selectAll();
    } else if (key === 'escape') {
      this.clearSelection();
    }
  }

  private trackConnection(pending: IPendingConnection, event: PointerEvent): void {
    this.pendingConnection.set(pending);
    trackPointer({
      move: (e) => {
        this.pendingConnection.update((p) =>
          p ? { ...p, cursorWorld: this.screenToWorld({ x: e.clientX, y: e.clientY }) } : p,
        );
      },
      up: (e) => {
        const current = this.pendingConnection();
        this.pendingConnection.set(null);
        if (!current) {
          return;
        }
        const portEl = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLElement>('[data-ngx-port]');
        if (portEl) {
          const targetNode = portEl.dataset['ngxPortNode']!;
          const targetPort = portEl.dataset['ngxPort']!;
          const targetKind = portEl.dataset['ngxPortKind'] as PortKind;
          if (targetKind !== current.fixedKind) {
            const connection = this.buildConnection(current, targetNode, targetPort);
            if (this.validateConnection(connection, current.editingEdgeId)) {
              this.commitConnection(connection, current.editingEdgeId);
            }
          }
          return;
        }
        if (!current.editingEdgeId) {
          this.connectionDrop.emit({
            fixedNode: current.fixedNode,
            fixedPort: current.fixedPort,
            fixedKind: current.fixedKind,
            worldPosition: this.screenToWorld({ x: e.clientX, y: e.clientY }),
            event: e,
          });
        }
      },
    });
  }

  private commitConnection(connection: IConnection, editingEdgeId?: string): void {
    this.pushHistory();
    if (editingEdgeId) {
      let updated: IVisualEdge | undefined;
      this.edges.set(
        this.edges().map((edge) => {
          if (edge.id !== editingEdgeId) {
            return edge;
          }
          updated = { ...edge, ...connection };
          return updated;
        }),
      );
      if (updated) {
        this.connect.emit(updated);
      }
    } else {
      const edge: IVisualEdge = { id: uid(), ...connection };
      this.edges.set([...this.edges(), edge]);
      this.connect.emit(edge);
    }
  }

  private buildConnection(
    pending: IPendingConnection,
    otherNode: string,
    otherPort: string,
  ): IConnection {
    return pending.fixedKind === 'output'
      ? {
          source: pending.fixedNode,
          sourcePort: pending.fixedPort,
          target: otherNode,
          targetPort: otherPort,
        }
      : {
          source: otherNode,
          sourcePort: otherPort,
          target: pending.fixedNode,
          targetPort: pending.fixedPort,
        };
  }

  private validateConnection(connection: IConnection, ignoreEdgeId?: string): boolean {
    const duplicate = this.edges().some(
      (e) =>
        e.id !== ignoreEdgeId &&
        e.source === connection.source &&
        (e.sourcePort ?? this.defaultPortId(e.source, 'output')) === connection.sourcePort &&
        e.target === connection.target &&
        (e.targetPort ?? this.defaultPortId(e.target, 'input')) === connection.targetPort,
    );
    if (duplicate) {
      return false;
    }
    const validator = this.connectionValidator();
    return validator ? validator(connection) : true;
  }

  private defaultPortId(nodeId: string, kind: PortKind): string {
    for (const reg of this.ports().values()) {
      if (reg.nodeId === nodeId && reg.kind === kind) {
        return reg.portId;
      }
    }
    return kind;
  }

  private resolveEndpoint(
    nodeId: string,
    portId: string | undefined,
    kind: PortKind,
  ): IEndpoint | null {
    // An endpoint hidden inside a collapsed container attaches to that container instead.
    const visibleId = visibleAncestor(nodeId, this.hierarchy());
    const frame = this.nodeFrames().get(visibleId);
    if (!frame) {
      return null;
    }
    const ports = this.ports();
    let registration: IPortRegistration | undefined;
    if (portId !== undefined && visibleId === nodeId) {
      registration = ports.get(`${nodeId}:${portId}`);
    }
    if (!registration) {
      for (const reg of ports.values()) {
        if (reg.nodeId === visibleId && reg.kind === kind) {
          registration = reg;
          break;
        }
      }
    }
    if (registration) {
      return {
        pos: { x: frame.x + registration.offset.x, y: frame.y + registration.offset.y },
        side: registration.side,
      };
    }
    const side: PortSide = kind === 'output' ? 'right' : 'left';
    return {
      pos: { x: frame.x + (side === 'right' ? frame.width : 0), y: frame.y + frame.height / 2 },
      side,
    };
  }

  private buildEdgePath(
    type: EdgeType,
    source: IEndpoint,
    target: IEndpoint,
    gutter?: number,
  ): { path: string; label: IPoint } {
    if (type === 'step') {
      const points = stepPoints(source.pos, source.side, target.pos, target.side, {
        offset: this.edgeOffset(),
        gutter,
      });
      return { path: roundedPath(points, this.edgeRadius()), label: polylineMidpoint(points) };
    }
    if (type === 'straight') {
      return {
        path: `M ${source.pos.x} ${source.pos.y} L ${target.pos.x} ${target.pos.y}`,
        label: { x: (source.pos.x + target.pos.x) / 2, y: (source.pos.y + target.pos.y) / 2 },
      };
    }
    return {
      path: bezierPath(source.pos, source.side, target.pos, target.side),
      label: bezierMidpoint(source.pos, source.side, target.pos, target.side),
    };
  }

  /**
   * Outermost coordinate a same-side step edge has to clear: the two ports,
   * plus any node lying between them that the channel would otherwise cut through.
   */
  private channelBase(
    source: IPoint,
    target: IPoint,
    side: PortSide,
    sourceNode: string,
    targetNode: string,
  ): number {
    const horizontal = side === 'left' || side === 'right';
    const outward = side === 'right' || side === 'bottom';
    const across = (p: IPoint) => (horizontal ? p.x : p.y);
    const along = (p: IPoint) => (horizontal ? p.y : p.x);
    const from = Math.min(along(source), along(target));
    const to = Math.max(along(source), along(target));
    const hierarchy = this.hierarchy();
    const frames = this.nodeFrames();
    const reach = this.edgeOffset();
    let base = outward
      ? Math.max(across(source), across(target))
      : Math.min(across(source), across(target));
    const limit = outward ? base + reach : base - reach;
    for (const node of this.visibleNodes()) {
      if (
        isAncestor(node.id, sourceNode, hierarchy) ||
        isAncestor(node.id, targetNode, hierarchy)
      ) {
        continue;
      }
      const frame = frames.get(node.id);
      if (!frame) {
        continue;
      }
      const alongStart = horizontal ? frame.y : frame.x;
      const alongEnd = alongStart + (horizontal ? frame.height : frame.width);
      if (alongEnd <= from || alongStart >= to) {
        continue;
      }
      const near = horizontal ? frame.x : frame.y;
      const far = near + (horizontal ? frame.width : frame.height);
      if (outward && near < limit) {
        base = Math.max(base, far);
      } else if (!outward && far > limit) {
        base = Math.min(base, near);
      }
    }
    return base;
  }

  private zoomAtCenter(zoom: number): void {
    const { width, height } = this.canvasSize();
    this.zoomAtPoint({ x: width / 2, y: height / 2 }, zoom);
  }

  private zoomAtPoint(screenPoint: IPoint, zoom: number): void {
    const clamped = clamp(zoom, this.minZoom(), this.maxZoom());
    const current = this.viewport();
    const worldX = (screenPoint.x - current.x) / current.zoom;
    const worldY = (screenPoint.y - current.y) / current.zoom;
    this.viewport.set({
      x: screenPoint.x - worldX * clamped,
      y: screenPoint.y - worldY * clamped,
      zoom: clamped,
    });
  }

  private currentSelection(): ISelection {
    return {
      nodes: [...this.selectedNodeIds()].sort(),
      edges: [...this.selectedEdgeIds()].sort(),
    };
  }

  private pruneSelection(
    selection: typeof this.selectedNodeIds,
    existing: ReadonlySet<string>,
  ): void {
    const current = selection();
    let changed = false;
    const next = new Set<string>();
    for (const id of current) {
      if (existing.has(id)) {
        next.add(id);
      } else {
        changed = true;
      }
    }
    if (changed) {
      selection.set(next);
    }
  }

  private snapshot(): ISnapshot {
    return { nodes: structuredClone(this.nodes()), edges: structuredClone(this.edges()) };
  }

  private applySnapshot(snapshot: ISnapshot): void {
    this.nodes.set(structuredClone(snapshot.nodes));
    this.edges.set(structuredClone(snapshot.edges));
  }
}
