import { useRef, type ReactNode } from 'react';
import { Container } from '../../../components/ui/index.ts';
import { story } from '../../../content/about.ts';
import { gsap, useGSAP } from '../../../motion/gsap/register.ts';
import { MomentCard } from './story-timeline.tsx';

// The timeline, moved sideways by the page's own scrolling.
//
// The section is pinned (it holds still on screen) while ScrollTrigger slides the row of
// cards to the left by exactly the part of the row that does not fit. The further the
// row sticks out, the longer the pin lasts, so the speed always feels the same. A line
// under the cards fills in to show how far along the story is.
export default function StoryTimelineScroll({ heading }: { heading: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);

  useGSAP(
    () => {
      const row = track.current;
      if (!row) return;
      // How far the row sticks out past the right edge of the screen.
      const overhang = (): number => Math.max(0, row.scrollWidth - window.innerWidth);

      const timeline = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: root.current,
          // Just under the floating header.
          start: 'top top+=104',
          end: () => `+=${overhang()}`,
          pin: true,
          scrub: 0.5,
          invalidateOnRefresh: true,
        },
      });
      timeline
        .to(row, { x: () => -overhang() }, 0)
        .fromTo('[data-progress]', { scaleX: 0 }, { scaleX: 1 }, 0);
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      className="flex min-h-[calc(100svh-7.5rem)] flex-col justify-center overflow-hidden"
    >
      <Container>{heading}</Container>
      <ol
        ref={track}
        aria-label="The academy's story, in order"
        className="flex w-max gap-6 px-[max(1rem,calc((100vw-80rem)/2+2rem))] will-change-transform"
      >
        {story.map((moment) => (
          <li key={moment.id} className="w-88">
            <MomentCard moment={moment} />
          </li>
        ))}
      </ol>
      <div
        aria-hidden="true"
        className="mx-auto mt-8 h-0.5 w-[min(80rem,100vw)] max-w-[calc(100vw-4rem)] overflow-hidden rounded-full bg-line"
      >
        <span data-progress className="block h-full origin-left bg-leaf" />
      </div>
    </div>
  );
}
