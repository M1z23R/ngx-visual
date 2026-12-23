import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { IBlueprintLink, IBlueprintStage, NgxBlueprintComponent } from '@m1z23r/ngx-visual';

const BLUE = '#1d4ed8';

const STAGES: IBlueprintStage[] = [
  { id: 'start', name: 'Start', kind: 'start' },
  { id: 'research', name: 'research' },
  { id: 'work', name: 'work', caption: 'Orchestrated by @factory/core/task-worker' },
  { id: 'w-start', name: 'Start', kind: 'start', parentId: 'work' },
  { id: 'triage', name: 'triage', parentId: 'work' },
  { id: 'spec', name: 'spec', parentId: 'work' },
  { id: 'implement', name: 'implement', parentId: 'work' },
  { id: 'security', name: 'security-check', parentId: 'work', icon: '⛨', color: BLUE },
  { id: 'review', name: 'review', parentId: 'work' },
  { id: 'w-end', name: 'End', kind: 'end', parentId: 'work' },
  { id: 'end', name: 'End', kind: 'end' },
];

// Just source and target: the blueprint decides which links run straight,
// which skip down the left side and which loop back up the right.
const LINKS: IBlueprintLink[] = [
  { source: 'start', target: 'research' },
  { source: 'research', target: 'work' },
  { source: 'work', target: 'end' },
  { source: 'work', target: 'research', label: 'needs research' },
  { source: 'research', target: 'end', label: 'nothing to do' },

  { source: 'w-start', target: 'triage' },
  { source: 'triage', target: 'spec' },
  { source: 'spec', target: 'implement' },
  { source: 'implement', target: 'security' },
  { source: 'security', target: 'review' },
  { source: 'review', target: 'w-end' },
  { source: 'security', target: 'implement' },
  { source: 'review', target: 'implement' },
  { source: 'implement', target: 'spec' },
  { source: 'triage', target: 'w-end' },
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

@Component({
  selector: 'app-blueprint',
  imports: [NgxBlueprintComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bp-bar">
      <div class="bp-crumbs">Factory demo <span>›</span> <strong>Blueprint</strong></div>
      <div class="bp-actions">
        @if (clicked(); as stage) {
          <span>clicked: {{ stage.name }}</span>
        }
        <button type="button" (click)="simulate()" [disabled]="running()">
          {{ running() ? 'Running…' : 'Simulate run' }}
        </button>
        <button type="button" (click)="blueprint().fitView()">Fit</button>
      </div>
    </div>

    <ngx-blueprint
      class="bp-view"
      [stages]="stages()"
      [links]="links()"
      [(collapsed)]="collapsed"
      (stageClick)="clicked.set($event)"
    />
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
    .bp-actions button {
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
    .bp-view {
      flex: 1;
      min-height: 0;
    }
  `,
})
export class Blueprint {
  readonly blueprint = viewChild.required(NgxBlueprintComponent);

  readonly stages = signal<IBlueprintStage[]>(this.withRuns(STAGES, new Map()));
  readonly links = signal<IBlueprintLink[]>(LINKS);
  readonly collapsed = signal<string[]>([]);
  readonly clicked = signal<IBlueprintStage | null>(null);
  readonly running = signal(false);

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  simulate(): void {
    if (this.running()) {
      return;
    }
    this.running.set(true);
    const runs = new Map<string, number>();
    let step = 0;
    const tick = () => {
      const previous = RUN_PATH[step - 1];
      const current = RUN_PATH[step];
      if (current !== undefined) {
        runs.set(current, (runs.get(current) ?? 0) + 1);
      }
      this.stages.set(
        this.withRuns(STAGES, runs).map((s) => ({
          ...s,
          status: s.id === current ? 'running' : runs.has(s.id) ? 'done' : 'idle',
        })),
      );
      this.links.set(
        LINKS.map((l) => ({ ...l, animated: l.source === previous && l.target === current })),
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

  private withRuns(stages: IBlueprintStage[], runs: Map<string, number>): IBlueprintStage[] {
    const hasChildren = new Set(stages.map((s) => s.parentId));
    return stages.map((s) =>
      hasChildren.has(s.id) ? s : { ...s, meta: `${runs.get(s.id) ?? 0} runs` },
    );
  }
}
