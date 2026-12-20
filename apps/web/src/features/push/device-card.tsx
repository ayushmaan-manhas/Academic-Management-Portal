import { BellRing, Smartphone } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Button,
  Card,
  Notice,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api-client.ts';
import { InstallApp, InstallFromMenuHint, IosInstallDialog } from '../../pwa/install-app.tsx';
import { useAuth } from '../auth/auth-store.ts';
import type { PushState } from './push-device.ts';
import { usePushConfig, usePushState, useSetPush } from './push-queries.ts';

// What the switch's small print says in each state.
const SWITCH_NOTE: Record<PushState, string> = {
  on: 'On. Fee reminders, messages and news reach this device even when the app is closed.',
  off: 'Off. You see new messages only while the app is open.',
  blocked: 'Blocked in this browser.',
  'needs-install': 'Add the app to your Home Screen first.',
  'no-worker': 'Not available in this window.',
  'server-off': 'Not set up yet.',
  unsupported: 'This browser cannot show notifications.',
};

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4">
      <span className="glass grid size-11 shrink-0 place-items-center rounded-full text-brand">
        {icon}
      </span>
      <div className="grid min-w-0 flex-1 gap-3">{children}</div>
    </div>
  );
}

// "This device": the push notification switch, and installing the app. It sits at the
// top of both portals' Notifications pages.
export function DeviceCard() {
  const { user } = useAuth();
  const config = usePushConfig();
  const publicKey = config.data?.publicKey;
  const state = usePushState(publicKey);
  const setPush = useSetPush(user?.id ?? '', publicKey ?? null);
  const [showSteps, setShowSteps] = useState(false);
  if (!user) return null;

  const current = state.data;
  const canSwitch = current === 'on' || current === 'off';

  const change = (on: boolean): void => {
    setPush.mutate(on, {
      onSuccess: (next) => {
        if (next === 'on') toast.success('Notifications are on for this device');
        else if (on && next === 'off')
          toast.info('Notifications stay off', {
            description: 'You closed the browser’s question without allowing them.',
          });
        else if (!on) toast.success('Notifications are off for this device');
      },
      onError: (err) => {
        toast.error('Notifications could not be changed', {
          description:
            err instanceof ApiError ? err.message : 'Check your connection and try again.',
        });
      },
    });
  };

  return (
    <Card aria-labelledby="device-title">
      <div className="grid gap-6">
        <h3 id="device-title" className="font-display text-lg font-medium text-ink">
          This device
        </h3>

        <Row icon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}>
          {config.isError ? (
            <Notice
              tone="danger"
              title="The notification setting could not load"
              action={
                <Button variant="secondary" size="sm" onClick={() => void config.refetch()}>
                  Try again
                </Button>
              }
            >
              Check your connection and try again.
            </Notice>
          ) : !current ? (
            <SkeletonGroup label="Loading the notification setting" className="grid gap-2">
              <Skeleton className="h-7 w-64 max-w-full" />
              <Skeleton className="h-4 w-80 max-w-full" />
            </SkeletonGroup>
          ) : (
            <>
              <Switch
                label="Notifications on this device"
                description={SWITCH_NOTE[current]}
                checked={current === 'on'}
                disabled={!canSwitch || setPush.isPending}
                onChange={(event) => change(event.target.checked)}
              />
              {current === 'blocked' ? (
                <Notice tone="warning" title="Notifications are blocked for this site">
                  Open the site’s settings in your browser (the icon beside the address), allow
                  notifications, then come back to this page.
                </Notice>
              ) : null}
              {current === 'needs-install' ? (
                <Notice
                  tone="info"
                  title="On an iPhone or iPad, install the app first"
                  action={
                    <Button variant="secondary" size="sm" onClick={() => setShowSteps(true)}>
                      Show me how
                    </Button>
                  }
                >
                  Notifications work once The Study Shack is on your Home Screen and opened from
                  there.
                </Notice>
              ) : null}
              {current === 'server-off' ? (
                <Notice tone="info">
                  {user.role === 'admin'
                    ? 'Push notifications are not set up on the server. The README explains how, under “Push notifications”.'
                    : 'The academy has not turned push notifications on yet. Your messages still arrive here and by email.'}
                </Notice>
              ) : null}
              {current === 'no-worker' ? (
                <Notice tone="info">
                  {import.meta.env.DEV
                    ? 'Push needs the built site. Run “npm run build” and “npm run preview” for the web app, and open it on port 4173.'
                    : 'Notifications are not available in a private window. Open the site in a normal window.'}
                </Notice>
              ) : null}
            </>
          )}
        </Row>

        <Row icon={<Smartphone aria-hidden="true" className="size-5" strokeWidth={1.5} />}>
          <div>
            <p className="text-sm leading-6 text-ink">The Study Shack as an app</p>
            <p className="text-sm leading-6 text-ink-muted">
              It opens from your home screen in its own window, and starts even with no connection.
            </p>
          </div>
          <div>
            <InstallApp
              variant="secondary"
              fallback={<InstallFromMenuHint className="text-sm leading-6 text-ink-muted" />}
            />
          </div>
        </Row>
      </div>
      <IosInstallDialog open={showSteps} onClose={() => setShowSteps(false)} />
    </Card>
  );
}
