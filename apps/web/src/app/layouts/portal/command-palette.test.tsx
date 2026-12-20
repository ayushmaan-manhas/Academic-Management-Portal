import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CalendarCheck, IndianRupee, LayoutDashboard } from 'lucide-react';
import { useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeAll, describe, expect, it } from 'vitest';
import { MotionPreferenceProvider } from '../../../motion/motion-preference.tsx';
import { ThemeProvider } from '../../theme/theme-provider.tsx';
import { CommandPalette } from './command-palette.tsx';
import type { PortalNavItem } from './portal-nav.ts';

const navItems: ReadonlyArray<PortalNavItem> = [
  { to: '/student', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/student/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/student/fees', label: 'Fees', icon: IndianRupee },
];

// jsdom has the <dialog> element but not showModal() and close(), so these stand in.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

function Harness() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open palette
      </button>
      <p>at {location.pathname}</p>
      <CommandPalette open={open} onClose={() => setOpen(false)} navItems={navItems} />
    </>
  );
}

function renderPalette() {
  return render(
    <MemoryRouter initialEntries={['/student']}>
      <ThemeProvider>
        <MotionPreferenceProvider>
          <Harness />
        </MotionPreferenceProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('CommandPalette', () => {
  it('puts the cursor in the search box when it opens, so typing works straight away', async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.click(screen.getByRole('button', { name: 'Open palette' }));
    expect(screen.getByPlaceholderText('Search pages and actions')).toHaveFocus();
  });

  it('filters as you type and goes to the page on Enter', async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.click(screen.getByRole('button', { name: 'Open palette' }));
    await user.keyboard('fee');
    expect(screen.getByRole('option', { name: 'Fees' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Attendance' })).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.getByText('at /student/fees')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute('open');
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderPalette();

    await user.click(screen.getByRole('button', { name: 'Open palette' }));
    await user.keyboard('zzzz');
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
  });

  it('switches the theme from the palette', async () => {
    const user = userEvent.setup();
    renderPalette();
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Open palette' }));
    await user.keyboard('theme{Enter}');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
