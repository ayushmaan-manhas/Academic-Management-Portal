import { useSpring } from 'motion/react';
import * as m from 'motion/react-m';
import type { PointerEvent, ReactNode } from 'react';
import { cn } from '../lib/cn.ts';
import { useFinePointer } from '../lib/use-media-query.ts';
import { useReducedMotion } from './motion-preference.tsx';

interface TiltProps {
  children: ReactNode;
  className?: string;
  // The largest tilt, in degrees.
  max?: number;
}

const springOptions = { stiffness: 220, damping: 18, mass: 0.6 };

// Tilts its content in 3D towards the pointer. Mouse and trackpad only:
// it is off on touch screens and under reduced motion.
export function Tilt({ children, className, max = 9 }: TiltProps) {
  const finePointer = useFinePointer();
  const reduced = useReducedMotion();
  const enabled = finePointer && !reduced;
  const rotateX = useSpring(0, springOptions);
  const rotateY = useSpring(0, springOptions);

  if (!enabled) {
    return <div className={className}>{children}</div>;
  }

  const handleMove = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    // -0.5 at the left or top edge, 0.5 at the right or bottom edge.
    const horizontal = (event.clientX - rect.left) / rect.width - 0.5;
    const vertical = (event.clientY - rect.top) / rect.height - 0.5;
    rotateY.set(horizontal * 2 * max);
    rotateX.set(-vertical * 2 * max);
  };

  const handleLeave = (): void => {
    rotateX.set(0);
    rotateY.set(0);
  };

  return (
    <div className={cn('[perspective:900px]', className)}>
      <m.div
        className="h-full [transform-style:preserve-3d]"
        style={{ rotateX, rotateY }}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
      >
        {children}
      </m.div>
    </div>
  );
}
