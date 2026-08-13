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
import { ICanvasController, INodeTemplateContext, IVisualNode, NGX_VISUAL_CANVAS } from './types';

@Component({
  selector: 'ngx-visual-node',
  imports: [NgTemplateOutlet],
  template: `
    @if (template(); as tpl) {
      <ng-container *ngTemplateOutlet="tpl; context: context()" />
    } @else {
      <div class="ngx-visual-node__default">{{ node().type }}</div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ngx-visual-node',
    '[class.ngx-visual-node--selected]': 'selected()',
    '[style.transform]': 'transform()',
    '[attr.data-ngx-node]': 'node().id',
    '(pointerdown)': 'onPointerDown($event)',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class VisualNodeComponent {
  readonly node = input.required<IVisualNode>();

  private readonly canvas = inject<ICanvasController>(NGX_VISUAL_CANVAS);
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly selected = computed(() => this.canvas.selectedNodeIds().has(this.node().id));
  readonly template = computed(() => this.canvas.templateFor(this.node().type));
  readonly context = computed<INodeTemplateContext>(() => ({
    $implicit: this.node(),
    selected: this.selected(),
  }));
  readonly transform = computed(() => {
    const { x, y } = this.node().position;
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
