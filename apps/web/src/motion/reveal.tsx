import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { duration, ease } from './tokens.ts';

interface RevealProps {
  children: ReactNode;
  className?: string;
  // Seconds to wait before starting.
  delay?: number;
  // How far below its place the content starts, in pixels.
  offset?: number;
}

// Fades and lifts its content into place the first time it scrolls into view.
// Under reduced motion, Motion keeps the fade and drops the movement.
export function Reveal({ children, className, delay = 0, offset = 28 }: RevealProps) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: offset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: duration.reveal, ease: ease.outExpo, delay }}
    >
      {children}
    </m.div>
  );
}
