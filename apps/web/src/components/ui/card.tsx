import { useRef, type HTMLAttributes, type PointerEvent } from 'react';
import { cn } from '../../lib/cn.ts';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  // A radial glow that follows the pointer across the card (mouse and trackpad only).
  spotlight?: boolean;
  // Lifts and glows on hover. For cards that are links or can be clicked.
  interactive?: boolean;
  // Set false to control the padding yourself, e.g. for a card with an image at the top.
  padded?: boolean;
}

const SPOTLIGHT_SIZE = 448;

// The glass panel that most content sits on.
export function Card({
  spotlight = false,
  interactive = false,
  padded = true,
  className,
  children,
  ...rest
}: CardProps) {
  const spotRef = useRef<HTMLSpanElement>(null);

  // Move the glow with a transform written straight to the element, so the card
  // doesn't re-render on every pointer move.
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const spot = spotRef.current;
    if (!spot) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - SPOTLIGHT_SIZE / 2;
    const y = event.clientY - rect.top - SPOTLIGHT_SIZE / 2;
    spot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  return (
    <div
      className={cn(
        'group/card relative rounded-card',
        interactive &&
          'transition-[translate] duration-200 ease-out-expo hover:-translate-y-1 focus-within:-translate-y-1',
        className,
      )}
      onPointerMove={spotlight ? handlePointerMove : undefined}
      {...rest}
    >
      {interactive ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-card opacity-0 shadow-glow transition-opacity duration-300 group-focus-within/card:opacity-100 group-hover/card:opacity-100"
        />
      ) : null}
      <div className="glass relative h-full overflow-hidden rounded-card shadow-soft">
        {spotlight ? (
          <span
            ref={spotRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 size-[28rem] rounded-full bg-[radial-gradient(closest-side,var(--color-brand),transparent)] opacity-0 transition-opacity duration-300 will-change-transform [@media(hover:hover)]:group-hover/card:opacity-25"
          />
        ) : null}
        <div className={cn('relative h-full', padded && 'p-6')}>{children}</div>
      </div>
    </div>
  );
}
