# @m1z23r/ngx-visual

A signals-first Angular infinite canvas for building node-based editors - the kind of visual builder you know from n8n, Node-RED or Unreal Blueprints. Zero dependencies beyond Angular, no rxjs, standalone components only.

## Features

- Infinite pan/zoom canvas with dot grid, zoom-to-cursor wheel and fit-view
- Custom node UIs via plain `ng-template` - any HTML/CSS, real inputs and buttons inside nodes
- Input/output ports with drag-to-connect, connection validation and duplicate rejection
- Bezier, right-angle (`step`) or straight edges with arrows, labels, hover/selected states and endpoint reconnection
- `<ngx-blueprint>`: a ready-made read-only pipeline view from plain stages + links data
- Container nodes: nest nodes inside a frame that wraps them, collapse it, lay it out
- Step edges that loop back along the same side get their own lanes instead of overlapping
- Optional highlight of the edges connected to the hovered/selected node, animated edges
- Click, shift-click and box selection; multi-node drag; snap-to-grid
- Undo/redo history, copy/cut/paste with id remapping, delete via keyboard
- Quick-add flow: dropping a connection on empty canvas emits an event with world coordinates (build your own n8n-style node picker)
- Context menu events for nodes, edges and canvas with world coordinates
- Minimap with viewport rect and click/drag navigation; zoom/history controls
- Dependency-free layered auto-layout (`autoLayout` + `applyAutoLayout`)
- Read-only mode, theming via CSS custom properties, multiple canvases per page

## Install

```bash
npm i @m1z23r/ngx-visual
```

## Quick start

```ts
import { Component, signal } from '@angular/core';
import {
  IVisualEdge,
  IVisualNode,
  NgxPortComponent,
  NgxVisualComponent,
  NgxVisualControlsComponent,
  NgxVisualMinimapComponent,
  NodeTypeTemplateDirective,
} from '@m1z23r/ngx-visual';

@Component({
  selector: 'app-flow',
  imports: [
    NgxVisualComponent,
    NgxVisualMinimapComponent,
    NgxVisualControlsComponent,
    NgxPortComponent,
    NodeTypeTemplateDirective,
  ],
  template: `
    <ngx-visual [(nodes)]="nodes" [(edges)]="edges" style="height: 100vh">
      <ng-template ngxNodeType="task" let-node let-selected="selected">
        <div class="card" [class.active]="selected">
          {{ node.data.title }}
          <ngx-port id="in" type="input" class="port-in" />
          <ngx-port id="out" type="output" class="port-out" />
        </div>
      </ng-template>

      <ngx-visual-minimap />
      <ngx-visual-controls />
    </ngx-visual>
  `,
})
export class FlowComponent {
  nodes = signal<IVisualNode[]>([
    { id: 'a', type: 'task', position: { x: 0, y: 0 }, data: { title: 'Start' } },
    { id: 'b', type: 'task', position: { x: 300, y: 40 }, data: { title: 'Finish' } },
  ]);
  edges = signal<IVisualEdge[]>([
    { id: 'e1', source: 'a', sourcePort: 'out', target: 'b', targetPort: 'in' },
  ]);
}
```

Position the ports yourself (they are normal elements inside your template):

```css
.card {
  position: relative;
  padding: 12px 16px;
}
.port-in {
  position: absolute;
  left: -8px;
  top: calc(50% - 8px);
}
.port-out {
  position: absolute;
  right: -8px;
  top: calc(50% - 8px);
}
```

## `<ngx-visual>` API

### Two-way models

| Model        | Type            | Description                          |
| ------------ | --------------- | ------------------------------------ |
| `nodes`      | `IVisualNode[]` | The nodes, `[(nodes)]` bindable      |
| `edges`      | `IVisualEdge[]` | The edges, `[(edges)]` bindable      |
| `viewport`   | `IViewport`     | `{ x, y, zoom }`, bindable           |

### Inputs

| Input                 | Default | Description                                             |
| --------------------- | ------- | ------------------------------------------------------- |
| `minZoom` / `maxZoom` | 0.1/2.5 | Zoom clamp                                              |
| `snapToGrid`          | false   | Snap node drags to the grid                             |
| `gridSize`            | 20      | Grid cell size in world px                              |
| `panOnDrag`           | true    | Left-drag pans; shift+drag box-selects (false swaps)    |
| `readonly`            | false   | Blocks all mutations, keeps pan/zoom/selection          |
| `showArrows`          | true    | Arrowheads on edges                                     |
| `showGrid`            | true    | Dot grid background                                     |
| `nativeContextMenu`   | false   | Skip `preventDefault()` on right-click                  |
| `connectionValidator` | -       | `(conn: IConnection) => boolean`, veto new connections  |
| `edgeType`            | bezier  | `bezier`, `step` or `straight`; `IVisualEdge.type` overrides per edge |
| `edgeRadius`          | 8       | Corner radius of step edges                             |
| `edgeOffset`          | 24      | How far a step edge runs out of a port before turning   |
| `edgeLaneGap`         | 12      | Distance between lanes of step edges sharing a channel  |
| `highlightConnected`  | false   | Emphasise edges touching the hovered/selected node      |
| `containerPadding`    | 48/24/24/24 | `{ top, right, bottom, left }` between a container frame and its children |
| `fitViewOnInit`       | false   | Fit the graph once everything has been measured         |

