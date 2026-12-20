import { cn } from '../../../lib/cn.ts';
import { SplitHeadline } from '../../../motion/split-headline.tsx';

interface PageIntroProps {
  // The small line above the heading, such as "About us".
  eyebrow: string;
  title: string;
  lead: string;
  // "title" is the smaller heading, for a page whose tools should start higher up.
  size?: 'display' | 'title';
}

// The heading at the top of a public page.
//
// It is small and has no data to wait for, so each page keeps it in the first download
// and loads everything below it on demand: someone who opens the page sees what it is
// at once. The lead is the largest text on the first screen, so it is there from the
// first frame (a short CSS settle), not held back for a scroll reveal.
export function PageIntro({ eyebrow, title, lead, size = 'display' }: PageIntroProps) {
  const large = size === 'display';
  return (
    <header className="max-w-3xl py-6 sm:py-10">
      <p className="text-sm font-medium tracking-wider text-brand uppercase">{eyebrow}</p>
      <SplitHeadline
        as="h1"
        text={title}
        className={cn(
          'mt-3 font-display font-semibold text-ink',
          large ? 'text-display' : 'text-title',
        )}
      />
      <p className={cn('animate-settle text-lg leading-8 text-ink-muted', large ? 'mt-6' : 'mt-4')}>
        {lead}
      </p>
    </header>
  );
}
