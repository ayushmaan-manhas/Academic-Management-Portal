import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mockMatchMedia } from '../test/setup.ts';
import { InstallApp, InstallFromMenuHint } from './install-app.tsx';
import { resetInstallForTests, watchInstallPrompt } from './install.ts';

const realUserAgent = navigator.userAgent;

function setUserAgent(value: string): void {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value });
}

// What Chrome sends a page when the site can be installed.
function browserOffersInstall(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const prompt = vi.fn(() => Promise.resolve());
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return { prompt, event };
}

beforeAll(() => {
  watchInstallPrompt();
});

afterEach(() => {
  setUserAgent(realUserAgent);
  act(() => resetInstallForTests());
});

const renderButton = () =>
  render(<InstallApp fallback={<InstallFromMenuHint className="hint" />} />);

describe('installing the app', () => {
  it('points to the browser’s menu until the browser offers to install', () => {
    renderButton();

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText(/Open your browser’s menu/)).toBeInTheDocument();
  });

  it('shows the button once the browser offers, and opens the browser’s own sheet', async () => {
    const user = userEvent.setup();
    renderButton();
    const { prompt, event } = browserOffersInstall();

    // The browser's own banner is held back in favour of the button.
    expect(event.defaultPrevented).toBe(true);
    await user.click(await screen.findByRole('button', { name: 'Install the app' }));

    expect(prompt).toHaveBeenCalledTimes(1);
    // The offer can be used once: the button goes until the browser offers again.
    expect(screen.queryByRole('button', { name: 'Install the app' })).not.toBeInTheDocument();
  });

  it('says so once the app is installed', async () => {
    renderButton();
    browserOffersInstall();
    await screen.findByRole('button', { name: 'Install the app' });

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(await screen.findByText('Installed on this device')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows an iPhone the three taps, since Safari cannot install for you', async () => {
    const user = userEvent.setup();
    setUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
    );
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Add to Home Screen' }));

    const dialog = screen.getByRole('dialog', { name: 'Add The Study Shack to your Home Screen' });
    expect(dialog).toHaveTextContent('Tap the Share button');
    expect(dialog).toHaveTextContent('Add to Home Screen');
  });

  it('knows when it is running as the installed app', () => {
    mockMatchMedia((query) => query.includes('display-mode: standalone'));
    // Read again, as on a fresh start of the app.
    watchInstallPrompt();
    renderButton();

    expect(screen.getByText('Installed on this device')).toBeInTheDocument();
  });
});
