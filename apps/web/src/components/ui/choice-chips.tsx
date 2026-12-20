import { Check } from 'lucide-react';
import { useId } from 'react';
import { cn } from '../../lib/cn.ts';

export interface ChipOption<V extends string = string> {
  value: V;
  label: string;
}

interface ChoiceChipsProps<V extends string> {
  // What is being chosen, read by screen readers. For example "Search radius".
  label: string;
  // Set to show the label above the chips as well.
  showLabel?: boolean;
  options: ReadonlyArray<ChipOption<V>>;
  value: V;
  onChange: (value: V) => void;
  className?: string;
}

// A row of pills where exactly one is chosen, for short lists such as a radius or a
// filter. Underneath they are radio buttons, so the arrow keys move between them and
// screen readers announce "2 of 4". The chosen chip gets a tick, not only a colour.
export function ChoiceChips<V extends string>({
  label,
  showLabel = false,
  options,
  value,
  onChange,
  className,
}: ChoiceChipsProps<V>) {
  const name = useId();

  return (
    <fieldset className={className}>
      <legend className={cn(showLabel ? 'mb-2 text-sm font-medium text-ink-muted' : 'sr-only')}>
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium',
                'transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
                selected
                  ? 'border-brand bg-brand/18 text-ink'
                  : 'border-line bg-glass text-ink-muted hover:border-brand/50 hover:text-ink',
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {selected ? (
                <Check aria-hidden="true" className="size-4 text-brand" strokeWidth={2} />
              ) : null}
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
