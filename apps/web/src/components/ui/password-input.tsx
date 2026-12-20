import { ArrowBigUp, Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes, type KeyboardEvent, type Ref } from 'react';
import { Input } from './input.tsx';

interface PasswordInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'placeholder'
> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  ref?: Ref<HTMLInputElement>;
}

// A password field with a show/hide button and a warning while Caps Lock is on.
export function PasswordInput({
  error,
  hint,
  onKeyUp,
  onKeyDown,
  onBlur,
  ...rest
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  // The keyboard event knows whether Caps Lock is on. There is no way to ask before a key is pressed.
  const readCapsLock = (event: KeyboardEvent<HTMLInputElement>): void => {
    setCapsLock(event.getModifierState('CapsLock'));
  };

  return (
    <div>
      <Input
        {...rest}
        type={visible ? 'text' : 'password'}
        error={error}
        hint={capsLock ? undefined : hint}
        onKeyDown={(event) => {
          readCapsLock(event);
          onKeyDown?.(event);
        }}
        onKeyUp={(event) => {
          readCapsLock(event);
          onKeyUp?.(event);
        }}
        onBlur={(event) => {
          setCapsLock(false);
          onBlur?.(event);
        }}
        trailing={
          <button
            type="button"
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="grid size-10 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
          >
            {visible ? (
              <EyeOff aria-hidden="true" className="size-5" strokeWidth={1.5} />
            ) : (
              <Eye aria-hidden="true" className="size-5" strokeWidth={1.5} />
            )}
          </button>
        }
      />
      {/* Always in the page, so screen readers announce the warning when it appears. */}
      <p role="status" className="text-sm text-warning">
        {capsLock && !error ? (
          <span className="mt-1.5 flex items-center gap-1.5">
            <ArrowBigUp aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
            Caps Lock is on.
          </span>
        ) : null}
      </p>
    </div>
  );
}
