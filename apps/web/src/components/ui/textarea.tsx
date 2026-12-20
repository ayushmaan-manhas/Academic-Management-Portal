import { useId, type Ref, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn.ts';
import {
  describedBy,
  FieldGlow,
  fieldBoxClasses,
  FieldMessage,
  floatingLabelClasses,
  peerFloatedLabelClasses,
} from './field.tsx';

interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'placeholder'> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  ref?: Ref<HTMLTextAreaElement>;
}

// A multi-line text field with the same floating label and focus glow as Input.
export function Textarea({
  label,
  error,
  hint,
  className,
  id,
  ref,
  rows = 5,
  ...rest
}: TextareaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const ids = { errorId: `${fieldId}-error`, hintId: `${fieldId}-hint` };

  return (
    <div className={className}>
      <div className="relative">
        <textarea
          ref={ref}
          id={fieldId}
          rows={rows}
          placeholder=" "
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, error, hint)}
          // h-auto undoes the fixed height that single-line fields share.
          className={cn(
            fieldBoxClasses,
            'peer relative z-10 block h-auto min-h-32 resize-y px-4 pt-7 pb-3 leading-6',
          )}
          {...rest}
        />
        <FieldGlow className="peer-focus:opacity-100" />
        {/* The label rests on the first line, not the middle of a tall box. */}
        <label
          htmlFor={fieldId}
          className={cn(floatingLabelClasses, 'top-7 z-20', peerFloatedLabelClasses)}
        >
          {label}
        </label>
      </div>
      <FieldMessage {...ids} error={error} hint={hint} />
    </div>
  );
}
