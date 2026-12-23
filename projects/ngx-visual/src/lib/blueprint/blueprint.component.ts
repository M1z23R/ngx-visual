import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  contentChild,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { NgxVisualComponent } from '../canvas.component';
import { NgxVisualControlsComponent } from '../controls.component';
import { NgxVisualMinimapComponent } from '../minimap.component';
import { NodeTypeTemplateDirective } from '../node-template.directive';
import { NgxPortComponent } from '../port.component';
import { IPadding, ISelection, IVisualNode } from '../types';
import { BLUEPRINT_NODE_TYPE, buildBlueprintGraph } from './blueprint-graph';
import { BlueprintStageTemplateDirective } from './blueprint-stage-template.directive';
import { IBlueprintLink, IBlueprintStage, IBlueprintStageContext } from './blueprint.types';

const DEFAULT_PADDING: IPadding = { top: 56, right: 72, bottom: 52, left: 72 };
const DEFAULT_ICONS = { start: '▶', end: '✓', stage: '◆', group: '▣' };

/**
 * Read-only pipeline view: give it stages and the links between them and it
 * lays them out top to bottom, draws nested stages as collapsible groups and
 * routes forward links, skips and loop-backs for you.
 */
@Component({
  selector: 'ngx-blueprint',
  imports: [
    NgTemplateOutlet,
    NgxVisualComponent,
    NgxVisualMinimapComponent,
    NgxVisualControlsComponent,
    NgxPortComponent,
    NodeTypeTemplateDirective,
  ],
  templateUrl: './blueprint.component.html',
  styleUrl: './blueprint.component.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ngx-blueprint',
    '[style.--ngx-blueprint-stage-width.px]': 'stageWidth()',
    '[style.--ngx-blueprint-stage-height.px]': 'stageHeight()',
  },
})
export class NgxBlueprintComponent {
  readonly stages = input.required<readonly IBlueprintStage[]>();
  readonly links = input<readonly IBlueprintLink[]>([]);
  /** Ids of the groups that are currently collapsed; `[(collapsed)]` bindable. */
  readonly collapsed = model<string[]>([]);

  readonly stageWidth = input(260);
  readonly stageHeight = input(44);
  readonly layerGap = input(36);
  readonly nodeGap = input(48);
  readonly groupPadding = input<IPadding>(DEFAULT_PADDING);
  readonly collapsible = input(true);
  readonly highlightConnected = input(true);
  readonly showMinimap = input(true);
  readonly showControls = input(true);
  readonly showGrid = input(false);
  readonly showArrows = input(true);

  readonly stageClick = output<IBlueprintStage>();
  readonly selectionChange = output<IBlueprintStage[]>();

  readonly nodeType = BLUEPRINT_NODE_TYPE;

  protected readonly stageTemplate = contentChild(BlueprintStageTemplateDirective);
  private readonly canvas = viewChild.required(NgxVisualComponent);

  protected readonly graph = computed(() =>
    buildBlueprintGraph(this.stages(), this.links(), {
      stageSize: { width: this.stageWidth(), height: this.stageHeight() },
      padding: this.groupPadding(),
      layerGap: this.layerGap(),
      nodeGap: this.nodeGap(),
      collapsed: new Set(this.collapsed()),
    }),
  );

  fitView(padding?: number): void {
    this.canvas().fitView(padding);
  }

  zoomIn(): void {
    this.canvas().zoomIn();
  }

  zoomOut(): void {
    this.canvas().zoomOut();
  }

  toggleCollapsed(stageId: string): void {
    const current = this.collapsed();
    this.collapsed.set(
      current.includes(stageId) ? current.filter((id) => id !== stageId) : [...current, stageId],
    );
  }

  protected stage(node: IVisualNode): IBlueprintStage {
    return node.data as IBlueprintStage;
  }

  protected icon(stage: IBlueprintStage, group: boolean): string {
    return stage.icon ?? (group ? DEFAULT_ICONS.group : DEFAULT_ICONS[stage.kind ?? 'stage']);
  }

  protected meta(stage: IBlueprintStage, group: boolean, childCount: number): string {
    return (
      stage.meta ?? (group ? `${childCount} nested ${childCount === 1 ? 'stage' : 'stages'}` : '')
    );
  }

  protected context(
    node: IVisualNode,
    selected: boolean,
    group: boolean,
    collapsed: boolean,
    childCount: number,
  ): IBlueprintStageContext {
    return { $implicit: this.stage(node), selected, group, collapsed, childCount };
  }

  protected onSelectionChange(selection: ISelection): void {
    const selected = new Set(selection.nodes);
    this.selectionChange.emit(this.stages().filter((s) => selected.has(s.id)));
  }
}
