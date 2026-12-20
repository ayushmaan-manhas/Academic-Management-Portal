import { useEffect, useRef } from 'react';
import { Container } from '../../../components/ui/index.ts';
import { howItWorks } from '../../../content/home.ts';
import { gsap, ScrollTrigger, useGSAP } from '../../../motion/gsap/register.ts';
import { SectionHeading } from '../shared/section-heading.tsx';
import { stepIcons, StepPreview } from './step-previews.tsx';

interface StoryProps {
  heading: { eyebrow: string; title: string; lead: string };
}

// "How it works" as a pinned scroll story.
//
// ScrollTrigger is GSAP's tool for tying an animation to the scroll position. Here it
// does two things:
// - "pin": while this section is at the top of the screen it stays put, and scrolling
//   moves the story forward instead of the page;
// - "scrub": the animation's playhead follows the scrollbar, forwards and backwards.
//
// The story is one timeline. A glowing line grows down the list of steps, and as it
// reaches each step that step's dot lights up and its picture replaces the last one.
// All four steps stay readable the whole time: only the line, dots and pictures move.
export default function HowItWorksStory({ heading }: StoryProps) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const dots = gsap.utils.toArray<HTMLElement>('[data-dot]');
      const panels = gsap.utils.toArray<HTMLElement>('[data-panel]');
      const last = dots.length - 1;

      gsap.set(dots.slice(1), { scale: 0.4, opacity: 0.35 });
      // autoAlpha is opacity plus `visibility: hidden` at zero.
      gsap.set(panels.slice(1), { autoAlpha: 0, y: 36 });

      const timeline = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: root.current,
          // Just under the floating header.
          start: 'top top+=96',
          // The story lasts about two screens of scrolling.
          end: () => `+=${window.innerHeight * 1.9}`,
          pin: true,
          scrub: 0.5,
          invalidateOnRefresh: true,
        },
      });

      // One unit of time per step.
      timeline.fromTo('[data-line]', { scaleY: 0 }, { scaleY: 1, duration: last }, 0);
      for (let index = 1; index <= last; index += 1) {
        timeline
          .to(dots[index] as HTMLElement, { scale: 1, opacity: 1, duration: 0.25 }, index - 0.25)
          .to(
            panels[index - 1] as HTMLElement,
            { autoAlpha: 0, y: -36, duration: 0.3 },
            index - 0.4,
          )
          .to(panels[index] as HTMLElement, { autoAlpha: 1, y: 0, duration: 0.3 }, index - 0.25);
      }
      // A short hold on the last step before the page moves on.
      timeline.to({}, { duration: 0.35 });
    },
    { scope: root },
  );

  // ScrollTrigger measures the page once. Sections above this one load late (stats,
  // lists), which moves it, so measure again whenever the page's height changes.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastHeight = document.body.offsetHeight;
    const observer = new ResizeObserver(() => {
      const height = document.body.offsetHeight;
      // The pin itself changes the height by a fixed amount once; ignore tiny changes.
      if (Math.abs(height - lastHeight) < 4) return;
      lastHeight = height;
      clearTimeout(timer);
      timer = setTimeout(() => ScrollTrigger.refresh(), 200);
    });
    observer.observe(document.body);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={root}>
      <Container className="grid min-h-[calc(100svh-7.5rem)] grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-center gap-14 py-6">
        <div>
          <SectionHeading id="how-title" {...heading} />
          <ol className="relative mt-9 grid gap-6 pl-12">
            {/* The track, and the glowing line that grows along it. */}
            <span
              aria-hidden="true"
              className="absolute top-3 bottom-3 left-[0.9rem] w-0.5 bg-line"
            />
            <span
              aria-hidden="true"
              data-line
              className="absolute top-3 bottom-3 left-[0.9rem] w-0.5 origin-top bg-leaf shadow-glow"
            />
            {howItWorks.map((step, index) => {
              const Icon = stepIcons[step.id];
              return (
                <li key={step.id} className="relative">
                  <span
                    aria-hidden="true"
                    data-dot
                    className="absolute top-0 -left-12 grid size-8 place-items-center rounded-full bg-leaf text-on-leaf shadow-glow"
                  >
                    <Icon className="size-4" strokeWidth={1.5} />
                  </span>
                  <h3 className="font-display text-heading font-medium text-ink">
                    <span className="sr-only">Step {index + 1}: </span>
                    {step.title}
                  </h3>
                  <p className="mt-1.5 max-w-md leading-7 text-ink-muted">{step.text}</p>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="relative aspect-8/5">
          {howItWorks.map((step) => (
            <div key={step.id} data-panel className="absolute inset-0">
              <StepPreview step={step.id} className="size-full p-8 shadow-lift xl:p-12" />
            </div>
          ))}
        </div>
      </Container>
    </div>
  );
}
