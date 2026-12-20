import { useScroll, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { useRef, type ReactNode } from 'react';
import { useReducedMotion } from './motion-preference.tsx';

interface ParallaxProps {
  children: ReactNode;
  className?: string;
  // How far the content travels while it crosses the screen, in pixels.
  // A bigger number looks closer to the viewer.
  distance?: number;
}

// Moves its content slower or faster than the page scroll, which gives depth.
// Off under reduced motion.
export function Parallax({ children, className, distance = 60 }: ParallaxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  // Progress runs 0 to 1 from "enters at the bottom" to "leaves at the top".
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [distance, -distance]);

  return (
    <div ref={ref} className={className}>
      <m.div style={reduced ? undefined : { y }}>{children}</m.div>
    </div>
  );
}
