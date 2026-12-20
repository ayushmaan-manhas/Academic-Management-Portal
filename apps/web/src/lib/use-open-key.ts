import { useState } from 'react';

// A number that goes up each time `open` turns true. Give it to a form inside a
// dialog as its `key`: the form then starts clean at every opening, and stays in
// place (with what was typed) while the dialog animates away.
export function useOpenKey(open: boolean): number {
  const [key, setKey] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setKey((current) => current + 1);
  }
  return key;
}
