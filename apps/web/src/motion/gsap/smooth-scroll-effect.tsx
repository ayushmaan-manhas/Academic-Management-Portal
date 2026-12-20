import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect } from 'react';
import { setActiveLenis } from '../lenis-store.ts';
import { gsap, ScrollTrigger } from './register.ts';

// Lazy-loaded part of SmoothScroll. Lenis smooths wheel scrolling, and GSAP's
// ScrollTrigger drives scroll animations. They must share one clock:
// - GSAP's ticker calls lenis.raf, so both update in the same frame.
// - Lenis tells ScrollTrigger about every scroll.
// Without this, pinned sections jump.
export default function SmoothScrollEffect() {
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.1,
      // Stop by itself while the page can't scroll, e.g. when a dialog is open.
      autoToggle: true,
      anchors: true,
    });
    setActiveLenis(lenis);

    lenis.on('scroll', () => ScrollTrigger.update());
    const tick = (time: number): void => {
      // GSAP gives seconds; Lenis wants milliseconds.
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      setActiveLenis(null);
    };
  }, []);

  return null;
}
