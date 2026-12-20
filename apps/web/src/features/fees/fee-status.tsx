import {
  AlarmClock,
  Ban,
  CircleCheck,
  CircleX,
  Hourglass,
  IndianRupee,
  type LucideIcon,
} from 'lucide-react';
import {
  FEE_DUE_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  type FeeDueStatus,
  type PaymentStatus,
} from '@study-shack/shared';
import { Badge, type BadgeTone } from '../../components/ui/index.ts';

const DUE_STYLES: Record<FeeDueStatus, { tone: BadgeTone; icon: LucideIcon }> = {
  pending: { tone: 'info', icon: IndianRupee },
  submitted: { tone: 'brand', icon: Hourglass },
  paid: { tone: 'success', icon: CircleCheck },
  cancelled: { tone: 'neutral', icon: Ban },
};

// Where a fee stands, as words with an icon (never colour alone). A fee that is still
// to pay after its due date says "Overdue" instead.
export function FeeDueStatusBadge({
  status,
  overdue = false,
}: {
  status: FeeDueStatus;
  overdue?: boolean;
}) {
  if (status === 'pending' && overdue) {
    return (
      <Badge tone="danger" icon={AlarmClock}>
        Overdue
      </Badge>
    );
  }
  const { tone, icon } = DUE_STYLES[status];
  return (
    <Badge tone={tone} icon={icon}>
      {FEE_DUE_STATUS_LABELS[status]}
    </Badge>
  );
}

const PAYMENT_STYLES: Record<PaymentStatus, { tone: BadgeTone; icon: LucideIcon }> = {
  submitted: { tone: 'brand', icon: Hourglass },
  verified: { tone: 'success', icon: CircleCheck },
  rejected: { tone: 'danger', icon: CircleX },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { tone, icon } = PAYMENT_STYLES[status];
  return (
    <Badge tone={tone} icon={icon}>
      {PAYMENT_STATUS_LABELS[status]}
    </Badge>
  );
}
