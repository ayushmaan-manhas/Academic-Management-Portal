import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeft, ChevronRight, FlaskConical, Quote } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Avatar, Badge, Button, Card, Container } from '../../../components/ui/index.ts';
import { testimonials } from '../../../content/home.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';

// What parents and students say, as a carousel that can be dragged, swiped, or moved
// with the two buttons. Embla does the dragging: it moves the row with `transform` and
// snaps to the nearest card.
//
// A made-up example carries a visible "Sample" badge, so nobody mistakes it for a real
// review (see `sample` in content/home.ts).
export function Testimonials({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const [viewport, embla] = useEmblaCarousel({
    align: 'start',
    containScroll: 'trimSnaps',
    // Under reduced motion the row jumps to the next card instead of gliding.
    duration: reduced ? 0 : 28,
  });
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoOn, setCanGoOn] = useState(true);

  const sync = useCallback((): void => {
    if (!embla) return;
    setCanGoBack(embla.canScrollPrev());
    setCanGoOn(embla.canScrollNext());
  }, [embla]);

  useEffect(() => {
    if (!embla) return;
    sync();
    embla.on('select', sync).on('reInit', sync);
    return () => {
      embla.off('select', sync).off('reInit', sync);
    };
  }, [embla, sync]);

  return (
    <section aria-labelledby="testimonials-title" className={className}>
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading
            id="testimonials-title"
            eyebrow="In their words"
            title="Parents and students on The Study Shack."
          />
          <div className="flex gap-2">
            <Button
              variant="secondary"
              aria-label="Previous testimonials"
              disabled={!canGoBack}
              onClick={() => embla?.scrollPrev()}
              className="size-12 px-0"
            >
              <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </Button>
            <Button
              variant="secondary"
              aria-label="More testimonials"
              disabled={!canGoOn}
              onClick={() => embla?.scrollNext()}
              className="size-12 px-0"
            >
              <ChevronRight aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </Button>
          </div>
        </div>

        {/* Embla's "viewport" clips the row; the row inside it is what moves. */}
        <div
          ref={viewport}
          className="-mx-4 mt-10 cursor-grab overflow-hidden px-4 active:cursor-grabbing"
        >
          <ul className="flex touch-pan-y gap-5">
            {testimonials.map((item) => (
              <li
                key={item.id}
                className="min-w-0 shrink-0 grow-0 basis-[86%] sm:basis-[calc(50%-0.625rem)] lg:basis-[calc(33.333%-0.84rem)]"
              >
                <Card className="h-full select-none">
                  <div className="flex h-full flex-col gap-5">
                    <div className="flex items-center justify-between gap-3">
                      <Quote aria-hidden="true" className="size-7 text-brand" strokeWidth={1.5} />
                      {item.sample ? (
                        <Badge tone="warning" icon={FlaskConical}>
                          Sample
                        </Badge>
                      ) : null}
                    </div>
                    <blockquote className="text-lg leading-8 text-ink">{item.quote}</blockquote>
                    <footer className="mt-auto flex items-center gap-3">
                      <Avatar name={item.name} size="sm" />
                      <span>
                        <span className="block text-sm font-medium text-ink">{item.name}</span>
                        <span className="block text-sm text-ink-muted">{item.role}</span>
                      </span>
                    </footer>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
