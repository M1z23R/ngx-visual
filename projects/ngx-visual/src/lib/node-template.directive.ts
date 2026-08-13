import { Directive, TemplateRef, inject, input } from '@angular/core';
import { INodeTemplateContext } from './types';

@Directive({
  selector: 'ng-template[ngxNodeType]',
})
export class NodeTypeTemplateDirective {
  readonly ngxNodeType = input.required<string>();
  readonly templateRef = inject(TemplateRef<INodeTemplateContext>);

  static ngTemplateContextGuard(
    _dir: NodeTypeTemplateDirective,
    ctx: unknown,
  ): ctx is INodeTemplateContext {
    return true;
  }
}
