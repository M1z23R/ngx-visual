import { Component, computed, signal, viewChild } from '@angular/core';
import {
  IConnectionDropEvent,
  IPoint,
  IVisualEdge,
  IVisualNode,
  NgxPortComponent,
  NgxVisualComponent,
  NgxVisualControlsComponent,
  NgxVisualMinimapComponent,
  NodeTypeTemplateDirective,
  uid,
} from '@m1z23r/ngx-visual';
import { Blueprint } from './blueprint';

interface INodeData {
  name: string;
  subtitle?: string;
  branches?: string[];
}

interface IPaletteItem {
  type: string;
  name: string;
  subtitle: string;
  icon: string;
}

interface IMenuState {
  x: number;
  y: number;
  kind: 'node' | 'edge' | 'canvas' | 'quick-add';
  node?: IVisualNode;
  edge?: IVisualEdge;
  drop?: IConnectionDropEvent;
}

const PALETTE: IPaletteItem[] = [
  { type: 'trigger', name: 'Webhook', subtitle: 'On incoming request', icon: '⚡' },
  { type: 'http', name: 'HTTP Request', subtitle: 'Call an API', icon: '🌐' },
  { type: 'condition', name: 'IF', subtitle: 'Branch on condition', icon: '🔀' },
  { type: 'code', name: 'Code', subtitle: 'Run JavaScript', icon: '📜' },
  { type: 'email', name: 'Send Email', subtitle: 'Deliver a message', icon: '✉️' },
  { type: 'alert', name: 'Alert', subtitle: 'Escalate an error', icon: '🚨' },
  { type: 'switch', name: 'Switch', subtitle: 'Route by value', icon: '🧭' },
];

@Component({
  selector: 'app-root',
  imports: [
    NgxVisualComponent,
    NgxVisualMinimapComponent,
    NgxVisualControlsComponent,
    NgxPortComponent,
    NodeTypeTemplateDirective,
    Blueprint,
  ],
  templateUrl: './app.html',
})
export class App {
  readonly palette = PALETTE;
  readonly canvas = viewChild.required(NgxVisualComponent);

  readonly view = signal<'blueprint' | 'editor'>('blueprint');

  readonly snap = signal(false);
  readonly locked = signal(false);
  readonly menu = signal<IMenuState | null>(null);
  readonly selectionCount = signal(0);

  readonly nodes = signal<IVisualNode<INodeData>[]>([
    {
      id: 'n1',
      type: 'trigger',
      position: { x: 80, y: 220 },
      data: { name: 'Webhook', subtitle: 'POST /orders' },
    },
    {
      id: 'n2',
      type: 'http',
      position: { x: 380, y: 220 },
      data: { name: 'Fetch customer', subtitle: 'GET /customers/:id' },
    },
    {
      id: 'n3',
      type: 'condition',
      position: { x: 680, y: 220 },
      data: { name: 'Is VIP?', subtitle: 'total > 10.000 RSD' },
    },
    {
      id: 'n4',
      type: 'email',
      position: { x: 980, y: 120 },
      data: { name: 'Notify sales', subtitle: 'sales@acme.io' },
    },
    {
      id: 'n5',
      type: 'code',
      position: { x: 980, y: 320 },
      data: { name: 'Log order', subtitle: 'console.log(order)' },
    },
    {
      id: 'n6',
      type: 'alert',
      position: { x: 985, y: 500 },
      data: { name: 'Alert on-call', subtitle: '#incidents' },
    },
    {
      id: 'n7',
      type: 'switch',
      position: { x: 330, y: 440 },
      data: { name: 'Route by tier', subtitle: 'order.tier', branches: ['high', 'medium', 'low'] },
    },
  ]);

  readonly edges = signal<IVisualEdge[]>([
    { id: 'e1', source: 'n1', sourcePort: 'out', target: 'n2', targetPort: 'in' },
    { id: 'e2', source: 'n2', sourcePort: 'out', target: 'n3', targetPort: 'in' },
    { id: 'e3', source: 'n3', sourcePort: 'true', target: 'n4', targetPort: 'in', label: 'true' },
    { id: 'e4', source: 'n3', sourcePort: 'false', target: 'n5', targetPort: 'in', label: 'false' },
    { id: 'e5', source: 'n5', sourcePort: 'err', target: 'n6', targetPort: 'in', label: 'error' },
    { id: 'e6', source: 'n2', sourcePort: 'out', target: 'n7', targetPort: 'in' },
  ]);

  readonly nodeCount = computed(() => this.nodes().length);
  readonly edgeCount = computed(() => this.edges().length);

  readonly noSelfLoops = (connection: { source: string; target: string }) =>
    connection.source !== connection.target;

