import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, type ButtonSize, type ButtonVariant } from './button.tsx';

interface CopyButtonProps {
  // The text that goes to the clipboard.
  value: string;
  // The button's words: "Copy UPI ID".
  label: string;
  copiedLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

// How long the tick stays before the button offers to copy again.
const SHOWN_FOR_MS = 2000;

// Copies a piece of text and confirms it with a tick that pops in. The confirmation
// is also words ("Copied"), which screen readers announce.
export function CopyButton({
  value,
  label,
  copiedLabel = 'Copied',
  variant = 'secondary',
  size = 'md',
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleClick = (): void => {
    // The clipboard is missing on pages not served over HTTPS, and can be refused.
    const write: Promise<void> =
      typeof navigator.clipboard?.writeText === 'function'
        ? navigator.clipboard.writeText(value)
        : Promise.reject(new Error('No clipboard'));
    write
      .then(() => setCopied(true))
      .catch(() => {
        toast.error('It could not be copied', {
          description: 'Press and hold the text to select it, then copy it yourself.',
        });
      });
  };

  const iconClass = size === 'sm' ? 'size-4' : 'size-5';
  return (
    <Button
      variant={variant}
      size={size}
      onClick={handleClick}
      {...(className ? { className } : {})}
      leftIcon={
        copied ? (
          <Check aria-hidden="true" className={`${iconClass} animate-pop`} strokeWidth={2} />
        ) : (
          <Copy aria-hidden="true" className={iconClass} strokeWidth={1.5} />
        )
      }
    >
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </Button>
  );
}
