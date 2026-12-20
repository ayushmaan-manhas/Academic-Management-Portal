import * as m from 'motion/react-m';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { duration, spring } from '../../motion/tokens.ts';

export interface TabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  content: ReactNode;
}

interface TabsProps {
  // What this set of tabs is for, read by screen readers.
  label: string;
  tabs: ReadonlyArray<TabItem>;
  // Leave value and onChange out to let the component remember the tab itself.
  value?: string;
  onChange?: (id: string) => void;
  className?: string;
}

// Tabs with a highlight that glides from one tab to the next.
// Keyboard: Left and Right arrows move between tabs, Home and End jump to the ends.
export function Tabs({ label, tabs, value, onChange, className }: TabsProps) {
  const uid = useId();
  const [internal, setInternal] = useState(tabs[0]?.id ?? '');
  const activeId = value ?? internal;
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0];
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  const select = (id: string): void => {
    setInternal(id);
    onChange?.(id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const index = tabs.findIndex((tab) => tab.id === active?.id);
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;

    event.preventDefault();
    const target = tabs[next];
    if (!target) return;
    select(target.id);
    buttons.current.get(target.id)?.focus();
  };

  if (!active) return null;

  return (
    // min-w-0 lets a long row of tabs scroll inside a narrow grid or flex parent,
    // where it would otherwise push the page wider than the screen.
    <div className={cn('min-w-0', className)}>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className="glass inline-flex max-w-full gap-1 overflow-x-auto rounded-control p-1"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === active.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                if (node) buttons.current.set(tab.id, node);
                else buttons.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`${uid}-panel-${tab.id}`}
              // Only the active tab is in the Tab order; arrows reach the others.
              tabIndex={isActive ? 0 : -1}
              onClick={() => select(tab.id)}
              className={cn(
                'relative inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-medium whitespace-nowrap transition-colors duration-150',
                isActive ? 'text-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              {isActive ? (
                // layoutId makes Motion animate this one highlight between tabs.
                <m.span
                  layoutId={`${uid}-highlight`}
                  transition={spring.glide}
                  className="absolute inset-0 rounded-xl border border-brand/45 bg-brand/15"
                />
              ) : null}
              <span className="relative inline-flex items-center gap-2">
                {tab.icon}
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>

      <m.div
        key={active.id}
        role="tabpanel"
        id={`${uid}-panel-${active.id}`}
        aria-labelledby={`${uid}-tab-${active.id}`}
        tabIndex={0}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: duration.base }}
        className="mt-4 rounded-control"
      >
        {active.content}
      </m.div>
    </div>
  );
}
