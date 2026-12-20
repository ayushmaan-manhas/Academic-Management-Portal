import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../../lib/cn.ts';
import { Skeleton } from './skeleton.tsx';

interface StatTileProps {
  // What the figure counts: "To pay".
  label: string;
  // The figure, already formatted: "₹12,500". Undefined while it loads.
  value: string | undefined;
  // A line under the figure: "8 fees".
  detail?: ReactNode;
  icon: LucideIcon;
  // Makes the whole tile a button, e.g. to filter the list below by this figure.
  onClick?: () => void;
  // Marks the tile as the filter in force.
  pressed?: boolean;
  // Makes the whole tile a link to the list behind the figure: "/admin/registrations".
  to?: string;
  className?: string;
}

// One headline figure with its label: the number is the loudest thing, the label
// and the detail stay quiet. Used in rows of three or four above a list, and on the
// dashboards, where each tile is a link to the list it counts.
export function StatTile({
  label,
  value,
  detail,
  icon: Icon,
  onClick,
  pressed = false,
  to,
  className,
}: StatTileProps) {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm text-ink-muted">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-brand" strokeWidth={1.5} />
        <span className="min-w-0 flex-1">{label}</span>
        {to ? (
          <ArrowUpRight
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform duration-150 group-hover/tile:translate-x-0.5 group-hover/tile:-translate-y-0.5"
            strokeWidth={1.5}
          />
        ) : null}
      </span>
      {value === undefined ? (
        <Skeleton className="mt-3 h-8 w-28" />
      ) : (
        <span className="mt-2 block font-display text-heading font-semibold break-words text-ink tabular-nums">
          {value}
        </span>
      )}
      {detail ? <span className="mt-1 block text-sm text-ink-muted">{detail}</span> : null}
    </>
  );

  const box = cn('glass block min-w-0 rounded-card p-4 text-left sm:p-5', className);
  if (to) {
    return (
      <Link
        to={to}
        className={cn(box, 'group/tile transition-colors duration-150 hover:border-brand/60')}
      >
        {body}
      </Link>
    );
  }
  if (!onClick) return <div className={box}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={cn(
        box,
        'transition-colors duration-150 hover:border-brand/60',
        pressed && 'border-brand bg-brand/12',
      )}
    >
      {body}
    </button>
  );
}
