import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  ICanvasController,
  INodeTemplateContext,
  ISize,
  IVisualNode,
  NGX_VISUAL_CANVAS,
} from './types';

@Component({
  selector: 'ngx-visual-node',
  imports: [NgTemplateOutlet],
  template: `
    @if (template(); as tpl) {
      <ng-container *ngTemplateOutlet="tpl; context: context()" />
    } @else if (container()) {
      <div class="ngx-visual-node__default-container">{{ node().type }}</div>
    } @else {
      <div class="ngx-visual-node__default">{{ node().type }}</div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ngx-visual-node',
    '[class.ngx-visual-node--selected]': 'selected()',
    '[class.ngx-visual-node--container]': 'container()',
    '[class.ngx-visual-node--collapsed]': 'collapsed()',
    '[style.transform]': 'transform()',
    '[style.width.px]': 'size()?.width ?? null',
    '[style.height.px]': 'size()?.height ?? null',
    '[style.z-index]': 'container() ? depth() : null',
    '[attr.data-ngx-node]': 'node().id',
    '(pointerdown)': 'onPointerDown($event)',
    '(pointerenter)': 'canvas.setHoveredNode(node().id)',
    '(pointerleave)': 'canvas.setHoveredNode(null)',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class VisualNodeComponent {
  readonly node = input.required<IVisualNode>();

  protected readonly canvas = inject<ICanvasController>(NGX_VISUAL_CANVAS);
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly selected = computed(() => this.canvas.selectedNodeIds().has(this.node().id));
  readonly container = computed(() => this.canvas.isContainer(this.node().id));
  readonly collapsed = computed(() => this.container() && !!this.node().collapsed);
  readonly depth = computed(() => this.canvas.nodeDepth(this.node().id));
  readonly template = computed(() => this.canvas.templateFor(this.node().type));
  private readonly frame = computed(() => this.canvas.nodeFrames().get(this.node().id));
  readonly size = computed<ISize | null>(
    () => {
      const frame = this.frame();
      if (!frame || !this.container() || this.collapsed()) {
        return null;
      }
      return { width: frame.width, height: frame.height };
    },
    { equal: (a, b) => a?.width === b?.width && a?.height === b?.height },
  );
  readonly context = computed<INodeTemplateContext>(() => ({
    $implicit: this.node(),
    selected: this.selected(),
    container: this.container(),
    collapsed: this.collapsed(),
    childCount: this.canvas.childCount(this.node().id),
    size: this.size(),
  }));
  readonly transform = computed(() => {
    const { x, y } = this.frame() ?? this.node().position;
    return `translate(${x}px, ${y}px)`;
  });

  constructor() {
    afterNextRender(() => {
      const el = this.element.nativeElement;
      const observer = new ResizeObserver(() => {
        this.canvas.setNodeSize(this.node().id, {
          width: el.offsetWidth,
          height: el.offsetHeight,
        });
        this.canvas.measureNodePorts(this.node().id);
      });
      observer.observe(el);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        this.canvas.setNodeSize(this.node().id, null);
      });
    });
  }

  onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('.ngx-port, [data-ngx-nodrag], input, textarea, select, button, a')) {
      return;
    }
    event.stopPropagation();
    this.canvas.startNodeDrag(this.node().id, event);
  }

  onContextMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.canvas.emitNodeContextMenu(this.node(), event);
  }
}