### Outputs

| Output              | Payload                  | When                                              |
| ------------------- | ------------------------ | ------------------------------------------------- |
| `connect`           | `IVisualEdge`            | Edge created or reconnected                       |
| `connectionDrop`    | `IConnectionDropEvent`   | Connection released over empty canvas (quick-add) |
| `nodeContextMenu`   | `INodeContextMenuEvent`  | Right-click on node                               |
| `edgeContextMenu`   | `IEdgeContextMenuEvent`  | Right-click on edge                               |
| `canvasContextMenu` | `ICanvasContextMenuEvent`| Right-click on canvas                             |
| `selectionChange`   | `ISelection`             | Node/edge selection changed                       |
| `deleted`           | `ISelection`             | Nodes/edges deleted via canvas                    |

### Public methods (grab the component with `viewChild`)

`fitView()`, `zoomIn()`, `zoomOut()`, `setViewport()`, `screenToWorld()`, `worldToScreen()`, `undo()`, `redo()`, `canUndo`, `canRedo`, `copySelection()`, `cutSelection()`, `paste()`, `deleteSelection()`, `selectAll()`, `clearSelection()`, `applyAutoLayout(options?)`, `pushHistory()`, `graphBounds()`, `toggleCollapsed(nodeId)`.

Call `pushHistory()` before mutating `nodes`/`edges` from outside the canvas so your change lands on the undo stack.

### Keyboard (canvas must be focused - it focuses itself on click)

Delete/Backspace, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+C/X/V, Ctrl+A, Escape.

## Ports

```html
<ngx-port id="out" type="output" />
<ngx-port id="in" type="input" side="top" />
```

`id` is the port id used in `IVisualEdge.sourcePort`/`targetPort`. `type` is `input` or `output` (only opposites connect). `side` controls the bezier exit direction and defaults to `left` for inputs and `right` for outputs. Mark elements inside a node with `data-ngx-nodrag` to make them non-draggable (form fields, buttons and links already are).

## Blueprint view (`<ngx-blueprint>`)

A ready-made, read-only pipeline view built on the canvas. You pass stages and links as plain data; it lays them out top to bottom, draws nested stages as collapsible groups, and routes the links.

```ts
import { IBlueprintLink, IBlueprintStage, NgxBlueprintComponent } from '@m1z23r/ngx-visual';

@Component({
  imports: [NgxBlueprintComponent],
  template: `
    <ngx-blueprint
      [stages]="stages()"
      [links]="links()"
      [(collapsed)]="collapsed"
      (stageClick)="open($event)"
      style="height: 100vh"
    />
  `,
})
export class PipelineComponent {
  stages = signal<IBlueprintStage[]>([
    { id: 'start', name: 'Start', kind: 'start' },
    { id: 'work', name: 'work', caption: 'Orchestrated by task-worker' },
    { id: 'spec', name: 'spec', parentId: 'work', meta: '3 runs', status: 'done' },
    { id: 'build', name: 'implement', parentId: 'work', meta: '4 runs', status: 'running' },
    { id: 'review', name: 'review', parentId: 'work', meta: '0 runs' },
    { id: 'end', name: 'End', kind: 'end' },
  ]);
  links = signal<IBlueprintLink[]>([
    { source: 'start', target: 'spec' },
    { source: 'spec', target: 'build', animated: true },
    { source: 'build', target: 'review' },
    { source: 'review', target: 'build', label: 'changes requested' },
    { source: 'review', target: 'end' },
  ]);
  collapsed = signal<string[]>([]);
}
```

- **Stages** (`IBlueprintStage`): `id`, `name`, optional `kind` (`start` / `end` / `stage`), `parentId` (nests it; the parent is drawn as a group), `status` (`idle` / `running` / `done` / `failed`), `meta` (text on the right), `caption` (group footer), `icon`, `color`, `data`.
- **Links** (`IBlueprintLink`): `source`, `target`, optional `label`, `animated`, `id`, `route`. Without `route` a link runs straight down when nothing is in the way, down the left side when it skips over stages, and up the right side when it loops back. Set `route` to `flow`, `left` or `right` to override.
- **Inputs**: `stageWidth` (260), `stageHeight` (44), `layerGap` (36), `nodeGap` (48), `groupPadding`, `collapsible`, `highlightConnected`, `showMinimap`, `showControls`, `showGrid`, `showArrows`.
- **Outputs / model**: `stageClick`, `selectionChange` (selected stages), `[(collapsed)]` (ids of collapsed groups).
- **Methods**: `fitView()`, `zoomIn()`, `zoomOut()`, `toggleCollapsed(id)`.
- Update the `stages` / `links` signals to reflect live state (run counts, the running stage, the transition in progress); the layout only changes when the structure does.

