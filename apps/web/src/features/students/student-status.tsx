import { Ban, Hourglass, type LucideIcon } from 'lucide-react';
import type { UserStatus } from '@study-shack/shared';
import { Badge, type BadgeTone } from '../../components/ui/index.ts';

const STATUSES: Record<UserStatus, { label: string; tone: BadgeTone; icon?: LucideIcon }> = {
  pending: { label: 'Waiting for approval', tone: 'warning', icon: Hourglass },
  active: { label: 'Active', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  disabled: { label: 'Disabled', tone: 'neutral', icon: Ban },
};

// A student's account status, as words with an icon (never colour alone).
export function StudentStatusBadge({ status }: { status: UserStatus }) {
  const { label, tone, icon } = STATUSES[status];
  return (
    <Badge tone={tone} {...(icon ? { icon } : {})}>
      {label}
    </Badge>
  );
}
