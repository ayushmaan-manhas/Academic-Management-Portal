import { useState } from 'react';
import { Button, Notice } from '../../components/ui/index.ts';
import { useAuth } from '../../features/auth/auth-store.ts';
import { DeviceCard } from '../../features/push/device-card.tsx';
import { InstallApp, InstallFromMenuHint, IosInstallDialog } from '../../pwa/install-app.tsx';
import { Example, Section } from './section.tsx';

// The pieces of the installable app: the install button in each of its forms, and the
// "This device" card from the portals' Notifications pages.
export function AppSection() {
  const { user } = useAuth();
  const [showSteps, setShowSteps] = useState(false);

  return (
    <Section
      id="app"
      title="The app"
      description="The site installs as an app. The button takes whichever form this device needs: the browser’s own install prompt, the three taps for an iPhone, or a badge once it is installed. The development server has no service worker, so here it shows the fallback; the built site (npm run preview) shows the real button."
    >
      <Example title="Install button (primary, as on Home, and secondary, as in the portals)">
        <InstallApp
          size="lg"
          fallback={<InstallFromMenuHint className="max-w-md text-sm leading-6 text-ink-muted" />}
        />
        <InstallApp variant="secondary" />
      </Example>

      <Example title="The steps an iPhone is shown">
        <Button variant="secondary" onClick={() => setShowSteps(true)}>
          Show the iPhone steps
        </Button>
        <IosInstallDialog open={showSteps} onClose={() => setShowSteps(false)} />
      </Example>

      <Example title="This device (the push notification switch)" className="block max-w-2xl">
        {user ? (
          <DeviceCard />
        ) : (
          <Notice tone="info" title="Sign in to see this card">
            The switch belongs to a login, so it shows only to someone who is signed in.
          </Notice>
        )}
      </Example>
    </Section>
  );
}
