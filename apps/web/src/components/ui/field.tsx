import { CircleAlert } from 'lucide-react';
import { cn } from '../../lib/cn.ts';

// Shared look for every form field (Input, Select, Combobox, DatePicker),
// so they line up and behave the same.

// The box itself: border, fill, and the colour changes for hover, focus and errors.
export const fieldBoxClasses =
  'h-14 w-full rounded-control border border-line bg-surface-sunken/70 text-base text-ink outline-none ' +
  'transition-colors duration-150 hover:border-brand/50 focus:border-brand ' +
  'aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-60';

// The label that sits inside the box and floats up when the field has focus or a value.
export const floatingLabelClasses =
  'pointer-events-none absolute left-4 top-1/2 origin-left -translate-y-1/2 text-base text-ink-muted ' +
  'transition-[translate,scale,color] duration-150 ease-out-expo';

// Where the label goes once floated.
export const floatedLabelClasses = '-translate-y-[1.3rem] scale-[0.78]';

// The same, driven by a text input that comes just before the label (Tailwind's "peer").
// The label floats while the input has focus, or has a value (its placeholder isn't showing).
// These are written out in full because Tailwind only finds complete class names.
export const peerFloatedLabelClasses =
  'peer-focus:-translate-y-[1.3rem] peer-focus:scale-[0.78] peer-focus:text-brand ' +
  'peer-[:not(:placeholder-shown)]:-translate-y-[1.3rem] peer-[:not(:placeholder-shown)]:scale-[0.78]';

// A soft glow behind the box. It fades in on focus. It is a separate layer, so only
// its opacity animates.
export function FieldGlow({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 rounded-control opacity-0 shadow-glow transition-opacity duration-200',
        className,
      )}
    />
  );
}

interface FieldMessageProps {
  errorId: string;
  hintId: string;
  error?: string | undefined;
  hint?: string | undefined;
}

// The line under a field: the error (with an icon, so it isn't shown by colour alone) or a hint.
export function FieldMessage({ errorId, hintId, error, hint }: FieldMessageProps) {
  if (error) {
    return (
      <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm text-danger">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
        <span>{error}</span>
      </p>
    );
  }
  if (hint) {
    return (
      <p id={hintId} className="mt-1.5 text-sm text-ink-muted">
        {hint}
      </p>
    );
  }
  return null;
}

// Builds aria-describedby from whichever message is showing.
export function describedBy(
  ids: { errorId: string; hintId: string },
  error?: string,
  hint?: string,
): string | undefined {
  if (error) return ids.errorId;
  if (hint) return ids.hintId;
  return undefined;
}
