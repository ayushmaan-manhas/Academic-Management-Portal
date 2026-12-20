import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

const tones: Record<NoticeTone, { box: string; icon: string; Icon: LucideIcon }> = {
  info: { box: 'border-info/40 bg-info/10', icon: 'text-info', Icon: Info },
  success: { box: 'border-success/40 bg-success/10', icon: 'text-success', Icon: CircleCheck },
  warning: { box: 'border-warning/40 bg-warning/10', icon: 'text-warning', Icon: TriangleAlert },
  danger: { box: 'border-danger/40 bg-danger/10', icon: 'text-danger', Icon: CircleX },
};

interface NoticeProps {
  tone?: NoticeTone;
  title?: string;
  children: ReactNode;
  // A next step, such as a link or a button.
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
}

// A message inside a page or form: what happened, and what to do next.
// Errors and warnings are announced by screen readers as soon as they appear.
export function Notice({ tone = 'info', title, children, action, icon, className }: NoticeProps) {
  const style = tones[tone];
  const Icon = icon ?? style.Icon;
  const urgent = tone === 'danger' || tone === 'warning';

  return (
    <div
      role={urgent ? 'alert' : 'status'}
      className={cn(
        'flex gap-3 rounded-control border p-4 text-sm leading-6',
        style.box,
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-5 shrink-0', style.icon)}
        strokeWidth={1.5}
      />
      <div className="min-w-0">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        <div className="text-ink-muted">{children}</div>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
