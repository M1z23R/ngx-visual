import { Directive, TemplateRef, inject } from '@angular/core';
import { IBlueprintStageContext } from './blueprint.types';

/** Replaces the content of every stage card (icon, name, meta) with your own markup. */
@Directive({
  selector: 'ng-template[ngxBlueprintStage]',
})
export class BlueprintStageTemplateDirective {
  readonly templateRef = inject(TemplateRef<IBlueprintStageContext>);

  static ngTemplateContextGuard(
    _dir: BlueprintStageTemplateDirective,
    ctx: unknown,
  ): ctx is IBlueprintStageContext {
    return true;
  }
}
