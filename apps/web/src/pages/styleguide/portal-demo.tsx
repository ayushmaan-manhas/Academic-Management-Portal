import {
  ArrowLeft,
  Bell,
  BookOpen,
  CalendarCheck,
  Hammer,
  LayoutDashboard,
  ScrollText,
  User,
  Wallet,
} from 'lucide-react';
import { useParams } from 'react-router';
import type { PortalNavItem } from '../../app/layouts/portal/portal-nav.ts';
import { PortalLayout } from '../../app/layouts/portal/portal-layout.tsx';
import { Badge, ButtonLink, Card, EmptyState } from '../../components/ui/index.ts';
import { formatInrWhole } from '../../lib/format.ts';
import { Counter } from '../../motion/counter.tsx';

const BASE = '/styleguide/portal';

// Sample navigation, shaped like the student portal's. All of it is made-up demo data.
const navItems: ReadonlyArray<PortalNavItem> = [
  { to: BASE, label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: `${BASE}/attendance`, label: 'Attendance', icon: CalendarCheck },
  { to: `${BASE}/material`, label: 'Study material', icon: BookOpen },
  { to: `${BASE}/fees`, label: 'Fees', icon: Wallet, badge: 1 },
  { to: `${BASE}/notifications`, label: 'Notifications', icon: Bell, badge: 3 },
  { to: `${BASE}/rules`, label: 'Rules', icon: ScrollText },
  { to: `${BASE}/profile`, label: 'Profile', icon: User },
];

// The portal shell with sample content. Development only (see router.tsx).
export default function PortalDemo() {
  return (
    <PortalLayout
      navItems={navItems}
      user={{ name: 'Riya Sharma', role: 'Student (demo)' }}
      unreadCount={3}
    />
  );
}

export function PortalDemoDashboard() {
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-ink-muted">
          Sample data. Press{' '}
          <kbd className="rounded-md border border-line px-1.5 py-0.5 text-xs">Ctrl K</kbd> for the
          command palette, and collapse the sidebar from its last button.
        </p>
        <ButtonLink
          to="/styleguide"
          variant="secondary"
          size="sm"
          leftIcon={<ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Back to the styleguide
        </ButtonLink>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Card spotlight>
          <p className="text-sm text-ink-muted">Attendance this month</p>
          <p className="mt-2 font-display text-title font-semibold text-ink">
            <Counter to={96} format={(value) => `${value}%`} />
          </p>
          <Badge tone="success" className="mt-3">
            On track
          </Badge>
        </Card>
        <Card spotlight>
          <p className="text-sm text-ink-muted">Fees due</p>
          <p className="mt-2 font-display text-title font-semibold text-ink">
            <Counter to={250000} format={formatInrWhole} />
          </p>
          <Badge tone="warning" className="mt-3">
            Due in 3 days
          </Badge>
        </Card>
        <Card spotlight>
          <p className="text-sm text-ink-muted">Present streak</p>
          <p className="mt-2 font-display text-title font-semibold text-ink">
            <Counter to={12} format={(value) => `${value} days`} />
          </p>
          <Badge tone="brand" className="mt-3">
            Personal best
          </Badge>
        </Card>
        <Card spotlight>
          <p className="text-sm text-ink-muted">New study material</p>
          <p className="mt-2 font-display text-title font-semibold text-ink">
            <Counter to={4} />
          </p>
          <Badge tone="info" className="mt-3">
            This week
          </Badge>
        </Card>
      </div>
    </div>
  );
}

export function PortalDemoSection() {
  const { section } = useParams();
  const item = navItems.find((entry) => entry.to === `${BASE}/${section ?? ''}`);

  return (
    <Card padded={false}>
      <EmptyState
        icon={Hammer}
        title={`${item?.label ?? 'This page'} isn't built yet`}
        description="This is the portal shell demo. The real page arrives in a later phase."
        action={
          <ButtonLink to={BASE} variant="secondary" size="sm">
            Back to the dashboard
          </ButtonLink>
        }
      />
    </Card>
  );
}
