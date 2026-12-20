import { Compass, Home } from 'lucide-react';
import { ButtonLink, Container } from '../components/ui/index.ts';
import { Reveal } from '../motion/reveal.tsx';

// The 404 page: shown for any address that has no page (yet).
export function NotFoundPage() {
  return (
    <Container className="flex flex-col items-center py-16 text-center sm:py-24">
      <Reveal>
        <div className="relative grid size-28 place-items-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-pulse-ring rounded-full border border-brand"
          />
          <span className="glass grid size-24 animate-float place-items-center rounded-full text-brand">
            <Compass aria-hidden="true" className="size-10" strokeWidth={1.25} />
          </span>
        </div>
      </Reveal>
      <Reveal delay={0.08}>
        <p className="text-aurora mt-8 font-display text-display font-semibold">404</p>
      </Reveal>
      <Reveal delay={0.16}>
        <h1 className="mt-2 font-display text-title font-medium text-ink">
          This page is off the map
        </h1>
        <p className="mx-auto mt-4 max-w-md leading-7 text-ink-muted">
          The address may be wrong, or the page isn't built yet. Head back home and try from there.
        </p>
      </Reveal>
      <Reveal delay={0.24} className="mt-8">
        <ButtonLink
          to="/"
          size="lg"
          magnetic
          leftIcon={<Home aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Back to home
        </ButtonLink>
      </Reveal>
    </Container>
  );
}
