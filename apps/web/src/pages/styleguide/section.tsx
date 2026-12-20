import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

interface SectionProps {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}

// One titled block of the styleguide. The id is the anchor the page index links to.
export function Section({ id, title, description, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 py-12">
      <h2 id={`${id}-title`} className="font-display text-title font-medium text-ink">
        {title}
      </h2>
      {description ? (
        <p className="mt-3 max-w-2xl leading-7 text-ink-muted">{description}</p>
      ) : null}
      <div className="mt-8 grid gap-8">{children}</div>
    </section>
  );
}

interface ExampleProps {
  title: string;
  children: ReactNode;
  // Classes for the area that holds the example. The default is a wrapping row;
  // pass "block" for an example that should fill the width.
  className?: string;
}

// A labelled example inside a section.
export function Example({ title, children, className }: ExampleProps) {
  return (
    <div className="min-w-0">
      <h3 className="mb-4 text-xs font-medium tracking-wider text-ink-muted uppercase">{title}</h3>
      <div className={cn('flex flex-wrap items-center gap-4', className)}>{children}</div>
    </div>
  );
}
