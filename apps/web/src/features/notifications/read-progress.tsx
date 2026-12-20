import { cn } from '../../lib/cn.ts';

interface ReadProgressProps {
  read: number;
  total: number;
  className?: string;
}

// How far a sent message has been read: the words "7 of 12 have read it" and a bar.
// The words carry the meaning; the bar only repeats it.
export function ReadProgress({ read, total, className }: ReadProgressProps) {
  const share = total === 0 ? 0 : Math.min(1, read / total);
  return (
    <div className={cn('grid gap-1.5', className)}>
      <p className="text-sm text-ink">
        <span className="font-medium tabular-nums">
          {read} of {total}
        </span>{' '}
        {read === 1 ? 'has' : 'have'} read it
      </p>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
        {/* The bar is full width and scaled, so only transform changes as people read. */}
        <div
          className="h-full origin-left rounded-full bg-brand transition-transform duration-300 ease-out-expo"
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
    </div>
  );
}
