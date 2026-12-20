import { RefreshCw, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { AuroraBackdrop } from '../app/layouts/aurora-backdrop.tsx';
import { Button, ButtonLink, EmptyState } from '../components/ui/index.ts';
import { refreshSession } from '../features/auth/auth-store.ts';

// Someone who is signed in on this device opened their portal, but the server could not
// be reached to renew the login: usually the installed app, started with no signal. They
// are not signed out, so they are not asked for their password. The page they wanted
// opens by itself when the connection is back (auth-store.ts listens for that).
export function LoginUnreachable() {
  const [trying, setTrying] = useState(false);

  const tryAgain = (): void => {
    setTrying(true);
    void refreshSession().finally(() => setTrying(false));
  };

  return (
    <div className="relative isolate grid min-h-dvh place-items-center px-4">
      <AuroraBackdrop />
      <main>
        <EmptyState
          headingLevel={1}
          icon={WifiOff}
          title="We can’t reach The Study Shack"
          description="You are still signed in on this device. Your page opens as soon as the connection is back."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                loading={trying}
                onClick={tryAgain}
                leftIcon={<RefreshCw aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Try again
              </Button>
              <ButtonLink to="/sign-in" variant="secondary">
                Go to Sign in
              </ButtonLink>
            </div>
          }
        />
      </main>
    </div>
  );
}
