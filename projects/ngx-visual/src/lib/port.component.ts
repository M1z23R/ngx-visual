import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { ICanvasController, NGX_VISUAL_CANVAS, PortKind, PortSide } from './types';

@Component({
  selector: 'ngx-port',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ngx-port',
    '[class.ngx-port--input]': 'kind() === "input"',
    '[class.ngx-port--output]': 'kind() === "output"',
    '[class.ngx-port--valid-target]': 'validTarget()',
    '[class.ngx-port--connecting]': 'connecting()',
    '[attr.data-ngx-port]': 'id()',
    '[attr.data-ngx-port-node]': 'nodeId()',
    '[attr.data-ngx-port-kind]': 'kind()',
    '(pointerdown)': 'onPointerDown($event)',
  },
})
export class NgxPortComponent {
  readonly id = input.required<string>();
  readonly kind = input.required<PortKind>({ alias: 'type' });
  readonly side = input<PortSide | undefined>(undefined);

  private readonly canvas = inject<ICanvasController>(NGX_VISUAL_CANVAS);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly nodeId = signal<string | null>(null);
  private nodeElement: HTMLElement | null = null;

  readonly resolvedSide = computed<PortSide>(
    () => this.side() ?? (this.kind() === 'input' ? 'left' : 'right'),
  );
  readonly validTarget = computed(() => {
    const nodeId = this.nodeId();
    return nodeId !== null && this.canvas.isValidTarget(nodeId, this.id(), this.kind());
  });
  readonly connecting = computed(() => {
    const pending = this.canvas.pendingConnection();
    return (
      pending !== null && pending.fixedNode === this.nodeId() && pending.fixedPort === this.id()
    );
  });

  constructor() {
    afterNextRender(() => {
      this.nodeElement = this.element.nativeElement.closest<HTMLElement>('[data-ngx-node]');
      const nodeId = this.nodeElement?.dataset['ngxNode'];
      if (!nodeId || !this.nodeElement) {
        return;
      }
      this.nodeId.set(nodeId);
      this.measure();
      const unregister = this.canvas.registerPortMeasurer(nodeId, () => this.measure());
      this.destroyRef.onDestroy(() => {
        unregister();
        this.canvas.unregisterPort(nodeId, this.id());
      });
    });
  }

  measure(): void {
    const nodeId = this.nodeId();
    const nodeEl = this.nodeElement;
    if (!nodeId || !nodeEl) {
      return;
    }
    const portEl = this.element.nativeElement;
    let x = portEl.offsetWidth / 2;
    let y = portEl.offsetHeight / 2;
    let el: HTMLElement | null = portEl;
    while (el && el !== nodeEl) {
      x += el.offsetLeft;
      y += el.offsetTop;
      el = el.offsetParent as HTMLElement | null;
    }
    this.canvas.registerPort({
      nodeId,
      portId: this.id(),
      kind: this.kind(),
      side: this.resolvedSide(),
      offset: { x, y },
    });
  }

  onPointerDown(event: PointerEvent): void {
    const nodeId = this.nodeId();
    if (event.button !== 0 || !nodeId) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    this.canvas.startConnection(nodeId, this.id(), this.kind(), event);
  }
}
