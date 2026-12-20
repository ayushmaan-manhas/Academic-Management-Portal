import { lazy, Suspense, type ReactNode } from 'react';
import { Card, Container } from '../../../components/ui/index.ts';
import { story, type StoryMoment } from '../../../content/about.ts';
import { cn } from '../../../lib/cn.ts';
import { useMediaQuery } from '../../../lib/use-media-query.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';

// The version driven by the page scroll needs GSAP, so it loads only where it is used.
const StoryTimelineScroll = lazy(() => import('./story-timeline-scroll.tsx'));

export function MomentCard({ moment, className }: { moment: StoryMoment; className?: string }) {
  return (
    <Card className={cn('h-full', className)}>
      <p className="font-display text-sm font-medium tracking-wider text-brand uppercase">
        {moment.year}
      </p>
      <h3 className="mt-3 font-display text-heading font-medium text-ink">{moment.title}</h3>
      <p className="mt-2 leading-7 text-ink-muted">{moment.text}</p>
    </Card>
  );
}

// The plain timeline: a row of cards that scrolls sideways under the finger (or with
// the keyboard, since the row can be focused). Each card snaps into place.
function StoryRow({ heading }: { heading: ReactNode }) {
  return (
    <Container>
      {heading}
      <ol
        tabIndex={0}
        aria-label="The academy's story, in order"
        className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6"
      >
        {story.map((moment) => (
          <li key={moment.id} className="w-[78%] shrink-0 snap-start sm:w-80">
            <MomentCard moment={moment} />
          </li>
        ))}
      </ol>
    </Container>
  );
}

// The academy's story as a horizontal timeline.
//
// On a wide screen the page's own scrolling moves the timeline sideways while the
// section stays pinned. That borrows the scroll wheel for a while, so it is only for
// wide screens with motion allowed. Everyone else gets a row they scroll sideways
// themselves, which works by touch, by mouse and by keyboard.
//
// The section's heading is passed in, because on a wide screen it is pinned together
// with the cards.
export function StoryTimeline({ heading }: { heading: ReactNode }) {
  const reduced = useReducedMotion();
  const wide = useMediaQuery('(min-width: 1024px) and (min-height: 600px)');

  if (wide && !reduced) {
    return (
      <Suspense fallback={<StoryRow heading={heading} />}>
        <StoryTimelineScroll heading={heading} />
      </Suspense>
    );
  }
  return <StoryRow heading={heading} />;
}
