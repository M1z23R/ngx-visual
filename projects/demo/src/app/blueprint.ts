import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ViewEncapsulation,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  EdgeType,
  IPadding,
  ISize,
  IVisualEdge,
  IVisualNode,
  NgxPortComponent,
  NgxVisualComponent,
  NgxVisualControlsComponent,
  NgxVisualMinimapComponent,
  NodeTypeTemplateDirective,
  autoLayout,
} from '@m1z23r/ngx-visual';

type StageKind = 'start' | 'end' | 'agent' | 'check' | 'group';
type StageStatus = 'idle' | 'running' | 'done';

interface IStage {
  name: string;
  kind: StageKind;
  runs: number;
  status: StageStatus;
  agent?: string;
}

type StageNode = IVisualNode<IStage>;

const STAGE_SIZE: ISize = { width: 260, height: 44 };
const GROUP_PADDING: IPadding = { top: 56, right: 72, bottom: 52, left: 72 };

const stage = (id: string, name: string, kind: StageKind, parentId?: string): StageNode => ({
  id,
  type: kind === 'group' ? 'group' : 'stage',
  position: { x: 0, y: 0 },
  parentId,
  data: { name, kind, runs: 0, status: 'idle' },
});

// Ports: `in` on top, `out` on the bottom, plus in/out pairs on both sides for loops and skips.
const flow = (source: string, target: string): IVisualEdge => ({
  id: `${source}>${target}`,
  source,
  sourcePort: 'out',
  target,
  targetPort: 'in',
});
const side = (source: string, target: string, which: 'l' | 'r', label?: string): IVisualEdge => ({
  id: `${source}>${target}:${which}`,
  source,
  sourcePort: `${which}-out`,
  target,
  targetPort: `${which}-in`,
  label,
});

const NODES: StageNode[] = [
  stage('start', 'Start', 'start'),
  stage('research', 'research', 'agent'),
  { ...stage('work', 'work', 'group'), data: { ...stage('work', 'work', 'group').data!, agent: '@factory/core/task-worker' } },
  stage('w-start', 'Start', 'start', 'work'),
  stage('triage', 'triage', 'agent', 'work'),
  stage('spec', 'spec', 'agent', 'work'),
  stage('implement', 'implement', 'agent', 'work'),
  stage('security', 'security-check', 'check', 'work'),
  stage('review', 'review', 'agent', 'work'),
  stage('w-end', 'End', 'end', 'work'),
  stage('end', 'End', 'end'),
];

const EDGES: IVisualEdge[] = [
  flow('start', 'research'),
  flow('research', 'work'),
  flow('work', 'end'),
  side('work', 'research', 'r', 'needs research'),
  side('research', 'end', 'l', 'nothing to do'),

  flow('w-start', 'triage'),
  flow('triage', 'spec'),
  flow('spec', 'implement'),
  flow('implement', 'security'),
  flow('security', 'review'),
  flow('review', 'w-end'),
  side('security', 'implement', 'r'),
  side('review', 'implement', 'r'),
  side('implement', 'spec', 'r'),
  side('review', 'spec', 'l'),
  side('triage', 'w-end', 'l'),
];

// The order a simulated run visits the stages, including one review round-trip.
const RUN_PATH = [
  'start',
  'research',
  'w-start',
  'triage',
  'spec',
  'implement',
  'security',
  'review',
  'implement',
  'security',
  'review',
  'w-end',
  'end',
];

const GLYPHS: Record<StageKind, string> = {
  start: '▶',
  end: '✓',
  agent: '◆',
  check: '⛨',
  group: '▣',
};

