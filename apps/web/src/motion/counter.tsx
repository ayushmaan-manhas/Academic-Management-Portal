import { animate, useInView } from 'motion/react';
import { useEffect, useRef } from 'react';
import { cn } from '../lib/cn.ts';
import { useReducedMotion } from './motion-preference.tsx';
import { ease } from './tokens.ts';

interface CounterProps {
  to: number;
  from?: number;
  // Seconds the count takes.
  seconds?: number;
  // Turns the number into text, e.g. to add "%" or format rupees.
  format?: (value: number) => string;
  className?: string;
}

const defaultFormat = (value: number): string => value.toLocaleString('en-IN');

// Counts up to a number when it scrolls into view. Screen readers get the final
// value at once, and reduced motion shows it without counting.
export function Counter({
  to,
  from = 0,
  seconds = 1.6,
  format = defaultFormat,
  className,
}: CounterProps) {
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const visibleRef = useRef<HTMLSpanElement>(null);
  const inView = useInView(wrapperRef, { once: true, margin: '0px 0px -10% 0px' });
  const reduced = useReducedMotion();

  // Keep the newest format function without restarting the animation when it changes.
  const formatRef = useRef(format);
  useEffect(() => {
    formatRef.current = format;
  }, [format]);

  useEffect(() => {
    const node = visibleRef.current;
    if (!node) return;

    if (reduced) {
      node.textContent = formatRef.current(to);
      return;
    }
    if (!inView) {
      node.textContent = formatRef.current(from);
      return;
    }

    // The text is written straight to the DOM, so React doesn't re-render on every frame.
    const controls = animate(from, to, {
      duration: seconds,
      ease: ease.outExpo,
      onUpdate: (value) => {
        node.textContent = formatRef.current(Math.round(value));
      },
    });
    return () => controls.stop();
  }, [from, to, seconds, inView, reduced]);

  return (
    <span ref={wrapperRef} className={cn('tabular-nums', className)}>
      <span ref={visibleRef} aria-hidden="true">
        {format(reduced ? to : from)}
      </span>
      <span className="sr-only">{format(to)}</span>
    </span>
  );
}
