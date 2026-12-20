import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { duration, ease } from './tokens.ts';

interface StaggerProps {
  children: ReactNode;
  className?: string;
  // Seconds between one child starting and the next.
  gap?: number;
  delay?: number;
}

// Reveals its StaggerItem children one after another when the group scrolls into view.
export function Stagger({ children, className, gap = 0.08, delay = 0 }: StaggerProps) {
  return (
    <m.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: gap, delayChildren: delay } },
      }}
    >
      {children}
    </m.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <m.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 22 },
        show: { opacity: 1, y: 0, transition: { duration: duration.reveal, ease: ease.outExpo } },
      }}
    >
      {children}
    </m.div>
  );
}
