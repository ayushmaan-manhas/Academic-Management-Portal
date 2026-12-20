import { ArrowRight, Clock, Crosshair, MapPin, Navigation, Phone } from 'lucide-react';
import type { PublicBranch } from '@study-shack/shared';
import { Badge, Button, ButtonLink, Card } from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';
import { formatDistance, formatPhone, telHref } from '../../lib/format.ts';
import { Tilt } from '../../motion/tilt.tsx';
import { branchTitleTransitionName } from './branch-links.ts';
import { addressLine } from './branch-queries.ts';

interface BranchCardProps {
  branch: PublicBranch;
  // True when this branch is the one highlighted on the map.
  selected?: boolean;
  // Shows the "Show on map" button. Leave out where there is no map beside the card.
  onShowOnMap?: () => void;
}

// One branch in a list: where it is, how far, how to call, and a way to its page.
export function BranchCard({ branch, selected = false, onShowOnMap }: BranchCardProps) {
  return (
    <Tilt max={4}>
      <Card
        id={`branch-${branch.id}`}
        spotlight
        interactive
        className={cn(
          'scroll-mt-32 rounded-card outline-2 outline-offset-2 transition-[outline-color] duration-200',
          selected ? 'outline-brand' : 'outline-transparent',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wider text-brand uppercase">
              {branch.address.city}
            </p>
            {/* An h2: on Find a center the cards come straight after the page's h1. */}
            <h2
              style={{ viewTransitionName: branchTitleTransitionName(branch.id) }}
              className="mt-1 w-fit font-display text-heading font-medium text-ink"
            >
              {branch.name}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected ? (
              <Badge tone="brand" icon={Crosshair}>
                On the map
              </Badge>
            ) : null}
            {branch.distanceKm !== undefined ? (
              <Badge tone="success" icon={Navigation}>
                {formatDistance(branch.distanceKm)}
              </Badge>
            ) : null}
          </div>
        </div>

        <dl className="mt-4 grid gap-2.5 text-sm text-ink-muted">
          <div className="flex gap-2.5">
            <dt>
              <MapPin aria-hidden="true" className="mt-0.5 size-4 text-brand" strokeWidth={1.5} />
              <span className="sr-only">Address</span>
            </dt>
            <dd className="leading-6">{addressLine(branch)}</dd>
          </div>
          {branch.timingsText ? (
            <div className="flex gap-2.5">
              <dt>
                <Clock aria-hidden="true" className="mt-0.5 size-4 text-brand" strokeWidth={1.5} />
                <span className="sr-only">Timings</span>
              </dt>
              <dd className="leading-6">{branch.timingsText}</dd>
            </div>
          ) : null}
          <div className="flex gap-2.5">
            <dt>
              <Phone aria-hidden="true" className="mt-0.5 size-4 text-brand" strokeWidth={1.5} />
              <span className="sr-only">Phone</span>
            </dt>
            <dd>
              <a
                href={telHref(branch.phone)}
                className="rounded-sm leading-6 font-medium text-ink underline-offset-4 hover:underline"
              >
                {formatPhone(branch.phone)}
              </a>
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <ButtonLink
            to={`/centers/${branch.slug}`}
            viewTransition
            size="sm"
            rightIcon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            View branch
            <span className="sr-only">: {branch.name}</span>
          </ButtonLink>
          {onShowOnMap ? (
            <Button
              variant="secondary"
              size="sm"
              aria-pressed={selected}
              onClick={onShowOnMap}
              leftIcon={<Crosshair aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Show on map
              <span className="sr-only">: {branch.name}</span>
            </Button>
          ) : null}
        </div>
      </Card>
    </Tilt>
  );
}
