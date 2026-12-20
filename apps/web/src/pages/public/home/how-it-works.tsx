import { lazy, Suspense } from 'react';
import { Card, Container } from '../../../components/ui/index.ts';
import { howItWorks } from '../../../content/home.ts';
import { useMediaQuery } from '../../../lib/use-media-query.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { Reveal } from '../../../motion/reveal.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';
import { stepIcons, StepPreview } from './step-previews.tsx';

// The pinned version needs GSAP, so it is a separate download for the screens that use it.
const HowItWorksStory = lazy(() => import('./how-it-works-story.tsx'));

const heading = {
  eyebrow: 'How it works',
  title: 'From first search to first class.',
  lead: 'Four steps, and the teacher is with you at each one.',
} as const;

// The plain version: four cards in a row (or a column on a phone). Phones and
// reduced-motion visitors get this, and so does everyone while the pinned version loads.
function HowItWorksList() {
  return (
    <Container>
      <SectionHeading id="how-title" {...heading} />
      <ol className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {howItWorks.map((step, index) => {
          const Icon = stepIcons[step.id];
          return (
            <li key={step.id}>
              <Reveal delay={index * 0.08} className="h-full">
                <Card className="h-full">
                  <StepPreview step={step.id} className="mb-5" />
                  <div>
                    <p className="flex items-center gap-2 text-sm font-medium text-brand">
                      <Icon aria-hidden="true" className="size-4" strokeWidth={1.5} />
                      Step {index + 1}
                    </p>
                    <h3 className="mt-2 font-display text-heading font-medium text-ink">
                      {step.title}
                    </h3>
                    <p className="mt-2 leading-7 text-ink-muted">{step.text}</p>
                  </div>
                </Card>
              </Reveal>
            </li>
          );
        })}
      </ol>
    </Container>
  );
}

// "How it works": Find, Book a visit, Enrol, Learn.
//
// On a wide screen it is a pinned scroll story: the section holds still while a glowing
// line draws from step to step. That takes over a stretch of scrolling, so it is only
// for wide screens with motion allowed. Everyone else reads the same four steps as cards.
export function HowItWorks({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const wide = useMediaQuery('(min-width: 1024px) and (min-height: 640px)');

  return (
    <section aria-labelledby="how-title" className={className}>
      {wide && !reduced ? (
        <Suspense fallback={<HowItWorksList />}>
          <HowItWorksStory heading={heading} />
        </Suspense>
      ) : (
        <HowItWorksList />
      )}
    </section>
  );
}
