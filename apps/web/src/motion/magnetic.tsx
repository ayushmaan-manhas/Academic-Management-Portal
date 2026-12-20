import { useSpring } from 'motion/react';
import * as m from 'motion/react-m';
import type { PointerEvent, ReactNode } from 'react';
import { cn } from '../lib/cn.ts';
import { useFinePointer } from '../lib/use-media-query.ts';
import { useReducedMotion } from './motion-preference.tsx';

interface MagneticProps {
  children: ReactNode;
  className?: string;
  // How strongly the content follows the pointer: 0 is not at all, 1 is fully.
  strength?: number;
}

const springOptions = { stiffness: 260, damping: 16, mass: 0.5 };

// Pulls its content a little towards the pointer, like a magnet, and lets it spring back.
// Mouse and trackpad only: it is off on touch screens and under reduced motion.
export function Magnetic({ children, className, strength = 0.3 }: MagneticProps) {
  const finePointer = useFinePointer();
  const reduced = useReducedMotion();
  const enabled = finePointer && !reduced;
  const x = useSpring(0, springOptions);
  const y = useSpring(0, springOptions);

  if (!enabled) {
    return <span className={cn('inline-block', className)}>{children}</span>;
  }

  const handleMove = (event: PointerEvent<HTMLSpanElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    x.set((event.clientX - (rect.left + rect.width / 2)) * strength);
    y.set((event.clientY - (rect.top + rect.height / 2)) * strength);
  };

  const handleLeave = (): void => {
    x.set(0);
    y.set(0);
  };

  return (
    <m.span
      className={cn('inline-block', className)}
      style={{ x, y }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
    >
      {children}
    </m.span>
  );
}
