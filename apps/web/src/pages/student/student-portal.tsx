import {
  Bell,
  BookOpen,
  CalendarCheck2,
  CalendarClock,
  IndianRupee,
  LayoutDashboard,
  ScrollText,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useMemo } from 'react';
import type { PortalNavItem } from '../../app/layouts/portal/portal-nav.ts';
import { useAuth } from '../../features/auth/auth-store.ts';
import { SignedInPortal } from '../../features/auth/signed-in-portal.tsx';
import { useMyFeeSummary } from '../../features/fees/fee-queries.ts';

// The student portal's navigation.
// The phone's tab bar shows the first four, so the most used come first. The count of
// unread notifications beside "Notifications" is added by SignedInPortal.
const baseItems: ReadonlyArray<PortalNavItem> = [
  { to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/student/materials', label: 'Study material', icon: BookOpen },
  { to: '/student/fees', label: 'Fees', icon: IndianRupee },
  { to: '/student/attendance', label: 'Attendance', icon: CalendarCheck2 },
  { to: '/student/notifications', label: 'Notifications', shortLabel: 'Alerts', icon: Bell },
  { to: '/student/appointments', label: 'Appointments', icon: CalendarClock },
  { to: '/student/rules', label: 'Rules', icon: ScrollText },
  { to: '/student/profile', label: 'Profile', icon: UserRound },
  {
    to: '/student/account',
    label: 'Account and security',
    shortLabel: 'Account',
    icon: ShieldCheck,
  },
];

// Adds the number of fees waiting to be paid beside "Fees". It is only asked for once
// a student is signed in; before that the request would be refused.
function useStudentNav(): ReadonlyArray<PortalNavItem> {
  const { user } = useAuth();
  const summary = useMyFeeSummary(user?.role === 'student');
  const toPay = summary.data?.toPay.count ?? 0;

  return useMemo(
    () => baseItems.map((item) => (item.to === '/student/fees' ? { ...item, badge: toPay } : item)),
    [toPay],
  );
}

export function StudentPortal() {
  const navItems = useStudentNav();
  return <SignedInPortal role="student" roleLabel="Student" navItems={navItems} />;
}
