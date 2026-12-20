import { useEffect, type RefObject } from 'react';

// Closes a popover when the user presses outside it or presses Escape.
// `ref` is the element that holds both the trigger and the popover.
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onDismiss: () => void,
): void {
  useEffect(() => {
    if (!active) return;

    const handlePointerDown = (event: PointerEvent): void => {
      const root = ref.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        onDismiss();
      }
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onDismiss();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [ref, active, onDismiss]);
}
