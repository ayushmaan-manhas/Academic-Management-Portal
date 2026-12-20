import { CalendarPlus, UserRoundPlus } from 'lucide-react';
import { ButtonLink, Container } from '../../../components/ui/index.ts';
import { Reveal } from '../../../motion/reveal.tsx';
import { SplitHeadline } from '../../../motion/split-headline.tsx';

// The last word on the Home page: book a visit, or register.
export function FinalCta({ className }: { className?: string }) {
  return (
    <section aria-labelledby="cta-title" className={className}>
      <Container>
        <div className="glass-strong relative overflow-hidden rounded-card px-6 py-14 text-center shadow-lift sm:px-10 sm:py-20">
          {/* Two soft glows behind the words. */}
          <span
            aria-hidden="true"
            className="absolute -top-1/2 -left-1/4 size-[34rem] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]"
          />
          <span
            aria-hidden="true"
            className="absolute -right-1/4 -bottom-2/3 size-[34rem] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-leaf),transparent)]"
          />
          <div id="cta-title" className="relative mx-auto max-w-3xl">
            <SplitHeadline
              as="h2"
              text="Come and see a class for yourself."
              className="font-display text-title font-semibold text-ink"
            />
          </div>
          <Reveal delay={0.1} className="relative">
            <p className="mx-auto mt-4 max-w-xl text-lg leading-8 text-ink-muted">
              Choose a time to meet the teacher, or register online and start with us.
            </p>
          </Reveal>
          <Reveal delay={0.2} className="relative mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink
              to="/book"
              size="lg"
              magnetic
              leftIcon={<CalendarPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Book a visit
            </ButtonLink>
            <ButtonLink
              to="/register"
              size="lg"
              variant="secondary"
              leftIcon={<UserRoundPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Register
            </ButtonLink>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
