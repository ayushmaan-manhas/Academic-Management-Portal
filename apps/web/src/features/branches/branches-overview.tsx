import { ArrowRight, MapPinOff, WifiOff } from 'lucide-react';
import { Link } from 'react-router';
import {
  Button,
  ButtonLink,
  EmptyState,
  Skeleton,
  SkeletonGroup,
} from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';
import { Parallax } from '../../motion/parallax.tsx';
import { useBranchCities, useBranches } from './branch-queries.ts';
import { DotMap } from './dot-map.tsx';

// Where the branches are, at a glance: a dot map and the list of cities. Each city
// links to "Find a center" with that city chosen. Used on Home and on About us.
export function BranchesOverview({ className }: { className?: string }) {
  const branches = useBranches();
  const cities = useBranchCities();

  if (branches.isPending || cities.isPending) {
    return (
      <SkeletonGroup
        label="Loading the branches"
        className={cn('grid gap-5 lg:grid-cols-[1.4fr_1fr]', className)}
      >
        <Skeleton className="aspect-20/13 rounded-card" />
        <div className="grid content-start gap-3">
          <Skeleton className="h-16 rounded-control" />
          <Skeleton className="h-16 rounded-control" />
          <Skeleton className="h-16 rounded-control" />
        </div>
      </SkeletonGroup>
    );
  }

  if (branches.isError || cities.isError) {
    return (
      <div className={cn('glass rounded-card', className)}>
        <EmptyState
          tone="danger"
          icon={WifiOff}
          title="The branches could not load"
          description="Check your connection and try again."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void branches.refetch();
                void cities.refetch();
              }}
            >
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  if (branches.data.length === 0) {
    return (
      <div className={cn('glass rounded-card', className)}>
        <EmptyState
          icon={MapPinOff}
          title="Branches will appear here soon"
          description="We are getting our branch list ready. Send us a message and we will tell you the nearest one."
          action={<ButtonLink to="/contact">Contact us</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div className={cn('grid items-center gap-5 lg:grid-cols-[1.4fr_1fr]', className)}>
      <div className="glass overflow-hidden rounded-card shadow-soft">
        <Parallax distance={14}>
          <DotMap branches={branches.data} />
        </Parallax>
      </div>

      <ul className="grid content-start gap-3">
        {cities.data.map((city) => (
          <li key={city.city}>
            <Link
              to={`/centers?city=${encodeURIComponent(city.city)}`}
              className="glass group flex items-center justify-between gap-4 rounded-control px-5 py-4 transition-colors duration-150 hover:border-brand"
            >
              <span>
                <span className="block font-display text-heading font-medium text-ink">
                  {city.city}
                </span>
                <span className="block text-sm text-ink-muted">
                  {city.count} {city.count === 1 ? 'branch' : 'branches'}
                </span>
              </span>
              <ArrowRight
                aria-hidden="true"
                className="size-5 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-1 group-hover:text-ink"
                strokeWidth={1.5}
              />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
