import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

// Centres content and keeps it to a readable width, with side padding that grows
// with the screen. Pages use it for everything that shouldn't touch the screen edges.
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8', className)}>{children}</div>
  );
}
