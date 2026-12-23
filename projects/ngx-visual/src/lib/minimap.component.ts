import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';
import { ICanvasController, IRect, NGX_VISUAL_CANVAS } from './types';
import { boundsOfRects } from './geometry';
import { trackPointer } from './pointer';

const DEFAULT_NODE_SIZE = { width: 180, height: 80 };

@Component({
  selector: 'ngx-visual-minimap',
  template: `
    <svg [attr.viewBox]="viewBox()" preserveAspectRatio="xMidYMid meet">
      @for (rect of nodeRects(); track rect.id) {
        <rect
          class="ngx-visual-minimap__node"
          [class.ngx-visual-minimap__node--selected]="rect.selected"
          [class.ngx-visual-minimap__node--container]="rect.container"
          [attr.x]="rect.x"
          [attr.y]="rect.y"
          [attr.width]="rect.width"
          [attr.height]="rect.height"
          [attr.rx]="6"
        />
      }
      @if (viewportRect(); as vr) {
        <rect
          class="ngx-visual-minimap__viewport"
          [attr.x]="vr.x"
          [attr.y]="vr.y"
          [attr.width]="vr.width"
          [attr.height]="vr.height"
        />
      }
    </svg>
  `,
  styles: `
    ngx-visual-minimap {
      position: absolute;
      right: 12px;
      bottom: 12px;
      width: 200px;
      height: 140px;
      display: block;
      border-radius: 8px;
      border: 1px solid var(--ngx-visual-node-border, #cbd5e1);
      background: var(--ngx-visual-minimap-bg, #ffffffd9);
      overflow: hidden;
      cursor: pointer;
      z-index: 20;
    }

    ngx-visual-minimap svg {
      width: 100%;
      height: 100%;
      display: block;
    }

    .ngx-visual-minimap__node {
      fill: var(--ngx-visual-minimap-node, #94a3b8);
    }

    .ngx-visual-minimap__node--container {
      fill: var(--ngx-visual-minimap-container, #94a3b833);
      stroke: var(--ngx-visual-minimap-node, #94a3b8);
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
    }

    .ngx-visual-minimap__node--selected {
      fill: var(--ngx-visual-accent, #3b82f6);
    }

    .ngx-visual-minimap__viewport {
      fill: var(--ngx-visual-accent-soft, #3b82f61f);
      stroke: var(--ngx-visual-accent, #3b82f6);
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(pointerdown)': 'onPointerDown($event)',
  },
})
export class NgxVisualMinimapComponent {
  readonly padding = input(40);

  private readonly canvas = inject<ICanvasController>(NGX_VISUAL_CANVAS);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly worldBounds = computed<IRect>(() => {
    const rects: IRect[] = this.nodeRects().map((r) => ({
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
    }));
    const viewport = this.viewportRect();
    if (viewport) {
      rects.push(viewport);
    }
    const bounds = boundsOfRects(rects) ?? { x: 0, y: 0, width: 1000, height: 700 };
    const pad = this.padding();
    return {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: bounds.width + pad * 2,
      height: bounds.height + pad * 2,
    };
  });

  readonly viewBox = computed(() => {
    const b = this.worldBounds();
    return `${b.x} ${b.y} ${b.width} ${b.height}`;
  });

  readonly nodeRects = computed(() => {
    const frames = this.canvas.nodeFrames();
    const selected = this.canvas.selectedNodeIds();
    return this.canvas
      .visibleNodes()
      .map((node) => ({
        id: node.id,
        selected: selected.has(node.id),
        container: this.canvas.isContainer(node.id),
        depth: this.canvas.nodeDepth(node.id),
        ...(frames.get(node.id) ?? { ...node.position, ...DEFAULT_NODE_SIZE }),
      }))
      .sort((a, b) => Number(b.container) - Number(a.container) || a.depth - b.depth);
  });

  readonly viewportRect = computed<IRect | null>(() => {
    const { x, y, zoom } = this.canvas.viewport();
    const { width, height } = this.canvas.canvasSize();
    if (width === 0 || height === 0) {
      return null;
    }
    return { x: -x / zoom, y: -y / zoom, width: width / zoom, height: height / zoom };
  });

  onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    this.centerOn(event);
    trackPointer({ move: (e) => this.centerOn(e) });
  }

  private centerOn(event: PointerEvent): void {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const bounds = this.worldBounds();
    const scale = Math.min(rect.width / bounds.width, rect.height / bounds.height);
    const offsetX = (rect.width - bounds.width * scale) / 2;
    const offsetY = (rect.height - bounds.height * scale) / 2;
    const worldX = bounds.x + (event.clientX - rect.left - offsetX) / scale;
    const worldY = bounds.y + (event.clientY - rect.top - offsetY) / scale;
    const { zoom } = this.canvas.viewport();
    const { width, height } = this.canvas.canvasSize();
    this.canvas.setViewport({
      x: width / 2 - worldX * zoom,
      y: height / 2 - worldY * zoom,
      zoom,
    });
  }
}