  d(node: IVisualNode): INodeData {
    return (node.data as INodeData) ?? { name: node.type };
  }

  branches(node: IVisualNode): string[] {
    return this.d(node).branches ?? [];
  }

  iconFor(type: string): string {
    return PALETTE.find((p) => p.type === type)?.icon ?? '🧩';
  }

  onConnect(edge: IVisualEdge): void {
    if (edge.sourcePort === 'true' || edge.sourcePort === 'false') {
      this.edges.update((edges) =>
        edges.map((e) => (e.id === edge.id ? { ...e, label: edge.sourcePort } : e)),
      );
    }
  }

  addNode(item: IPaletteItem, position?: IPoint): IVisualNode<INodeData> {
    const canvas = this.canvas();
    const node: IVisualNode<INodeData> = {
      id: uid(),
      type: item.type,
      position: position ?? this.viewportCenter(),
      data: { name: item.name, subtitle: item.subtitle },
    };
    canvas.pushHistory();
    this.nodes.update((nodes) => [...nodes, node]);
    return node;
  }

  onPaletteClick(item: IPaletteItem): void {
    this.addNode(item);
  }

  onQuickAdd(item: IPaletteItem): void {
    const state = this.menu();
    const drop = state?.drop;
    this.menu.set(null);
    if (!drop) {
      return;
    }
    const position = { x: drop.worldPosition.x, y: drop.worldPosition.y - 28 };
    const node = this.addNode(item, position);
    const edge: IVisualEdge =
      drop.fixedKind === 'output'
        ? {
            id: uid(),
            source: drop.fixedNode,
            sourcePort: drop.fixedPort,
            target: node.id,
            targetPort: 'in',
          }
        : {
            id: uid(),
            source: node.id,
            sourcePort:
              item.type === 'condition' ? 'true' : item.type === 'switch' ? 'high' : 'out',
            target: drop.fixedNode,
            targetPort: drop.fixedPort,
          };
    this.edges.update((edges) => [...edges, edge]);
  }

  onConnectionDrop(drop: IConnectionDropEvent): void {
    this.menu.set({ x: drop.event.clientX, y: drop.event.clientY, kind: 'quick-add', drop });
  }

  onEdgeContextMenu(event: { edge: IVisualEdge; event: MouseEvent }): void {
    this.canvas().selectEdge(event.edge.id, false);
    this.menu.set({
      x: event.event.clientX,
      y: event.event.clientY,
      kind: 'edge',
      edge: event.edge,
    });
  }

  deleteEdge(): void {
    const state = this.menu();
    this.menu.set(null);
    const edge = state?.edge;
    if (!edge) {
      return;
    }
    this.canvas().pushHistory();
    this.edges.update((edges) => edges.filter((e) => e.id !== edge.id));
  }

  onNodeContextMenu(event: { node: IVisualNode; event: MouseEvent }): void {
    this.menu.set({
      x: event.event.clientX,
      y: event.event.clientY,
      kind: 'node',
      node: event.node,
    });
  }

  onCanvasContextMenu(event: { worldPosition: IPoint; event: MouseEvent }): void {
    this.menu.set({
      x: event.event.clientX,
      y: event.event.clientY,
      kind: 'canvas',
      drop: {
        fixedNode: '',
        fixedPort: '',
        fixedKind: 'output',
        worldPosition: event.worldPosition,
        event: event.event as PointerEvent,
      },
    });
  }

  onCanvasAdd(item: IPaletteItem): void {
    const state = this.menu();
    this.menu.set(null);
    if (state?.drop) {
      this.addNode(item, state.drop.worldPosition);
    }
  }

  duplicateNode(): void {
    const state = this.menu();
    this.menu.set(null);
    const node = state?.node;
    if (!node) {
      return;
    }
    this.canvas().pushHistory();
    this.nodes.update((nodes) => [
      ...nodes,
      {
        ...structuredClone(node),
        id: uid(),
        position: { x: node.position.x + 40, y: node.position.y + 40 },
      } as IVisualNode<INodeData>,
    ]);
  }

  deleteNode(): void {
    const state = this.menu();
    this.menu.set(null);
    const node = state?.node;
    if (!node) {
      return;
    }
    this.canvas().pushHistory();
    this.nodes.update((nodes) => nodes.filter((n) => n.id !== node.id));
    this.edges.update((edges) =>
      edges.filter((e) => e.source !== node.id && e.target !== node.id),
    );
  }

  private viewportCenter(): IPoint {
    const canvas = this.canvas();
    const viewport = canvas.viewport();
    const size = canvas.canvasSize();
    return {
      x: (size.width / 2 - viewport.x) / viewport.zoom - 90,
      y: (size.height / 2 - viewport.y) / viewport.zoom - 30,
    };
  }
}
