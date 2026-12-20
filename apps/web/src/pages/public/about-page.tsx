import { lazy, Suspense } from 'react';
import { Container, Skeleton, SkeletonGroup } from '../../components/ui/index.ts';
import { aboutIntro } from '../../content/about-intro.ts';
import { PageIntro } from './shared/page-intro.tsx';

// The page is long (a scroll story, the teacher, results, a map of branches, photos), so
// all of that loads on its own. This file is small and comes with the first download:
// someone who opens /about sees the heading at once.
const AboutBody = lazy(async () => ({
  default: (await import('./about/about-body.tsx')).AboutBody,
}));

// The outline of the first section while the page's code is on its way. It is taller
// than a screen, so the footer stays out of view and does not jump.
function AboutSkeleton() {
  return (
    <Container className="mt-10 sm:mt-16">
      <SkeletonGroup label="Loading the rest of the page" className="grid gap-6">
        <Skeleton className="h-10 w-64 max-w-full" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-80 rounded-card max-lg:hidden" />
        </div>
        <Skeleton className="h-[28rem] rounded-card" />
      </SkeletonGroup>
    </Container>
  );
}

// About us: the story, the teacher, how classes are taught, results, branches, photos.
export function AboutPage() {
  return (
    <div className="pb-10">
      <Container>
        <PageIntro eyebrow="About us" title={aboutIntro.headline} lead={aboutIntro.lead} />
      </Container>

      <Suspense fallback={<AboutSkeleton />}>
        <AboutBody />
      </Suspense>
    </div>
  );
}
