import { lazy, Suspense } from 'react';
import { Container, Skeleton, SkeletonGroup } from '../../components/ui/index.ts';
import { PageIntro } from './shared/page-intro.tsx';

// The form is the heavy part of this page (the form library and the checking rules), so
// it loads on its own, with the branches and their map. This file is small and comes
// with the first download: someone who opens /contact sees the heading at once.
const ContactBody = lazy(async () => ({
  default: (await import('./contact/contact-body.tsx')).ContactBody,
}));

// The outline of the form and the details beside it. It is as tall as they are, so the
// footer does not jump when they arrive.
function ContactSkeleton() {
  return (
    <SkeletonGroup
      label="Loading the contact form"
      className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start"
    >
      <Skeleton className="h-[46rem] rounded-card" />
      <div className="grid gap-6">
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-44 rounded-card" />
      </div>
    </SkeletonGroup>
  );
}

// Contact us: the message form, the academy's details, and every branch.
export function ContactPage() {
  return (
    <Container className="pb-10">
      <PageIntro
        eyebrow="Contact us"
        title="Ask us anything."
        lead="Batches, timings, fees, or a visit to a branch: write to us and the teacher will reply."
      />

      <Suspense fallback={<ContactSkeleton />}>
        <ContactBody />
      </Suspense>
    </Container>
  );
}
