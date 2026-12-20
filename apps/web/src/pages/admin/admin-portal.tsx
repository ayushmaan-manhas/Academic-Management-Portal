import {
  Bell,
  BookOpen,
  Building2,
  CalendarCheck2,
  CalendarClock,
  ClipboardList,
  GraduationCap,
  Inbox,
  IndianRupee,
  LayoutDashboard,
  ScrollText,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useMemo } from 'react';
import type { PortalNavItem } from '../../app/layouts/portal/portal-nav.ts';
import { usePendingAppointmentCount } from '../../features/appointments/appointment-queries.ts';
import { useAuth } from '../../features/auth/auth-store.ts';
import { SignedInPortal } from '../../features/auth/signed-in-portal.tsx';
import { useNewMessageCount } from '../../features/contact/contact-queries.ts';
import { useWaitingPaymentCount } from '../../features/fees/fee-queries.ts';
import { usePendingRegistrationCount } from '../../features/students/student-queries.ts';

// The admin portal's navigation. Each later phase adds its screens here. The count of unread notifications beside
// "Notifications" is added by SignedInPortal.
const baseItems: ReadonlyArray<PortalNavItem> = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/registrations', label: 'Registrations', icon: ClipboardList },
  { to: '/admin/students', label: 'Students', icon: GraduationCap },
  { to: '/admin/courses', label: 'Courses', icon: BookOpen },
  { to: '/admin/attendance', label: 'Attendance', icon: CalendarCheck2 },
  { to: '/admin/fees', label: 'Fees', icon: IndianRupee },
  { to: '/admin/branches', label: 'Branches', icon: Building2 },
  { to: '/admin/appointments', label: 'Appointments', icon: CalendarClock },
  { to: '/admin/messages', label: 'Messages', icon: Inbox },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/rules', label: 'Rules', icon: ScrollText },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
  { to: '/admin/account', label: 'Account and security', icon: ShieldCheck },
];

// Adds the number of new messages beside "Messages", of bookings waiting to be confirmed
// beside "Appointments", of registrations waiting beside "Registrations", and of payments
// waiting to be verified beside "Fees". The counts are only asked for once an admin is
// signed in; before that the requests would be refused.
function useAdminNav(): ReadonlyArray<PortalNavItem> {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const newMessages = useNewMessageCount(isAdmin);
  const waiting = usePendingAppointmentCount(isAdmin);
  const registrations = usePendingRegistrationCount(isAdmin);
  const payments = useWaitingPaymentCount(isAdmin);

  return useMemo(
    () =>
      baseItems.map((item) => {
        if (item.to === '/admin/messages') return { ...item, badge: newMessages };
        if (item.to === '/admin/appointments') return { ...item, badge: waiting };
        if (item.to === '/admin/registrations') return { ...item, badge: registrations };
        if (item.to === '/admin/fees') return { ...item, badge: payments };
        return item;
      }),
    [newMessages, waiting, registrations, payments],
  );
}

export function AdminPortal() {
  const navItems = useAdminNav();
  return <SignedInPortal role="admin" roleLabel="Admin" navItems={navItems} />;
}
