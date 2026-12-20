import { useEffect, useRef, type RefObject } from 'react';

// Opens and closes a native <dialog> to match an `open` flag.
// showModal() is what gives the focus trap, Escape to close, and the inert page behind.
//
// The browser focuses the first focusable element inside when the dialog opens. To start
// somewhere else, such as a search box, mark that element with `data-autofocus`.
// (React's `autoFocus` won't do: it runs once, when the element is created, and the
// dialog's contents are created while it is still closed.)
export function useDialogElement(open: boolean): RefObject<HTMLDialogElement | null> {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return ref;
}