Custom card content, keeping the frame, ports and collapse button:

```html
<ngx-blueprint [stages]="stages()" [links]="links()">
  <ng-template ngxBlueprintStage let-stage let-group="group" let-count="childCount">
    <strong>{{ stage.name }}</strong>
    <span>{{ group ? count + ' stages' : stage.meta }}</span>
  </ng-template>
</ngx-blueprint>
```

(import `BlueprintStageTemplateDirective` alongside the component.)

Theme it with `--ngx-blueprint-bg`, `-stage-bg`, `-stage-active-bg`, `-group-bg`, `-border`, `-border-strong`, `-text`, `-muted`, `-edge`, `-edge-hover`, `-edge-active`, `-running`, `-done`, `-failed`, `-radius`, `-group-radius` (all prefixed `--ngx-blueprint`).

If you need an editable version or a different card shape altogether, build it from the pieces below; `<ngx-blueprint>` is only those pieces preconfigured. `buildBlueprintGraph()` is exported if you want its layout and routing with your own templates.

## Containers (nested nodes)

Give a node a `parentId` and its parent becomes a container. The child's `position` is then relative to the parent's `position`, and the container's frame is computed for you: it wraps the children plus `containerPadding` and grows as they move.

```ts
nodes = signal<IVisualNode[]>([
  { id: 'work', type: 'group', position: { x: 0, y: 0 } },
  { id: 'spec', type: 'stage', parentId: 'work', position: { x: 24, y: 48 } },
  { id: 'build', type: 'stage', parentId: 'work', position: { x: 24, y: 128 } },
]);
```

```html
<ng-template ngxNodeType="group" let-node let-collapsed="collapsed" let-count="childCount">
  <div class="frame">
    {{ node.id }} · {{ count }} nested
    <button (click)="canvas.toggleCollapsed(node.id)">{{ collapsed ? 'open' : 'close' }}</button>
  </div>
</ng-template>
```

- The canvas sets the width and height of an open container's host element, so style the template with `width: 100%; height: 100%`. A collapsed container is sized by its template like any other node.
- Template context adds `container`, `collapsed`, `childCount` and `size`.
- Container frames render below the edges, regular nodes above them, so edges between nested nodes stay visible on a filled frame.
- Collapsing hides everything nested and reattaches edges that cross the boundary to the container itself.
- Dragging, deleting or copying a container takes its children with it. Containers can nest. Optional per-node fields: `container: true` (a container with no children yet), `size` (minimum size), `padding`.
- Dropping a node onto a container does not reparent it; set `parentId` yourself.

## Edges

```ts
{ id: 'e1', source: 'review', sourcePort: 'r-out', target: 'build', targetPort: 'r-in',
  type: 'step', animated: true, className: 'my-edge', label: 'changes requested' }
```

`step` edges route at right angles using each port's `side`. When both ports face the same way (for example a loop from one node's right side back to another's right side) the edge runs in a channel beside the nodes; edges sharing a channel are spread over lanes, shortest innermost, and the channel moves outwards to clear any node lying between the two ends. `stepPoints`, `roundedPath`, `polylineMidpoint` and `assignLanes` are exported if you want to draw your own.

## Auto-layout

```ts
import { autoLayout } from '@m1z23r/ngx-visual';

const laidOut = autoLayout(nodes, edges, { direction: 'LR', layerGap: 120, nodeGap: 40 });
```

Or `canvasRef.applyAutoLayout()` which uses the measured node sizes, pushes history and fits the view.

With containers in the graph, each container's children are laid out first (positions relative to the container, inset by `padding`), then the container takes part in its parent's layout at the resulting size.

## Theming

Override the CSS custom properties anywhere above the canvas:

```css
ngx-visual {
  --ngx-visual-bg: #0f172a;
  --ngx-visual-dot-color: #1e293b;
  --ngx-visual-edge-color: #475569;
  --ngx-visual-edge-active-color: #f8fafc;
  --ngx-visual-container-bg: #1e293b99;
  --ngx-visual-accent: #22d3ee;
  --ngx-visual-port-color: #64748b;
  --ngx-visual-node-bg: #1e293b;
  --ngx-visual-node-border: #334155;
  --ngx-visual-label-color: #cbd5e1;
}
```

## Notes

- Node `data` must be structured-cloneable (history and clipboard use `structuredClone`).
- Rendering is plain DOM + one SVG layer; comfortable into the hundreds of nodes.
- Everything is signals: `OnPush` + zoneless ready, no rxjs anywhere.

## License

MIT
