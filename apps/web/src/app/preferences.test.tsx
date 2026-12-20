import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ReduceMotionSwitch } from '../components/ui/reduce-motion-switch.tsx';
import { ThemeToggle } from '../components/ui/theme-toggle.tsx';
import { MotionPreferenceProvider, useReducedMotion } from '../motion/motion-preference.tsx';
import { mockMatchMedia } from '../test/setup.ts';
import { ThemeProvider } from './theme/theme-provider.tsx';

function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <MotionPreferenceProvider>{children}</MotionPreferenceProvider>
    </ThemeProvider>
  );
}

function MotionReadout() {
  return <p>motion is {useReducedMotion() ? 'reduced' : 'full'}</p>;
}

const root = document.documentElement;

describe('theme', () => {
  it('follows the device when the user has not chosen', () => {
    mockMatchMedia((query) => query.includes('prefers-color-scheme: light'));
    render(<ThemeToggle />, { wrapper: Providers });

    expect(root.dataset.theme).toBe('light');
  });

  it('defaults to dark, then switches and remembers the choice', async () => {
    render(<ThemeToggle />, { wrapper: Providers });
    expect(root.dataset.theme).toBe('dark');

    await userEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(root.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('study-shack:theme')).toBe('light');
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument();
  });

  it('uses a remembered choice over the device setting', () => {
    window.localStorage.setItem('study-shack:theme', 'dark');
    mockMatchMedia((query) => query.includes('prefers-color-scheme: light'));
    render(<ThemeToggle />, { wrapper: Providers });

    expect(root.dataset.theme).toBe('dark');
  });
});

describe('reduced motion', () => {
  it('is off by default, and the switch turns it on and remembers it', async () => {
    render(
      <>
        <MotionReadout />
        <ReduceMotionSwitch />
      </>,
      { wrapper: Providers },
    );
    expect(screen.getByText('motion is full')).toBeInTheDocument();
    expect(root.dataset.reduceMotion).toBe('false');

    await userEvent.click(screen.getByRole('switch', { name: 'Reduce motion' }));
    expect(screen.getByText('motion is reduced')).toBeInTheDocument();
    expect(root.dataset.reduceMotion).toBe('true');
    expect(window.localStorage.getItem('study-shack:reduce-motion')).toBe('true');
  });

  it('is on when the device asks for it, and the switch cannot turn it off', () => {
    mockMatchMedia((query) => query.includes('prefers-reduced-motion: reduce'));
    render(
      <>
        <MotionReadout />
        <ReduceMotionSwitch />
      </>,
      { wrapper: Providers },
    );

    expect(screen.getByText('motion is reduced')).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: /Reduce motion/ });
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
  });
});
