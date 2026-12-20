import { Plus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

export interface AccordionItem {
  id: string;
  title: string;
  content: ReactNode;
}

interface AccordionProps {
  items: ReadonlyArray<AccordionItem>;
  // The item that starts open, if any.
  defaultOpenId?: string;
  className?: string;
}

// A list of questions that open one at a time, for FAQs. Each heading is a real button,
// so it works with Enter and Space, and screen readers announce "expanded" or "collapsed".
// The answer fades in; nothing animates its height, so the page never stutters.
export function Accordion({ items, defaultOpenId, className }: AccordionProps) {
  const uid = useId();
  const [openId, setOpenId] = useState<string | null>(defaultOpenId ?? null);

  return (
    <div className={cn('grid gap-3', className)}>
      {items.map((item) => {
        const open = item.id === openId;
        const buttonId = `${uid}-${item.id}-button`;
        const panelId = `${uid}-${item.id}-panel`;
        return (
          <div
            key={item.id}
            className={cn(
              'glass rounded-control transition-colors duration-200',
              open && 'border-brand/50',
            )}
          >
            <h3>
              <button
                type="button"
                id={buttonId}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpenId(open ? null : item.id)}
                className="flex w-full items-center justify-between gap-4 rounded-control px-5 py-4 text-left text-base font-medium text-ink"
              >
                {item.title}
                <span
                  aria-hidden="true"
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-full border border-line text-brand transition-[rotate] duration-200 ease-out-expo',
                    open && 'rotate-45',
                  )}
                >
                  <Plus className="size-4" strokeWidth={1.75} />
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              hidden={!open}
              className="animate-fade-in px-5 pb-5 text-sm leading-7 text-ink-muted"
            >
              {item.content}
            </div>
          </div>
        );
      })}
    </div>
  );
}
