import { lazy, Suspense } from 'react';
import { useReducedMotion } from './motion-preference.tsx';

const SmoothScrollEffect = lazy(() => import('./gsap/smooth-scroll-effect.tsx'));

// Turns on smooth scrolling (Lenis, synced with GSAP ScrollTrigger) for the public pages.
// The portals don't use it, and it is off under reduced motion.
export function SmoothScroll() {
  const reduced = useReducedMotion();
  if (reduced) return null;

  return (
    <Suspense fallback={null}>
      <SmoothScrollEffect />
    </Suspense>
  );
}
