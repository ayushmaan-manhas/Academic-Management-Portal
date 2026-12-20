import { useEffect, useState } from 'react';

// Gives back `value`, but only once it has stopped changing for `delayMs`.
// "Debouncing" like this keeps a search or a check from firing on every key press:
// typing "meera" sends one request, not five.
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return settled;
}
