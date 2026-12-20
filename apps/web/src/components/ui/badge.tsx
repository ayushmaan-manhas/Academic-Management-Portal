import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

const tones: Record<BadgeTone, string> = {
  neutral: 'border-line bg-glass text-ink-muted',
  brand: 'border-brand/40 bg-brand/12 text-brand',
  success: 'border-success/40 bg-success/12 text-success',
  warning: 'border-warning/40 bg-warning/12 text-warning',
  danger: 'border-danger/40 bg-danger/12 text-danger',
  info: 'border-info/40 bg-info/12 text-info',
};

// Status tones get an icon by default, so status is never shown by colour alone.
const defaultIcons: Partial<Record<BadgeTone, LucideIcon>> = {
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  info: Info,
};

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  // Replaces the tone's default icon. Pass null for no icon.
  icon?: LucideIcon | null;
  className?: string;
}

export function Badge({ children, tone = 'neutral', icon, className }: BadgeProps) {
  const Icon = icon === undefined ? defaultIcons[tone] : icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs leading-none font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {Icon ? <Icon aria-hidden="true" className="size-3.5" strokeWidth={1.75} /> : null}
      {children}
    </span>
  );
}
