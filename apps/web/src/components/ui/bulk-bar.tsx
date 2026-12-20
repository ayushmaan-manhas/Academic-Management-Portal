import { X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../../motion/motion-preference.tsx';
import { Button } from './button.tsx';

interface BulkBarProps {
  // How many rows are chosen. The bar shows while this is above 0.
  count: number;
  // What one row is called: "fee" gives "3 fees chosen".
  noun: string;
  onClear: () => void;
  // The actions for the chosen rows, as buttons.
  children: ReactNode;
}

// The bar that slides up from the bottom of the screen while rows of a list are
// chosen, with what can be done to all of them at once. It sits above the phone's
// tab bar. Under reduced motion it fades in instead of sliding.
export function BulkBar({ count, noun, onClear, children }: BulkBarProps) {
  const reduced = useReducedMotion();
  const offset = reduced ? 0 : 32;

  return (
    <AnimatePresence>
      {count > 0 ? (
        <m.div
          role="region"
          aria-label={`Actions for the chosen ${noun}s`}
          initial={{ opacity: 0, y: offset }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: offset }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-x-3 bottom-24 z-30 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card glass-strong px-4 py-3 shadow-lift lg:bottom-6"
        >
          <p aria-live="polite" className="text-sm font-medium text-ink tabular-nums">
            {count} {count === 1 ? noun : `${noun}s`} chosen
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {children}
            <Button
              variant="ghost"
              size="sm"
              onClick={onClear}
              leftIcon={<X aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Clear
            </Button>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
