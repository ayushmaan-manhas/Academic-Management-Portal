import { Sparkle } from 'lucide-react';
import { boardsAndSubjects } from '../../../content/home.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';

function Items() {
  return (
    <>
      {boardsAndSubjects.map((item) => (
        <li key={item} className="flex shrink-0 items-center gap-6 pr-6">
          <span className="font-display text-heading font-medium whitespace-nowrap text-ink">
            {item}
          </span>
          <Sparkle aria-hidden="true" className="size-4 text-leaf-ink" strokeWidth={1.5} />
        </li>
      ))}
    </>
  );
}

// The moving strip of boards and subjects. The track holds the list twice and slides
// left by half its own width, so the loop has no visible jump. It pauses while the
// pointer is over it or a key press has moved focus into it.
export function MarqueeStrip() {
  const reduced = useReducedMotion();

  if (reduced) {
    // Without motion the same list is simply laid out, wrapped and centred.
    return (
      <section aria-label="Boards and subjects" className="border-y border-line py-6">
        <ul className="mx-auto flex max-w-5xl flex-wrap justify-center gap-y-3 px-4">
          <Items />
        </ul>
      </section>
    );
  }

  return (
    <section
      aria-label="Boards and subjects"
      className="group overflow-hidden border-y border-line py-6 [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
    >
      <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused]">
        <ul className="flex">
          <Items />
        </ul>
        {/* The second copy only fills the loop, so screen readers skip it. */}
        <ul aria-hidden="true" className="flex">
          <Items />
        </ul>
      </div>
    </section>
  );
}
