import { lazy, Suspense } from 'react';
import { Container, Skeleton, SkeletonGroup } from '../../components/ui/index.ts';
import { PageIntro } from './shared/page-intro.tsx';

// The search, the map and the list load on their own, in the same download as the branch
// page's details. This file is small and comes with the first download: someone who
// opens /centers sees the heading at once.
const CentersBody = lazy(async () => ({
  default: (await import('./centers.ts')).CentersBody,
}));

// The outline of the search panel, the map and the list, laid out as they will be.
function CentersSkeleton() {
  return (
    <SkeletonGroup label="Loading the branch finder" className="grid gap-8">
      <Skeleton className="h-60 rounded-card lg:h-28" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        <Skeleton className="h-80 rounded-card sm:h-96 lg:order-2 lg:h-[calc(100dvh-9rem)] lg:min-h-112" />
        <div className="grid gap-4 lg:order-1">
          <Skeleton className="h-52 rounded-card" />
          <Skeleton className="h-52 rounded-card" />
          <Skeleton className="h-52 rounded-card" />
        </div>
      </div>
    </SkeletonGroup>
  );
}

// Find a center: search around you, by area or by city, on a map and in a list.
export function CentersPage() {
  return (
    <Container className="pb-10">
      <PageIntro
        size="title"
        eyebrow="Find a center"
        title="A branch close to home."
        lead="Search around you, by area or PIN code, or pick your city. We look up to 30 km away."
      />

      <Suspense fallback={<CentersSkeleton />}>
        <CentersBody />
      </Suspense>
    </Container>
  );
}
