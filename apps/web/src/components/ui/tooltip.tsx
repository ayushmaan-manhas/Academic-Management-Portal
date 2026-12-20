import { cloneElement, useId, useState, type ReactElement } from 'react';
import { cn } from '../../lib/cn.ts';

interface TooltipProps {
  label: string;
  // The one element the tooltip describes, usually a button.
  children: ReactElement<{ 'aria-describedby'?: string }>;
  side?: 'top' | 'bottom' | 'right';
  // Which edge of the trigger the tooltip lines up with. Use "end" near the right edge of the screen.
  // It has no effect when side is "right".
  align?: 'center' | 'start' | 'end';
  // Classes for the wrapper around the trigger, e.g. "flex w-full" for a full-width link.
  className?: string;
}

const sides = {
  top: 'bottom-full mb-2 origin-bottom',
  bottom: 'top-full mt-2 origin-top',
  right: 'left-full ml-3 top-1/2 -translate-y-1/2 origin-left',
};

const aligns = {
  center: 'left-1/2 -translate-x-1/2',
  start: 'left-0',
  end: 'right-0',
};

// A small label that appears on hover and on keyboard focus, and closes on Escape.
// A tooltip adds a hint; the control must still make sense without it.
export function Tooltip({
  label,
  children,
  side = 'top',
  align = 'center',
  className,
}: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <span
      className={cn('relative', className ?? 'inline-flex')}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        role="tooltip"
        id={id}
        className={cn(
          'pointer-events-none absolute z-50 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-surface-base shadow-soft transition-[opacity,scale] duration-150',
          sides[side],
          side === 'right' ? undefined : aligns[align],
          open ? 'scale-100 opacity-100' : 'scale-95 opacity-0',
        )}
      >
        {label}
      </span>
    </span>
  );
}
