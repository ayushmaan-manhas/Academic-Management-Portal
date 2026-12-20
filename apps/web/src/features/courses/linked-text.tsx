import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

// Web addresses inside plain text: "https://…" or "http://…" up to the next space.
const WEB_ADDRESS = /(https?:\/\/[^\s<>"']+)/g;
// A full stop or bracket after an address is punctuation, not part of the address.
const TRAILING = /[.,;:!?)\]]+$/;

// Splits text into plain parts and links.
export function splitLinks(text: string): Array<{ text: string; href?: string }> {
  const parts: Array<{ text: string; href?: string }> = [];
  for (const piece of text.split(WEB_ADDRESS)) {
    if (piece === '') continue;
    if (!/^https?:\/\//.test(piece)) {
      parts.push({ text: piece });
      continue;
    }
    const tail = TRAILING.exec(piece)?.[0] ?? '';
    const href = tail ? piece.slice(0, -tail.length) : piece;
    parts.push({ text: href, href });
    if (tail) parts.push({ text: tail });
  }
  return parts;
}

// Shows text the teacher typed: line breaks are kept, and web addresses can be
// clicked. The text is never treated as HTML, so nothing typed into it can run as
// code in a student's browser.
export function LinkedText({ text, className }: { text: string; className?: string }) {
  const parts: ReactNode[] = splitLinks(text).map((part, index) =>
    part.href ? (
      <a
        // The parts never reorder, so the position is a stable key.
        key={index}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm font-medium break-all text-brand underline underline-offset-4"
      >
        {part.text}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    ) : (
      part.text
    ),
  );
  return <p className={cn('leading-7 break-words whitespace-pre-wrap', className)}>{parts}</p>;
}
