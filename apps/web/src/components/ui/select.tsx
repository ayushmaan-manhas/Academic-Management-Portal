import { Check, ChevronsUpDown } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '../../lib/cn.ts';
import { useDismiss } from '../../lib/use-dismiss.ts';
import { duration } from '../../motion/tokens.ts';
import {
  describedBy,
  FieldGlow,
  fieldBoxClasses,
  FieldMessage,
  floatedLabelClasses,
  floatingLabelClasses,
} from './field.tsx';

export interface SelectOption<V extends string = string> {
  value: V;
  label: string;
  disabled?: boolean;
}

interface SelectProps<V extends string> {
  label: string;
  // The chosen option's value, or '' when nothing is chosen yet.
  value: V | '';
  onChange: (value: V) => void;
  options: ReadonlyArray<SelectOption<V>>;
  error?: string | undefined;
  hint?: string | undefined;
  disabled?: boolean;
  // When set, a hidden input with this name carries the value in a plain form submit.
  name?: string;
  // Less padding at the sides, for a select in a narrow column (a day, a year).
  dense?: boolean;
  className?: string;
}

// A styled dropdown that replaces the browser's <select>. It follows the standard
// "select-only combobox" keyboard pattern: arrows move, Enter or Space chooses,
// Escape closes, Home and End jump, and typing letters jumps to a matching option.
export function Select<V extends string>({
  label,
  value,
  onChange,
  options,
  error,
  hint,
  disabled = false,
  name,
  dense = false,
  className,
}: SelectProps<V>) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const valueId = `${uid}-value`;
  const listId = `${uid}-list`;
  const ids = { errorId: `${uid}-error`, hintId: `${uid}-hint` };

  const rootRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  // The option the keyboard is on. It is highlighted, but not chosen until Enter.
  const [activeIndex, setActiveIndex] = useState(-1);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const close = useCallback(() => setOpen(false), []);
  useDismiss(rootRef, open, close);

  useEffect(() => {
    if (open && activeIndex >= 0) {
      document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex, listId]);

  // The first option that isn't disabled, looking from `start` in the direction of `step`.
  const findEnabled = (start: number, step: 1 | -1): number => {
    for (let index = start; index >= 0 && index < options.length; index += step) {
      if (!options[index]?.disabled) return index;
    }
    return -1;
  };

  const openList = (): void => {
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : findEnabled(0, 1));
    setOpen(true);
  };

  const choose = (index: number): void => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
  };

  const move = (step: 1 | -1): void => {
    const next = findEnabled(activeIndex + step, step);
    if (next !== -1) setActiveIndex(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (open) {
          move(event.key === 'ArrowDown' ? 1 : -1);
        } else {
          openList();
        }
        return;
      case 'Home':
      case 'End':
        if (!open) return;
        event.preventDefault();
        setActiveIndex(
          event.key === 'Home' ? findEnabled(0, 1) : findEnabled(options.length - 1, -1),
        );
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (open) {
          choose(activeIndex);
        } else {
          openList();
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
    }

    // Type-ahead: letters typed quickly build up a search for an option's first letters.
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = (now - typed.current.at > 600 ? '' : typed.current.text) + event.key;
      typed.current = { text, at: now };
      const match = options.findIndex(
        (option) => !option.disabled && option.label.toLowerCase().startsWith(text.toLowerCase()),
      );
      if (match === -1) return;
      if (open) {
        setActiveIndex(match);
      } else {
        choose(match);
      }
    }
  };

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <div className="relative">
        <button
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, error, hint)}
          disabled={disabled}
          className={cn(
            fieldBoxClasses,
            'peer relative z-10 flex items-center px-4 pt-5 pr-11 pb-1 text-left',
            dense && 'px-3 pr-8',
          )}
          onClick={() => (open ? setOpen(false) : openList())}
          onKeyDown={handleKeyDown}
          onBlur={close}
        >
          <span id={valueId} className="truncate">
            {selected?.label ?? ''}
          </span>
        </button>
        <FieldGlow className="peer-focus:opacity-100" />
        <span
          id={labelId}
          className={cn(
            floatingLabelClasses,
            'z-20',
            dense && 'left-3',
            (selected !== undefined || open) && floatedLabelClasses,
            open && 'text-brand',
          )}
        >
          {label}
        </span>
        <ChevronsUpDown
          aria-hidden="true"
          strokeWidth={1.5}
          className={cn(
            'pointer-events-none absolute top-1/2 right-4 z-20 size-4 -translate-y-1/2 text-ink-muted',
            dense && 'right-2.5',
          )}
        />
      </div>

      <AnimatePresence>
        {open ? (
          <m.ul
            role="listbox"
            id={listId}
            aria-labelledby={labelId}
            tabIndex={-1}
            data-lenis-prevent
            // Keep focus on the button while the pointer is used inside the list.
            onMouseDown={(event) => event.preventDefault()}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: duration.fast }}
            className="glass-strong absolute z-40 mt-2 max-h-64 w-full origin-top overflow-y-auto rounded-control p-1.5 shadow-lift"
          >
            {options.map((option, index) => (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === selectedIndex}
                aria-disabled={option.disabled ? true : undefined}
                onClick={() => choose(index)}
                onPointerMove={() => {
                  if (!option.disabled && index !== activeIndex) setActiveIndex(index);
                }}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-ink',
                  index === activeIndex && 'bg-brand/15',
                  option.disabled && 'cursor-not-allowed opacity-50',
                )}
              >
                <span className="truncate">{option.label}</span>
                {index === selectedIndex ? (
                  <Check
                    aria-hidden="true"
                    className="size-4 shrink-0 text-brand"
                    strokeWidth={2}
                  />
                ) : null}
              </li>
            ))}
          </m.ul>
        ) : null}
      </AnimatePresence>

      {name ? <input type="hidden" name={name} value={value} /> : null}
      <FieldMessage {...ids} error={error} hint={hint} />
    </div>
  );
}
