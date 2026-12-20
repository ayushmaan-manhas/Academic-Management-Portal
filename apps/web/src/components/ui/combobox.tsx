import { Command } from 'cmdk';
import { Check, Search } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { cn } from '../../lib/cn.ts';
import {
  describedBy,
  FieldGlow,
  fieldBoxClasses,
  FieldMessage,
  floatingLabelClasses,
  peerFloatedLabelClasses,
} from './field.tsx';

export interface ComboboxOption<V extends string = string> {
  value: V;
  label: string;
  // Extra words that should also match, e.g. a city for a branch name.
  keywords?: string[];
}

interface ComboboxProps<V extends string> {
  label: string;
  value: V | '';
  onChange: (value: V | '') => void;
  options: ReadonlyArray<ComboboxOption<V>>;
  emptyText?: string;
  error?: string | undefined;
  hint?: string | undefined;
  disabled?: boolean;
  className?: string;
}

// A dropdown you can type in to filter. Use it for long lists (students, courses);
// use Select for short ones. The filtering and keyboard handling come from cmdk.
export function Combobox<V extends string>({
  label,
  value,
  onChange,
  options,
  emptyText = 'No matches',
  error,
  hint,
  disabled = false,
  className,
}: ComboboxProps<V>) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const ids = { errorId: `${uid}-error`, hintId: `${uid}-hint` };

  const selectedLabel = options.find((option) => option.value === value)?.label ?? '';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(selectedLabel);

  // Keep the text in step when the value changes from outside.
  useEffect(() => {
    setQuery(selectedLabel);
  }, [selectedLabel]);

  const close = (): void => {
    setOpen(false);
    // Text that doesn't match a choice is thrown away. Clearing the text clears the value.
    if (query.trim() === '' && value !== '') {
      onChange('');
    } else {
      setQuery(selectedLabel);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close();
      return;
    }
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        setOpen(true);
        event.preventDefault();
      } else if (event.key === 'Enter') {
        // Stop cmdk choosing an option from the hidden list.
        event.preventDefault();
      }
    }
  };

  return (
    <Command
      label={label}
      // While the box still shows the chosen option, list everything instead of filtering to it.
      shouldFilter={query !== selectedLabel}
      onKeyDown={handleKeyDown}
      className={cn('relative', className)}
    >
      <div className="relative">
        <Command.Input
          id={inputId}
          value={query}
          onValueChange={(text) => {
            setQuery(text);
            setOpen(true);
          }}
          onFocus={(event) => {
            event.currentTarget.select();
            setOpen(true);
          }}
          onBlur={close}
          placeholder=" "
          autoComplete="off"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, error, hint)}
          className={cn(fieldBoxClasses, 'peer relative z-10 px-4 pt-5 pr-11 pb-1')}
        />
        <FieldGlow className="peer-focus:opacity-100" />
        <label
          htmlFor={inputId}
          className={cn(floatingLabelClasses, 'z-20', peerFloatedLabelClasses)}
        >
          {label}
        </label>
        <Search
          aria-hidden="true"
          strokeWidth={1.5}
          className="pointer-events-none absolute top-1/2 right-4 z-20 size-4 -translate-y-1/2 text-ink-muted"
        />
      </div>

      {/* The list stays in the page and is hidden when closed, so the input's aria-controls always points at something. */}
      <Command.List
        hidden={!open}
        data-lenis-prevent
        // Keep focus in the text box while the pointer is used inside the list.
        onMouseDown={(event) => event.preventDefault()}
        className="glass-strong absolute z-40 mt-2 max-h-64 w-full overflow-y-auto rounded-control p-1.5 shadow-lift"
      >
        <Command.Empty className="px-3 py-6 text-center text-sm text-ink-muted">
          {emptyText}
        </Command.Empty>
        {options.map((option) => (
          <Command.Item
            key={option.value}
            value={option.label}
            {...(option.keywords ? { keywords: option.keywords } : {})}
            onSelect={() => {
              onChange(option.value);
              setQuery(option.label);
              setOpen(false);
            }}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-ink data-[selected=true]:bg-brand/15"
          >
            <span className="truncate">{option.label}</span>
            {option.value === value ? (
              <Check aria-hidden="true" className="size-4 shrink-0 text-brand" strokeWidth={2} />
            ) : null}
          </Command.Item>
        ))}
      </Command.List>

      <FieldMessage {...ids} error={error} hint={hint} />
    </Command>
  );
}
