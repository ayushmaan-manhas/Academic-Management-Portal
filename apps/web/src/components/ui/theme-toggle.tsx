import { Moon, Sun } from 'lucide-react';
import type { MouseEvent } from 'react';
import { useTheme } from '../../app/theme/theme-provider.tsx';
import { cn } from '../../lib/cn.ts';

// Switches between the dark and light themes. The new theme spreads out in a
// circle from this button (see theme-provider.tsx).
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setChoice } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';

  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    setChoice(next, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  const icon =
    'absolute inset-0 m-auto size-5 transition-[opacity,rotate,scale] duration-300 ease-out-expo';

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`Switch to ${next} theme`}
      className={cn(
        'relative grid size-10 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink',
        className,
      )}
    >
      <Sun
        aria-hidden="true"
        strokeWidth={1.5}
        className={cn(icon, theme === 'dark' ? 'scale-50 rotate-90 opacity-0' : 'opacity-100')}
      />
      <Moon
        aria-hidden="true"
        strokeWidth={1.5}
        className={cn(icon, theme === 'dark' ? 'opacity-100' : 'scale-50 -rotate-90 opacity-0')}
      />
    </button>
  );
}
