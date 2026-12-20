import { CircleCheck, Download, EllipsisVertical, Plus, Share, SquarePlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Badge, Button, Dialog, toast } from '../components/ui/index.ts';
import { promptInstall, useInstallState } from './install.ts';

const iosSteps = [
  { icon: Share, text: 'Tap the Share button in the browser’s toolbar.' },
  { icon: SquarePlus, text: 'Scroll down and choose “Add to Home Screen”.' },
  { icon: Plus, text: 'Tap “Add”. The Study Shack appears among your apps.' },
] as const;

// How to add the site to an iPhone's Home Screen. Safari gives a page no way to do it
// for the person, so the page can only show the three taps.
export function IosInstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add The Study Shack to your Home Screen"
      description="On an iPhone or iPad the app is added from the browser’s Share menu. It takes three taps."
      footer={<Button onClick={onClose}>Got it</Button>}
    >
      <ol className="grid gap-4">
        {iosSteps.map((step, index) => {
          const Icon = step.icon;
          return (
            <li key={step.text} className="flex items-center gap-4">
              <span className="glass grid size-11 shrink-0 place-items-center rounded-full text-brand">
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.5} />
              </span>
              <span className="text-sm leading-6 text-ink">
                <span className="sr-only">Step {index + 1}:</span> {step.text}
              </span>
            </li>
          );
        })}
      </ol>
    </Dialog>
  );
}

interface InstallAppProps {
  size?: 'md' | 'lg';
  variant?: 'primary' | 'secondary';
  // Shown where the browser has not offered to install the site. Leave it out to show
  // nothing there.
  fallback?: ReactNode;
  // Shown in the installed app itself. Leave it out for the "Installed" badge.
  whenInstalled?: ReactNode;
  className?: string;
}

// The "Install the app" button, in whichever form this device needs.
export function InstallApp({
  size = 'md',
  variant = 'primary',
  fallback = null,
  whenInstalled,
  className,
}: InstallAppProps) {
  const state = useInstallState();
  const [showSteps, setShowSteps] = useState(false);
  const icon = <Download aria-hidden="true" className="size-5" strokeWidth={1.5} />;

  if (state === 'installed') {
    return whenInstalled === undefined ? (
      <Badge tone="success" icon={CircleCheck}>
        Installed on this device
      </Badge>
    ) : (
      whenInstalled
    );
  }

  if (state === 'ready') {
    return (
      <Button
        size={size}
        variant={variant}
        className={className}
        leftIcon={icon}
        onClick={() => {
          void promptInstall().then((accepted) => {
            if (accepted) toast.success('The Study Shack is installed');
          });
        }}
      >
        Install the app
      </Button>
    );
  }

  if (state === 'ios') {
    return (
      <>
        <Button
          size={size}
          variant={variant}
          className={className}
          leftIcon={icon}
          onClick={() => setShowSteps(true)}
        >
          Add to Home Screen
        </Button>
        <IosInstallDialog open={showSteps} onClose={() => setShowSteps(false)} />
      </>
    );
  }

  return fallback;
}

// For a browser that has not offered to install the site: where to look instead.
export function InstallFromMenuHint({ className }: { className?: string }) {
  return (
    <p className={className}>
      <EllipsisVertical
        aria-hidden="true"
        className="mr-1 inline size-4 align-text-bottom"
        strokeWidth={1.5}
      />
      Open your browser’s menu and choose “Install app” or “Add to Home screen”. Chrome, Edge and
      Safari all have it.
    </p>
  );
}
