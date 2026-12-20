import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

// A grey placeholder block with a moving shimmer, shown while content loads.
// Size and shape come from className, e.g. "h-4 w-40" or "size-10 rounded-full".
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('relative block overflow-hidden rounded-lg bg-ink/8', className)}
    >
      <span className="absolute inset-0 animate-shimmer bg-linear-to-r from-transparent via-ink/12 to-transparent" />
    </span>
  );
}

interface SkeletonGroupProps {
  children: ReactNode;
  // What is loading, for screen readers. For example "Loading students".
  label: string;
  className?: string;
}

// Wraps a set of skeletons and tells screen readers that something is loading.
export function SkeletonGroup({ children, label, className }: SkeletonGroupProps) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
