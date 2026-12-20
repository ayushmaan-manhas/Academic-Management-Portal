import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../../lib/cn.ts';

interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'> {
  label: ReactNode;
  description?: string;
  ref?: Ref<HTMLInputElement>;
}

// An on/off switch. Underneath it is a checkbox with role="switch", so it works
// with the keyboard (Space) and screen readers announce "on" or "off".
export function Switch({ label, description, className, ref, ...rest }: SwitchProps) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer items-center gap-3 has-disabled:cursor-not-allowed has-disabled:opacity-60',
        className,
      )}
    >
      <span className="relative inline-flex h-7 w-12 shrink-0">
        <input
          ref={ref}
          type="checkbox"
          role="switch"
          className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-full border border-ink-muted/60 bg-surface-sunken transition-colors duration-200 checked:border-brand checked:bg-brand hover:border-brand disabled:cursor-not-allowed"
          {...rest}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 left-1 size-5 rounded-full bg-ink-muted shadow-soft transition-[translate,background-color] duration-300 ease-spring peer-checked:translate-x-5 peer-checked:bg-surface-base"
        />
      </span>
      <span className="text-sm leading-6">
        <span className="text-ink">{label}</span>
        {description ? <span className="block text-ink-muted">{description}</span> : null}
      </span>
    </label>
  );
}
