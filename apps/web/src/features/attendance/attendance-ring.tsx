import { useId } from 'react';
import { cn } from '../../lib/cn.ts';
import { formatPercent } from '../../lib/format.ts';

interface AttendanceRingProps {
  // 0 to 100, or null when nothing has been marked.
  percent: number | null;
  // What the figure covers, said to screen readers: "Attendance in the last 30 days".
  label: string;
  className?: string;
}

const SIZE = 144;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// The attendance % as a ring that is filled as far as the percentage goes, with the
// number in the middle. The number carries the meaning; the ring repeats it.
export function AttendanceRing({ percent, label, className }: AttendanceRingProps) {
  const gradientId = useId();
  const share = percent === null ? 0 : Math.max(0, Math.min(100, percent)) / 100;

  return (
    <div
      role="img"
      aria-label={
        percent === null ? `${label}: nothing marked yet` : `${label}: ${formatPercent(percent)}`
      }
      className={cn('relative size-36 shrink-0 animate-fade-in', className)}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--color-aurora-from)" />
            <stop offset="100%" stopColor="var(--color-aurora-to)" />
          </linearGradient>
        </defs>
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--color-line)"
          strokeWidth={STROKE}
        />
        {share > 0 ? (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${CIRCUMFERENCE * share} ${CIRCUMFERENCE}`}
          />
        ) : null}
      </svg>
      <span
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center font-display text-heading font-semibold text-ink tabular-nums"
      >
        {formatPercent(percent)}
      </span>
    </div>
  );
}
