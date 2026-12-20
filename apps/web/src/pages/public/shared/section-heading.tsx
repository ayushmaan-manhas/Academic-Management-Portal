import type { ReactNode } from 'react';
import { cn } from '../../../lib/cn.ts';
import { Reveal } from '../../../motion/reveal.tsx';
import { SplitHeadline } from '../../../motion/split-headline.tsx';

interface SectionHeadingProps {
  // The small label above the title.
  eyebrow: string;
  title: string;
  lead?: ReactNode;
  // The id for `aria-labelledby` on the section.
  id?: string;
  align?: 'left' | 'center';
  className?: string;
}

// The heading block that opens each section of a public page: a small label, a kinetic
// title and an optional line of text.
export function SectionHeading({
  eyebrow,
  title,
  lead,
  id,
  align = 'left',
  className,
}: SectionHeadingProps) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center', className)}>
      <p className="text-sm font-medium tracking-wider text-brand uppercase">{eyebrow}</p>
      <div id={id} className="mt-3">
        <SplitHeadline
          as="h2"
          text={title}
          className="font-display text-title font-semibold text-ink"
        />
      </div>
      {lead ? (
        <Reveal delay={0.1}>
          <p className="mt-4 text-lg leading-8 text-ink-muted">{lead}</p>
        </Reveal>
      ) : null}
    </div>
  );
}
