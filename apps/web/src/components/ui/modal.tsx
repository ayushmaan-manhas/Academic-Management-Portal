import { X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { useDialogElement } from '../../lib/use-dialog.ts';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  // Buttons at the bottom, e.g. Cancel and Save.
  footer?: ReactNode;
  className?: string;
}

type Placement = 'center' | 'right' | 'bottom';

const placements: Record<Placement, string> = {
  center:
    'modal-center m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[min(85dvh,44rem)] rounded-card',
  right: 'modal-right mr-0 ml-auto h-dvh max-h-none w-[min(26rem,100vw)] rounded-l-card',
  bottom: 'modal-bottom mt-auto mb-0 w-full max-w-none max-h-[85dvh] rounded-t-card',
};

// Shared by Dialog and Drawer. It is a native <dialog> opened with showModal(), which
// gives us, for free: focus kept inside, Escape to close, and the rest of the page
// made inert. The enter and exit animations are CSS (see dialog.modal in theme.css).
function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  placement,
}: ModalProps & { placement: Placement }) {
  const ref = useDialogElement(open);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      // Fires for Escape and for close(); keeps the parent's state in step. The browser
      // does not bubble "close", but React passes it up to parent components, so a dialog
      // opened from inside a drawer would close the drawer too without this check.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      // A click that lands on the dialog element itself is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-lenis-prevent
      className={cn(
        'modal glass-strong overflow-hidden p-0 text-ink shadow-lift',
        placements[placement],
        className,
      )}
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div>
            <h2 id={titleId} className="font-display text-lg font-medium text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm leading-6 text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
          >
            <X aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        {footer ? (
          <footer className="flex flex-wrap justify-end gap-3 border-t border-line px-6 py-4">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}

// A centred modal window, for confirmations and short forms.
export function Dialog(props: ModalProps) {
  return <Modal {...props} placement="center" />;
}

interface DrawerProps extends ModalProps {
  // "right" slides in from the side. "bottom" is a sheet that rises from the bottom, for phones.
  side?: 'right' | 'bottom';
}

// A panel that springs in from the edge of the screen, for notifications, filters and menus.
export function Drawer({ side = 'right', ...props }: DrawerProps) {
  return <Modal {...props} placement={side} />;
}
