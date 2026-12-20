import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { cn } from '../../lib/cn.ts';
import {
  describedBy,
  FieldGlow,
  fieldBoxClasses,
  FieldMessage,
  floatingLabelClasses,
  peerFloatedLabelClasses,
} from './field.tsx';

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'placeholder'> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  // Something at the right edge of the field, e.g. a show-password button.
  trailing?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

// A text field with a floating label: the label sits inside the box, and moves up
// when the field has focus or a value. The empty placeholder (" ") is what lets CSS
// tell an empty field from a filled one.
export function Input({ label, error, hint, trailing, className, id, ref, ...rest }: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const ids = { errorId: `${inputId}-error`, hintId: `${inputId}-hint` };

  return (
    <div className={className}>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          placeholder=" "
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, error, hint)}
          className={cn(
            fieldBoxClasses,
            'peer relative z-10 px-4 pt-5 pb-1',
            trailing ? 'pr-12' : undefined,
          )}
          {...rest}
        />
        <FieldGlow className="peer-focus:opacity-100" />
        <label
          htmlFor={inputId}
          className={cn(floatingLabelClasses, 'z-20', peerFloatedLabelClasses)}
        >
          {label}
        </label>
        {trailing ? (
          <div className="absolute top-1/2 right-2 z-20 -translate-y-1/2">{trailing}</div>
        ) : null}
      </div>
      <FieldMessage {...ids} error={error} hint={hint} />
    </div>
  );
}
