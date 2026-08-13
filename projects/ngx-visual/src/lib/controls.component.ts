import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  inject,
  input,
} from '@angular/core';
import { ICanvasController, NGX_VISUAL_CANVAS } from './types';

@Component({
  selector: 'ngx-visual-controls',
  template: `
    <button type="button" title="Zoom in" (click)="canvas.zoomIn()">
      <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10" /></svg>
    </button>
    <button type="button" title="Zoom out" (click)="canvas.zoomOut()">
      <svg viewBox="0 0 16 16"><path d="M3 8h10" /></svg>
    </button>
    <button type="button" title="Fit view" (click)="canvas.fitView()">
      <svg viewBox="0 0 16 16">
        <path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4" />
      </svg>
    </button>
    @if (showHistory()) {
      <button
        type="button"
        title="Undo"
        [disabled]="!canvas.canUndo() || canvas.readonlyMode()"
        (click)="canvas.undo()"
      >
        <svg viewBox="0 0 16 16"><path d="M6 4 3 7l3 3M3 7h6a4 4 0 0 1 0 8H8" /></svg>
      </button>
      <button
        type="button"
        title="Redo"
        [disabled]="!canvas.canRedo() || canvas.readonlyMode()"
        (click)="canvas.redo()"
      >
        <svg viewBox="0 0 16 16"><path d="m10 4 3 3-3 3M13 7H7a4 4 0 0 0 0 8h1" /></svg>
      </button>
    }
  `,
  styles: `
    ngx-visual-controls {
      position: absolute;
      left: 12px;
      bottom: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      z-index: 20;
    }

    ngx-visual-controls button {
      width: 32px;
      height: 32px;
      display: grid;
      place-items: center;
      border: 1px solid var(--ngx-visual-node-border, #cbd5e1);
      border-radius: 8px;
      background: var(--ngx-visual-node-bg, #ffffff);
      color: var(--ngx-visual-label-color, #475569);
      cursor: pointer;
      padding: 0;
    }

    ngx-visual-controls button:hover:not(:disabled) {
      background: var(--ngx-visual-controls-hover, #f1f5f9);
    }

    ngx-visual-controls button:disabled {
      opacity: 0.4;
      cursor: default;
    }

    ngx-visual-controls svg {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(pointerdown)': '$event.stopPropagation()',
  },
})
export class NgxVisualControlsComponent {
  readonly showHistory = input(true);
  readonly canvas = inject<ICanvasController>(NGX_VISUAL_CANVAS);
}