@Component({
  selector: 'app-blueprint',
  imports: [
    NgxVisualComponent,
    NgxVisualMinimapComponent,
    NgxVisualControlsComponent,
    NgxPortComponent,
    NodeTypeTemplateDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="bp-bar">
      <div class="bp-crumbs">Factory demo <span>›</span> <strong>Blueprint</strong></div>
      <div class="bp-actions">
        <button type="button" (click)="simulate()" [disabled]="running()">
          {{ running() ? 'Running…' : 'Simulate run' }}
        </button>
        <button type="button" (click)="relayout(); canvas().fitView()">Re-layout</button>
        <button type="button" (click)="canvas().fitView()">Fit</button>
        <label>
          Edges
          <select (change)="edgeType.set($any($event.target).value)">
            <option value="step">step</option>
            <option value="bezier">bezier</option>
            <option value="straight">straight</option>
          </select>
        </label>
        <label>
          <input type="checkbox" [checked]="editing()" (change)="editing.set(!editing())" />
          Edit
        </label>
      </div>
    </div>

    <div class="bp-canvas" [class.bp-canvas--editing]="editing()">
      <ngx-visual
        [(nodes)]="nodes"
        [(edges)]="edges"
        [readonly]="!editing()"
        [edgeType]="edgeType()"
        [edgeRadius]="6"
        [edgeOffset]="18"
        [edgeLaneGap]="12"
        [containerPadding]="padding"
        [highlightConnected]="true"
        [showGrid]="false"
        [fitViewOnInit]="true"
      >
        <ng-template ngxNodeType="stage" let-node let-selected="selected">
          <div
            class="bp-stage"
            [class.bp-stage--selected]="selected"
            [attr.data-status]="d(node).status"
          >
            <span class="bp-icon" [attr.data-kind]="d(node).kind">{{ glyph(node) }}</span>
            <span class="bp-name">{{ d(node).name }}</span>
            <span class="bp-runs">{{ d(node).runs }} runs</span>
            <ngx-port id="in" type="input" side="top" class="bp-port bp-port--top" />
            <ngx-port id="out" type="output" side="bottom" class="bp-port bp-port--bottom" />
            <ngx-port id="r-in" type="input" side="right" class="bp-port bp-port--r-in" />
            <ngx-port id="r-out" type="output" side="right" class="bp-port bp-port--r-out" />
            <ngx-port id="l-in" type="input" side="left" class="bp-port bp-port--l-in" />
            <ngx-port id="l-out" type="output" side="left" class="bp-port bp-port--l-out" />
          </div>
        </ng-template>

        <ng-template
          ngxNodeType="group"
          let-node
          let-selected="selected"
          let-collapsed="collapsed"
          let-count="childCount"
        >
          <div
            class="bp-group"
            [class.bp-group--selected]="selected"
            [class.bp-group--collapsed]="collapsed"
            [attr.data-status]="d(node).status"
          >
            <div class="bp-group-head">
              <span class="bp-icon" data-kind="group">{{ glyph(node) }}</span>
              <span class="bp-name">{{ d(node).name }}</span>
              <span class="bp-runs">{{ count }} nested stages</span>
              <button
                type="button"
                class="bp-toggle"
                [attr.aria-label]="collapsed ? 'Expand' : 'Collapse'"
                (click)="toggle(node.id)"
              >
                {{ collapsed ? '↘' : '↗' }}
              </button>
            </div>
            @if (!collapsed) {
              <div class="bp-group-foot">Orchestrated by {{ d(node).agent }}</div>
            }
            <ngx-port id="in" type="input" side="top" class="bp-port bp-port--top" />
            <ngx-port id="out" type="output" side="bottom" class="bp-port bp-port--bottom" />
            <ngx-port id="r-in" type="input" side="right" class="bp-port bp-port--r-in" />
            <ngx-port id="r-out" type="output" side="right" class="bp-port bp-port--r-out" />
            <ngx-port id="l-in" type="input" side="left" class="bp-port bp-port--l-in" />
            <ngx-port id="l-out" type="output" side="left" class="bp-port bp-port--l-out" />
          </div>
        </ng-template>

        <ngx-visual-minimap />
        <ngx-visual-controls />
      </ngx-visual>
    </div>
  `,
  styles: `
    .bp-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 16px;
      background: #ffffff;
      border-bottom: 1px solid #e5e7eb;
      font-size: 13px;
    }
    .bp-crumbs {
      color: #6b7280;
    }
    .bp-crumbs span {
      margin: 0 6px;
    }
    .bp-crumbs strong {
      color: #111827;
    }
    .bp-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      color: #4b5563;
    }
    .bp-actions button,
    .bp-actions select {
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid #d1d5db;
      background: #ffffff;
      font: inherit;
      cursor: pointer;
    }
    .bp-actions button:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .bp-actions label {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .bp-canvas {
      flex: 1;
      min-height: 0;
      --ngx-visual-bg: #f3f4f6;
      --ngx-visual-edge-color: #a3a3a3;
      --ngx-visual-edge-hover-color: #525252;
      --ngx-visual-edge-active-color: #111827;
      --ngx-visual-label-color: #6b7280;
    }

    .bp-stage,
    .bp-group-head {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 44px;
      padding: 0 14px;
      font-size: 13px;
    }
    .bp-stage {
      position: relative;
      width: 260px;
      border-radius: 6px;
      border: 1px solid #d4d4d8;
      background: #fafafa;
      transition:
        border-color 0.15s ease,
        box-shadow 0.15s ease;
    }
    .bp-stage:hover,
    .bp-stage--selected {
      border-color: #111827;
      background: #ffffff;
    }
    .bp-stage[data-status='running'] {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px #2563eb26;
      background: #ffffff;
    }
    .bp-stage[data-status='done'] {
      border-color: #16a34a80;
    }
    .bp-name {
      font-weight: 600;
      color: #111827;
    }
    .bp-runs {
      margin-left: auto;
      font-size: 12px;
      color: #6b7280;
      font-variant-numeric: tabular-nums;
    }
    .bp-icon {
      display: grid;
      place-items: center;
      width: 20px;
      height: 20px;
      border-radius: 5px;
      font-size: 11px;
      line-height: 1;
      color: #4b5563;
      background: #e5e7eb;
    }
    .bp-icon[data-kind='agent'] {
      color: #b45309;
      background: #fef3c7;
    }
    .bp-icon[data-kind='check'] {
      color: #1d4ed8;
      background: #dbeafe;
    }
    .bp-icon[data-kind='end'] {
      color: #15803d;
      background: #dcfce7;
    }
    .bp-icon[data-kind='group'] {
      color: #111827;
      background: transparent;
      font-size: 14px;
    }

    .bp-group {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 8px;
      border: 1.5px solid #111827;
      background: #ffffff;
    }
    .bp-group--collapsed {
      width: 260px;
      height: 44px;
    }
    .bp-group--selected {
      box-shadow: 0 0 0 3px #1118271f;
    }
    .bp-group-foot {
      position: absolute;
      left: 14px;
      bottom: 12px;
      font-size: 12px;
      color: #6b7280;
    }
    .bp-toggle {
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 5px;
      background: transparent;
      color: #4b5563;
      font-size: 13px;
      cursor: pointer;
    }
    .bp-toggle:hover {
      background: #f3f4f6;
      color: #111827;
    }

    /* Ports are attachment points only; they show up when the blueprint is editable. */
    .bp-port {
      position: absolute;
      width: 8px;
      height: 8px;
      border: 0;
      opacity: 0;
      pointer-events: none;
    }
    .bp-canvas--editing .bp-port {
      opacity: 1;
      pointer-events: auto;
    }
    .bp-port--top {
      left: calc(50% - 4px);
      top: -4px;
    }
    .bp-port--bottom {
      left: calc(50% - 4px);
      bottom: -4px;
    }
    .bp-port--r-in {
      right: -4px;
      top: 9px;
    }
    .bp-port--r-out {
      right: -4px;
      top: 27px;
    }
    .bp-port--l-in {
      left: -4px;
      top: 9px;
    }
    .bp-port--l-out {
      left: -4px;
      top: 27px;
    }
  `,
})
export class Blueprint {
  readonly canvas = viewChild.required(NgxVisualComponent);
  readonly padding = GROUP_PADDING;

  readonly editing = signal(false);
  readonly running = signal(false);
  readonly edgeType = signal<EdgeType>('step');
  readonly nodes = signal<IVisualNode[]>(this.layout(NODES));
  readonly edges = signal<IVisualEdge[]>(EDGES);

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  d(node: IVisualNode): IStage {
    return node.data as IStage;
  }

  glyph(node: IVisualNode): string {
    return GLYPHS[this.d(node).kind];
  }

  toggle(id: string): void {
    this.canvas().toggleCollapsed(id);
    this.relayout();
  }

  relayout(): void {
    this.nodes.set(this.layout(this.nodes()));
  }

  simulate(): void {
    if (this.running()) {
      return;
    }
    this.running.set(true);
    this.nodes.update((nodes) => nodes.map((n) => this.withStage(n, { runs: 0, status: 'idle' })));
    let step = 0;
    const tick = () => {
      const previous = RUN_PATH[step - 1];
      const current = RUN_PATH[step];
      this.nodes.update((nodes) =>
        nodes.map((n) => {
          if (n.id === current) {
            return this.withStage(n, { status: 'running', runs: this.d(n).runs + 1 });
          }
          return this.d(n).status === 'running' ? this.withStage(n, { status: 'done' }) : n;
        }),
      );
      this.edges.update((edges) =>
        edges.map((e) => {
          const animated = e.source === previous && e.target === current;
          return !!e.animated === animated ? e : { ...e, animated };
        }),
      );
      step++;
      if (current === undefined) {
        clearInterval(this.timer);
        this.running.set(false);
      }
    };
    tick();
    this.timer = setInterval(tick, 700);
  }

  private withStage(node: IVisualNode, patch: Partial<IStage>): IVisualNode {
    return { ...node, data: { ...this.d(node), ...patch } };
  }

  // Every card has a fixed size, so the layout can be computed before anything is rendered.
  private layout(nodes: IVisualNode[]): IVisualNode[] {
    const sizes = new Map(nodes.map((n) => [n.id, STAGE_SIZE]));
    return autoLayout(nodes, EDGES, {
      direction: 'TB',
      layerGap: 36,
      sizes,
      padding: GROUP_PADDING,
    });
  }
}
