import { ArrowRight, WifiOff, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Card, EmptyState, Skeleton, SkeletonGroup } from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';

interface DashboardPanelProps {
  icon: LucideIcon;
  title: string;
  // A line under the title: what the panel covers.
  note?: ReactNode;
  // Where the full list behind the panel is.
  more?: { label: string; to: string };
  className?: string;
  children: ReactNode;
}

// One panel of a dashboard: a glass card with an icon, a title, a link to the screen
// behind it, and the content.
export function DashboardPanel({
  icon: Icon,
  title,
  note,
  more,
  className,
  children,
}: DashboardPanelProps) {
  return (
    <Card className={cn('min-w-0', className)}>
      {/* One column that may shrink: without it, a long amount makes the column wider than
          the card and the end of the content is cut off. */}
      <section className="grid grid-cols-1 gap-5">
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="glass grid size-10 shrink-0 place-items-center rounded-full text-brand">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-heading font-medium text-ink">{title}</h3>
              {note ? <p className="text-sm text-ink-muted">{note}</p> : null}
            </div>
          </div>
          {more ? (
            <Link
              to={more.to}
              className="group/more inline-flex min-h-10 items-center gap-1.5 rounded-sm text-sm font-medium text-brand underline-offset-4 hover:underline"
            >
              {more.label}
              <ArrowRight
                aria-hidden="true"
                className="size-4 transition-transform duration-150 group-hover/more:translate-x-0.5"
                strokeWidth={1.5}
              />
            </Link>
          ) : null}
        </header>
        {children}
      </section>
    </Card>
  );
}

// A dashboard that could not load at all.
export function DashboardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card padded={false}>
      <EmptyState
        tone="danger"
        icon={WifiOff}
        title="Couldn't load your dashboard"
        description={message}
        action={
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    </Card>
  );
}

// The shape of a panel while the dashboard loads: a title and a few lines.
export function PanelSkeleton({ lines = 4, className }: { lines?: number; className?: string }) {
  return (
    <Card className={cn('min-w-0', className)}>
      <SkeletonGroup label="Loading" className="grid gap-5">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-6 w-2/5" />
        </div>
        <div className="grid gap-3">
          {Array.from({ length: lines }, (_, line) => (
            <Skeleton key={line} className={cn('h-4', line % 2 === 0 ? 'w-full' : 'w-3/4')} />
          ))}
        </div>
      </SkeletonGroup>
    </Card>
  );
}
