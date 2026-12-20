import { useSyncExternalStore } from 'react';

// Installing the website as an app ("Add to Home screen").
//
// Chrome, Edge and Samsung Internet tell the page when the site can be installed, with a
// `beforeinstallprompt` event. The page keeps that event and uses it later, when the
// person presses our own "Install the app" button. Safari on an iPhone has no such
// event: there the person adds the site from the Share menu, so we show how.
//
// This file is in the first download, because the event can arrive before anything
// else has loaded. It is kept tiny for that reason.

// The event is not in TypeScript's own types yet.
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// - ready:       the browser can install it now; our button opens the browser's own sheet
// - ios:         an iPhone or iPad, where it is added by hand from the Share menu
// - installed:   this is the installed app, or it has just been installed
// - unavailable: this browser has not offered it (Firefox on a computer, or not yet)
export type InstallState = 'ready' | 'ios' | 'installed' | 'unavailable';

let saved: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

// True when the page runs as the installed app, in its own window.
export function isInstalledApp(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

// An iPad says it is a Mac, so it is told apart by its touch screen.
export function isAppleTouchDevice(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

// Called once, when the app starts (main.tsx).
export function watchInstallPrompt(): void {
  installed = isInstalledApp();
  window.addEventListener('beforeinstallprompt', (event) => {
    // Stop the browser's own small banner: the page offers the button instead.
    event.preventDefault();
    saved = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    saved = null;
    installed = true;
    emit();
  });
}

function getState(): InstallState {
  if (installed) return 'installed';
  if (saved) return 'ready';
  return isAppleTouchDevice() ? 'ios' : 'unavailable';
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getState, () => 'unavailable');
}

// Opens the browser's install sheet. Resolves true if the person said yes.
export async function promptInstall(): Promise<boolean> {
  const event = saved;
  if (!event) return false;
  // The browser lets each event be used once.
  saved = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  emit();
  return outcome === 'accepted';
}

// Tests start each case from a clean slate.
export function resetInstallForTests(): void {
  saved = null;
  installed = false;
  emit();
}
