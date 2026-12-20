import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { readStored, writeStored } from '../../lib/storage.ts';
import { useMediaQuery } from '../../lib/use-media-query.ts';

// The same key is read by the inline script in index.html, which sets the theme
// before the first paint so the page never flashes the wrong one.
export const THEME_STORAGE_KEY = 'study-shack:theme';

export type Theme = 'dark' | 'light';
export type ThemeChoice = Theme | 'system';

interface ThemeContextValue {
  // The theme on screen right now.
  theme: Theme;
  // What the user picked. "system" follows the device setting.
  choice: ThemeChoice;
  // Changes the theme. Pass the click position to start the circular reveal there.
  setChoice: (choice: ThemeChoice, origin?: { x: number; y: number }) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readChoice(): ThemeChoice {
  const stored = readStored(THEME_STORAGE_KEY);
  return stored === 'dark' || stored === 'light' ? stored : 'system';
}

// The phone's status bar takes the page's own colour (--color-surface-base). A <meta>
// tag cannot read a CSS variable, so the two values are written out here and in index.html.
const STATUS_BAR: Record<Theme, string> = { dark: '#0e0816', light: '#fdfdfd' };

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', STATUS_BAR[theme]);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemPrefersLight = useMediaQuery('(prefers-color-scheme: light)');
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const theme: Theme = choice === 'system' ? (systemPrefersLight ? 'light' : 'dark') : choice;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      choice,
      setChoice: (next, origin) => {
        const commit = (): void => {
          // flushSync makes React update the page inside the transition's snapshot step.
          flushSync(() => setChoiceState(next));
          const resolved =
            next === 'system'
              ? window.matchMedia('(prefers-color-scheme: light)').matches
                ? 'light'
                : 'dark'
              : next;
          applyTheme(resolved);
          writeStored(THEME_STORAGE_KEY, next === 'system' ? null : next);
        };

        const reduced = document.documentElement.dataset.reduceMotion === 'true';
        if (!origin || reduced || typeof document.startViewTransition !== 'function') {
          commit();
          return;
        }

        // View Transitions API: the browser takes a picture of the old page, runs commit(),
        // then we reveal the new page through a growing circle.
        const transition = document.startViewTransition(commit);
        const radius = Math.hypot(
          Math.max(origin.x, window.innerWidth - origin.x),
          Math.max(origin.y, window.innerHeight - origin.y),
        );
        void transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${origin.x}px ${origin.y}px)`,
                  `circle(${radius}px at ${origin.x}px ${origin.y}px)`,
                ],
              },
              {
                duration: 520,
                easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                pseudoElement: '::view-transition-new(root)',
              },
            );
          })
          .catch(() => {
            // The transition was skipped (for example the tab was hidden). The theme is still applied.
          });
      },
    }),
    [theme, choice],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return value;
}
