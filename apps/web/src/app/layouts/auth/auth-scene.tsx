import { useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { cn } from '../../../lib/cn.ts';
import { useFinePointer } from '../../../lib/use-media-query.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';

// The animated side of the sign-in screens: a soft gradient mesh with school formulas
// floating in it. With a mouse, the formulas lean away from the pointer, nearer ones more
// than farther ones, which gives a feeling of depth. It is decoration only, so screen
// readers skip it, and under reduced motion it stays still.

interface Glyph {
  text: string;
  // Position, as a percentage of the glyph area.
  left: number;
  top: number;
  // Position on a phone, where the area is a small strip. Without it the glyph is hidden
  // on phones, so the few that remain have room.
  phone?: { left: number; top: number };
  // How far it moves with the pointer, in pixels. Bigger feels closer.
  depth: number;
  // Seconds to start the float animation early, so they don't bob in step.
  delay: number;
  className: string;
}

// Positions are inside the glyph area (see AuthScene), which keeps clear of the logo
// at the top and the headline at the bottom.
const GLYPHS: ReadonlyArray<Glyph> = [
  {
    text: 'π',
    left: 74,
    top: 4,
    phone: { left: 64, top: 2 },
    depth: 44,
    delay: 1.4,
    className: 'text-6xl text-leaf-ink',
  },
  {
    text: '∫',
    left: 56,
    top: 0,
    phone: { left: 32, top: 0 },
    depth: 14,
    delay: 4.1,
    className: 'text-5xl text-ink-muted',
  },
  {
    text: 'E = mc²',
    left: 46,
    top: 30,
    depth: 34,
    delay: 0.8,
    className: 'text-lg text-ink-muted',
  },
  { text: '√x', left: 12, top: 26, depth: 40, delay: 3.2, className: 'text-4xl text-leaf-ink' },
  { text: '∑', left: 84, top: 44, depth: 18, delay: 2.6, className: 'text-5xl text-brand' },
  {
    text: 'a² + b² = c²',
    left: 6,
    top: 54,
    phone: { left: 4, top: 56 },
    depth: 26,
    delay: 0,
    className: 'text-xl text-brand',
  },
  { text: '∞', left: 52, top: 60, depth: 48, delay: 3.6, className: 'text-4xl text-leaf-ink' },
  {
    text: 'θ',
    left: 30,
    top: 76,
    phone: { left: 76, top: 60 },
    depth: 22,
    delay: 2.2,
    className: 'text-5xl text-brand',
  },
  { text: 'H₂O', left: 74, top: 78, depth: 30, delay: 1.9, className: 'text-2xl text-leaf-ink' },
  {
    text: 'x = (−b ± √Δ) / 2a',
    left: 38,
    top: 92,
    depth: 12,
    delay: 0.4,
    className: 'max-lg:hidden text-base text-ink-muted',
  },
];

function FloatingGlyph({
  glyph,
  pointerX,
  pointerY,
}: {
  glyph: Glyph;
  pointerX: MotionValue<number>;
  pointerY: MotionValue<number>;
}) {
  // pointerX and pointerY run from -0.5 to 0.5. Moving against the pointer reads as depth.
  const x = useTransform(pointerX, (value) => -value * glyph.depth);
  const y = useTransform(pointerY, (value) => -value * glyph.depth);

  // The positions travel as CSS variables, so the classes can pick the phone or the wide one.
  const position = {
    '--glyph-left': `${glyph.left}%`,
    '--glyph-top': `${glyph.top}%`,
    '--glyph-phone-left': `${(glyph.phone ?? glyph).left}%`,
    '--glyph-phone-top': `${(glyph.phone ?? glyph).top}%`,
  } as CSSProperties;

  return (
    <m.span
      style={{ ...position, x, y }}
      className={cn(
        'absolute top-(--glyph-phone-top) left-(--glyph-phone-left) sm:top-(--glyph-top) sm:left-(--glyph-left)',
        !glyph.phone && 'max-sm:hidden',
      )}
    >
      <span
        style={{ animationDelay: `-${glyph.delay}s` }}
        className={cn(
          'block animate-float font-display font-medium whitespace-nowrap opacity-70',
          glyph.className,
        )}
      >
        {glyph.text}
      </span>
    </m.span>
  );
}

export function AuthScene({ children }: { children?: ReactNode }) {
  const finePointer = useFinePointer();
  const reduced = useReducedMotion();
  const interactive = finePointer && !reduced;

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  // Springs make the formulas trail the pointer smoothly instead of snapping to it.
  const pointerX = useSpring(rawX, { stiffness: 60, damping: 18 });
  const pointerY = useSpring(rawY, { stiffness: 60, damping: 18 });

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!interactive) return;
    const rect = event.currentTarget.getBoundingClientRect();
    rawX.set((event.clientX - rect.left) / rect.width - 0.5);
    rawY.set((event.clientY - rect.top) / rect.height - 0.5);
  };

  const handlePointerLeave = (): void => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative isolate h-full overflow-hidden bg-surface-raised"
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {/* The gradient mesh: three soft glows that drift slowly. */}
        <div className="absolute -top-1/4 -left-1/4 size-[70%] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]" />
        <div className="absolute top-1/3 -right-1/4 size-[75%] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-plum),transparent)] [animation-delay:-9s] [animation-direction:alternate-reverse]" />
        <div className="absolute -bottom-1/3 left-1/5 size-[65%] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-leaf),transparent)] [animation-delay:-15s]" />
        <div className="noise absolute inset-0" />
        {/* The glyph area. On wide screens it sits between the logo and the headline. On
            phones the scene is a short strip, and the area is its right-hand part. */}
        <div className="absolute inset-y-3 right-0 left-[52%] lg:inset-x-0 lg:top-[13%] lg:bottom-[38%]">
          {GLYPHS.map((glyph) => (
            <FloatingGlyph key={glyph.text} glyph={glyph} pointerX={pointerX} pointerY={pointerY} />
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
