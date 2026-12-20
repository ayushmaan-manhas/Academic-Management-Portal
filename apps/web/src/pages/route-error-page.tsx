import { RefreshCw, TriangleAlert, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { AuroraBackdrop } from '../app/layouts/aurora-backdrop.tsx';
import { Button, ButtonLink, EmptyState } from '../components/ui/index.ts';
import { reloadLatest } from '../pwa/reload-latest.ts';

// Shown when a page crashes while rendering, or when its code cannot be loaded: with no
// connection, or because a new version has replaced the files. It stands alone, without
// the normal layout, because the layout itself may be what failed.
export function RouteErrorPage() {
  const error = useRouteError();
  const [reloading, setReloading] = useState(false);
  const [offline] = useState(() => !navigator.onLine);
  const detail = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Unknown error';

  return (
    <div className="relative isolate grid min-h-dvh place-items-center px-4">
      <AuroraBackdrop />
      <main>
        <EmptyState
          headingLevel={1}
          tone={offline ? 'neutral' : 'danger'}
          icon={offline ? WifiOff : TriangleAlert}
          title={offline ? 'This page needs a connection' : 'Something went wrong'}
          description={
            offline
              ? 'It has not been opened on this device before. Connect to the internet, then reload.'
              : 'This page hit a problem. Reloading usually fixes it.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                loading={reloading}
                onClick={() => {
                  setReloading(true);
                  void reloadLatest();
                }}
                leftIcon={<RefreshCw aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Reload the page
              </Button>
              <ButtonLink to="/" variant="secondary">
                Back to home
              </ButtonLink>
            </div>
          }
        />
        {import.meta.env.DEV ? (
          <p className="mx-auto max-w-md text-center font-mono text-xs break-words text-ink-muted">
            {detail}
          </p>
        ) : null}
      </main>
    </div>
  );
}
