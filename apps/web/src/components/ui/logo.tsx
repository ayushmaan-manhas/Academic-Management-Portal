import { useId } from 'react';
import { Link } from 'react-router';
import { cn } from '../../lib/cn.ts';

// The mark: a violet in the brand gradient, growing on two lime leaves out of an open
// book. It was drawn for this project from the elements of the academy's own logo
// (the violets, the leaves and the stack of books), because the only copy of that logo is
// a 150 px photo. The same drawing is saved as files in docs/brand and as the tab icon
// (apps/web/public/favicon.svg). Its colours come from the theme tokens, so it suits
// both themes.
const PETAL_ANGLES = [0, 72, 144, 216, 288];

export function LogoMark({ className }: { className?: string }) {
  const gradientId = useId();

  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-9', className)}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--color-aurora-from)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-aurora-to)' }} />
        </linearGradient>
      </defs>
      {/* The open book. */}
      <path
        d="M32 57C26 52.5 16 51.5 7 53.5V41.5C16 39.5 26 40.5 32 45Z"
        style={{ fill: 'var(--color-sand)' }}
      />
      <path
        d="M32 57C38 52.5 48 51.5 57 53.5V41.5C48 39.5 38 40.5 32 45Z"
        fillOpacity="0.78"
        style={{ fill: 'var(--color-sand)' }}
      />
      {/* Two leaves. */}
      <path
        d="M32 45C25 45 19 41 17.5 34C25 33.5 31 38 32 45Z"
        style={{ fill: 'var(--color-leaf)' }}
      />
      <path
        d="M32 45C39 45 45 41 46.5 34C39 33.5 33 38 32 45Z"
        fillOpacity="0.85"
        style={{ fill: 'var(--color-leaf)' }}
      />
      {/* The flower: five petals around a lime centre. */}
      {PETAL_ANGLES.map((angle) => (
        <ellipse
          key={angle}
          cx="32"
          cy="12"
          rx="6.4"
          ry="8.6"
          fill={`url(#${gradientId})`}
          fillOpacity="0.92"
          transform={`rotate(${angle} 32 21)`}
        />
      ))}
      <circle cx="32" cy="21" r="3.6" style={{ fill: 'var(--color-leaf)' }} />
    </svg>
  );
}

interface LogoProps {
  className?: string;
  // Hide the words and show only the mark, e.g. in a collapsed sidebar.
  compact?: boolean;
}

// The mark and the academy's name, linking to the home page.
export function Logo({ className, compact = false }: LogoProps) {
  return (
    <Link
      to="/"
      aria-label="The Study Shack, home"
      className={cn('inline-flex items-center gap-2.5 rounded-xl', className)}
    >
      <LogoMark />
      {compact ? null : (
        <span className="font-display text-[0.95rem] leading-none font-semibold tracking-tight whitespace-nowrap text-ink">
          The Study Shack
        </span>
      )}
    </Link>
  );
}
