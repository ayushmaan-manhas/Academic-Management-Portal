import { useState } from 'react';
import { formatRupees, parseRupees } from '../../lib/format.ts';
import { Input } from './input.tsx';

interface MoneyInputProps {
  label: string;
  // The amount in paise (150000 is ₹1,500.00), or null while the field is empty or
  // holds something that is not an amount.
  value: number | null;
  onChange: (paise: number | null) => void;
  error?: string | undefined;
  hint?: string | undefined;
  disabled?: boolean;
  className?: string;
}

const textOf = (paise: number | null): string => (paise === null ? '' : formatRupees(paise));

// A field for an amount in rupees. The person types rupees ("1500" or "1,500.50");
// the form gets whole paise, which is how money is stored. On leaving the field the
// amount is tidied to the Indian grouping: 150000 shows as "1,50,000".
export function MoneyInput({
  label,
  value,
  onChange,
  error,
  hint,
  disabled,
  className,
}: MoneyInputProps) {
  const [text, setText] = useState(() => textOf(value));
  // The last value this field knows about. When the form puts a different one in (a
  // reset, or another row taking this place), the text follows it.
  const [known, setKnown] = useState(value);
  if (value !== known) {
    setKnown(value);
    if (value !== parseRupees(text)) setText(textOf(value));
  }

  const notAnAmount = text.trim() !== '' && parseRupees(text) === null;

  return (
    <Input
      label={`${label} (₹)`}
      inputMode="decimal"
      autoComplete="off"
      value={text}
      disabled={disabled}
      className={className}
      error={error ?? (notAnAmount ? 'Enter an amount, such as 1500 or 1500.50.' : undefined)}
      hint={hint}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setText(next);
        const paise = next.trim() === '' ? null : parseRupees(next);
        setKnown(paise);
        onChange(paise);
      }}
      onBlur={() => {
        const paise = parseRupees(text);
        if (paise !== null) setText(formatRupees(paise));
      }}
    />
  );
}
