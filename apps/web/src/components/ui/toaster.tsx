import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert } from 'lucide-react';
import { Toaster as SonnerToaster } from 'sonner';
import { useTheme } from '../../app/theme/theme-provider.tsx';

// Shows toast messages (the small notes that pop up after an action).
// Render it once near the top of the app, then call toast() from anywhere:
//   import { toast } from '../components/ui';
//   toast.success('Payment verified');
// Every toast type has its own icon, so its meaning isn't carried by colour alone.
export function Toaster() {
  const { theme } = useTheme();

  return (
    <SonnerToaster
      theme={theme}
      position="top-right"
      // Start below the floating header and the portal's top bar, so a toast never covers them.
      offset={{ top: 92, right: 20 }}
      mobileOffset={{ top: 84, left: 12, right: 12 }}
      closeButton
      gap={10}
      icons={{
        success: (
          <CircleCheck aria-hidden="true" className="size-5 text-success" strokeWidth={1.5} />
        ),
        error: <CircleX aria-hidden="true" className="size-5 text-danger" strokeWidth={1.5} />,
        warning: (
          <TriangleAlert aria-hidden="true" className="size-5 text-warning" strokeWidth={1.5} />
        ),
        info: <Info aria-hidden="true" className="size-5 text-info" strokeWidth={1.5} />,
        loading: (
          <LoaderCircle
            aria-hidden="true"
            className="size-5 animate-spin text-brand"
            strokeWidth={1.5}
          />
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            '!rounded-control !border !border-line !bg-surface-raised !text-ink !shadow-lift !font-body',
          title: '!text-sm !font-medium !text-ink',
          description: '!text-sm !text-ink-muted',
          actionButton: '!rounded-lg !bg-leaf !text-on-leaf !font-medium',
          cancelButton: '!rounded-lg !bg-glass !text-ink',
          closeButton: '!border-line !bg-surface-raised !text-ink-muted',
        },
      }}
    />
  );
}
