import { Check } from 'lucide-react';
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../../lib/cn.ts';

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  description?: string;
  ref?: Ref<HTMLInputElement>;
}

// A real <input type="checkbox">, restyled. Keyboard, focus and screen readers
// work as they do for any checkbox.
export function Checkbox({ label, description, className, ref, ...rest }: CheckboxProps) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer items-start gap-3 has-disabled:cursor-not-allowed has-disabled:opacity-60',
        className,
      )}
    >
      <span className="relative mt-0.5 size-5 shrink-0">
        <input
          ref={ref}
          type="checkbox"
          className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-md border border-ink-muted/60 bg-surface-sunken/70 transition-colors duration-150 checked:border-brand checked:bg-brand hover:border-brand disabled:cursor-not-allowed"
          {...rest}
        />
        <Check
          aria-hidden="true"
          strokeWidth={3}
          className="pointer-events-none absolute inset-0 m-auto size-3.5 scale-50 text-surface-base opacity-0 transition-[opacity,scale] duration-200 ease-spring peer-checked:scale-100 peer-checked:opacity-100"
        />
      </span>
      <span className="text-sm leading-6">
        <span className="text-ink">{label}</span>
        {description ? <span className="block text-ink-muted">{description}</span> : null}
      </span>
    </label>
  );
}
