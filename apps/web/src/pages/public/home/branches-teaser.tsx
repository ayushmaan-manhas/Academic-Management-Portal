import { ArrowRight } from 'lucide-react';
import { ButtonLink, Container } from '../../../components/ui/index.ts';
import { BranchesOverview } from '../../../features/branches/branches-overview.tsx';
import { Reveal } from '../../../motion/reveal.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';

// A taste of the branch map. The full, interactive map is one tap away.
export function BranchesTeaser({ className }: { className?: string }) {
  return (
    <section aria-labelledby="branches-title" className={className}>
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading
            id="branches-title"
            eyebrow="Our branches"
            title="Close to where you live."
            lead="Pick your city, or open the map to search around you."
          />
          <Reveal delay={0.1}>
            <ButtonLink
              to="/centers"
              variant="secondary"
              rightIcon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Open the map
            </ButtonLink>
          </Reveal>
        </div>
        <Reveal className="mt-10">
          <BranchesOverview />
        </Reveal>
      </Container>
    </section>
  );
}
