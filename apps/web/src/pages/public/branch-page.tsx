import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarPlus,
  MapPin,
  MapPinOff,
  MessageCircle,
  Navigation,
  Phone,
  Send,
  UserRoundPlus,
  WifiOff,
} from 'lucide-react';
import { lazy, Suspense, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import type { BranchDetail, PublicBranch } from '@study-shack/shared';
import {
  Badge,
  Button,
  buttonClasses,
  ButtonLink,
  Container,
  EmptyState,
  Skeleton,
  SkeletonGroup,
} from '../../components/ui/index.ts';
import { branchTitleTransitionName, directionsHref } from '../../features/branches/branch-links.ts';
import { addressLine, useBranch } from '../../features/branches/branch-queries.ts';
import { ApiError } from '../../lib/api-client.ts';
import { formatPhone, telHref, whatsappHref } from '../../lib/format.ts';

// The header of this page comes with the first download, so the branch is asked for
// at once and its name shows as soon as the answer arrives. Everything below the header
// (the cards, the photos and the map) is in the same download as Find a center.
const BranchDetails = lazy(async () => ({
  default: (await import('./centers.ts')).BranchDetails,
}));

// The outline of the details while their code is on its way.
function BranchDetailsSkeleton() {
  return (
    <SkeletonGroup
      label="Loading the details of this branch"
      className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start"
    >
      <div className="grid gap-6">
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
      </div>
      <Skeleton className="h-80 rounded-card sm:h-[28rem]" />
    </SkeletonGroup>
  );
}

const backLinkClasses =
  'inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink';

// One branch: where it is, when it is open, how to reach it, and what it teaches.
export function BranchPage() {
  const { slug } = useParams();
  const queryClient = useQueryClient();

  // Arriving from the list, the branch is already in memory. Showing it at once (while
  // the full page loads behind) is what lets its name travel from the card to this header:
  // the header has to be on screen in the very first frame of the new page.
  const fromList = useMemo((): BranchDetail | undefined => {
    const lists = queryClient.getQueriesData<PublicBranch[]>({ queryKey: ['branches'] });
    for (const [, list] of lists) {
      const found = Array.isArray(list) ? list.find((item) => item.slug === slug) : undefined;
      if (found) return { ...found, courses: [] };
    }
    return undefined;
  }, [queryClient, slug]);

  const query = useBranch(slug);
  const branch = query.data ?? fromList;

  if (!branch) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Container className="pb-10">
        <Link to="/centers" viewTransition className={backLinkClasses}>
          <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
          All centers
        </Link>
        {query.isError ? (
          <div className="glass mt-6 rounded-card">
            <EmptyState
              headingLevel={1}
              tone={missing ? 'neutral' : 'danger'}
              icon={missing ? MapPinOff : WifiOff}
              title={missing ? 'This branch was not found' : 'This branch could not load'}
              description={
                missing
                  ? 'It may have moved or closed. Every open branch is on the map.'
                  : 'Check your connection and try again.'
              }
              action={
                missing ? (
                  <ButtonLink to="/centers">Find a center</ButtonLink>
                ) : (
                  <Button variant="secondary" onClick={() => void query.refetch()}>
                    Try again
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <SkeletonGroup label="Loading the branch" className="mt-6 grid gap-5">
            <Skeleton className="h-56 rounded-card" />
            <div className="grid gap-5 lg:grid-cols-2">
              <Skeleton className="h-80 rounded-card" />
              <Skeleton className="h-80 rounded-card" />
            </div>
          </SkeletonGroup>
        )}
      </Container>
    );
  }

  return (
    <Container className="pb-10">
      <Link to="/centers" viewTransition className={backLinkClasses}>
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
        All centers
      </Link>

      <header className="glass-strong relative mt-5 overflow-hidden rounded-card p-6 shadow-lift sm:p-10">
        <span
          aria-hidden="true"
          className="absolute -top-1/2 -right-1/4 size-[32rem] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]"
        />
        <div className="relative">
          <Badge tone="brand" icon={MapPin}>
            {branch.address.area}, {branch.address.city}
          </Badge>
          <h1
            style={{ viewTransitionName: branchTitleTransitionName(branch.id) }}
            className="mt-4 w-fit font-display text-title font-semibold text-ink"
          >
            {branch.name}
          </h1>
          <p className="mt-3 max-w-2xl text-lg leading-8 text-ink-muted">{addressLine(branch)}</p>

          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink
              to={`/book?branch=${branch.id}`}
              size="lg"
              leftIcon={<CalendarPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Book a visit
            </ButtonLink>
            <ButtonLink
              to={`/register?branch=${branch.id}`}
              variant="secondary"
              size="lg"
              leftIcon={<UserRoundPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Register here
            </ButtonLink>
            <a
              href={telHref(branch.phone)}
              className={buttonClasses({ variant: 'secondary', size: 'lg' })}
            >
              <Phone aria-hidden="true" className="size-5" strokeWidth={1.5} />
              Call {formatPhone(branch.phone)}
            </a>
            {branch.whatsapp ? (
              <a
                href={whatsappHref(branch.whatsapp)}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses({ variant: 'secondary', size: 'lg' })}
              >
                <MessageCircle aria-hidden="true" className="size-5" strokeWidth={1.5} />
                WhatsApp
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
            <a
              href={directionsHref(branch)}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses({ variant: 'secondary', size: 'lg' })}
            >
              <Navigation aria-hidden="true" className="size-5" strokeWidth={1.5} />
              Directions
              <span className="sr-only">(opens a maps app or a new tab)</span>
            </a>
            <ButtonLink
              to={`/contact?branch=${branch.id}`}
              variant="ghost"
              size="lg"
              leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Send a message
            </ButtonLink>
          </div>
        </div>
      </header>

      <Suspense fallback={<BranchDetailsSkeleton />}>
        <BranchDetails branch={branch} />
      </Suspense>
    </Container>
  );
}
