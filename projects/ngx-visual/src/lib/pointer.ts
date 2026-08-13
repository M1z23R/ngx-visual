export interface IPointerTrackHandlers {
  move?: (event: PointerEvent) => void;
  up?: (event: PointerEvent) => void;
}

export function trackPointer(handlers: IPointerTrackHandlers): void {
  const onMove = (event: PointerEvent) => handlers.move?.(event);
  const finish = (event: PointerEvent) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    handlers.up?.(event);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
}
