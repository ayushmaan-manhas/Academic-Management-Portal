import { lazy, Suspense } from 'react';
import { Container } from '../../components/ui/index.ts';
import { BookFlowSkeleton } from './book/book-flow-skeleton.tsx';
import { PageIntro } from './shared/page-intro.tsx';

// The form is the heavy part of this page (the form library and the checking rules), so
// it loads on its own. This file is small and comes with the first download: someone
// who opens /book sees the heading at once, and the form fills in beneath it.
const BookFlow = lazy(async () => ({ default: (await import('./book/book-flow.tsx')).BookFlow }));

// Book a visit: choose a branch, a day and a free time, then say who is coming.
export function BookPage() {
  return (
    <Container className="pb-16">
      <PageIntro
        eyebrow="Book a visit"
        title="Meet the teacher."
        lead="See the classroom, ask about batches and fees, or talk through a student's progress. Pick a branch and a time that suits you."
      />

      <Suspense fallback={<BookFlowSkeleton label="Loading the booking form" />}>
        <BookFlow />
      </Suspense>
    </Container>
  );
}
