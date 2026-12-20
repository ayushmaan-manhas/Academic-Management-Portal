import { createElement, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { cn } from '../lib/cn.ts';
import { useReducedMotion } from './motion-preference.tsx';

const SplitEffect = lazy(() => import('./gsap/split-effect.tsx'));

interface SplitHeadlineProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'p';
  className?: string;
}

// A kinetic headline: its words slide up one after another as it enters the screen.
// The heading itself is plain HTML. The animation code (GSAP SplitText) loads lazily.
// Under reduced motion the heading simply shows.
//
// Splitting wraps every line and word in its own element, which screen readers would
// read out in pieces. So the heading holds two copies of the text: a visually hidden
// one for screen readers, and the animated one, which is hidden from them.
export function SplitHeadline({ text, as = 'h2', className }: SplitHeadlineProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const reduced = useReducedMotion();
  // The heading stays hidden until the effect is ready, so it doesn't flash before animating.
  const [waiting, setWaiting] = useState(!reduced);

  useEffect(() => {
    if (!waiting) return;
    // Safety net: if the animation code is slow or fails to load, show the heading anyway.
    const timer = window.setTimeout(() => setWaiting(false), 1800);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  return (
    <>
      {createElement(
        as,
        { className: cn(className, waiting && !reduced && 'opacity-0') },
        <span className="sr-only">{text}</span>,
        <span ref={ref} aria-hidden="true" className="block">
          {text}
        </span>,
      )}
      {!reduced && (
        <Suspense fallback={null}>
          <SplitEffect target={ref} onReady={() => setWaiting(false)} />
        </Suspense>
      )}
    </>
  );
}
