import { useQuery } from '@tanstack/react-query';
import type { AdminDashboard, StudentDashboard } from '@study-shack/shared';
import { apiGet } from '../../lib/api-client.ts';

// The two dashboards. Each is one request that brings every figure on the screen.
//
// The keys are here because the live connection uses them too
// (features/notifications/live-updates.ts): news that changes a figure fetches the
// dashboard again.
export const dashboardKeys = {
  admin: ['admin', 'dashboard'] as const,
  mine: ['me', 'dashboard'] as const,
};

// A dashboard gathers figures from every other screen, and each of those screens can
// change them. So the saved copy is shown at once and always fetched again on arrival,
// whatever its age.
const ALWAYS_FRESH = { staleTime: 0, refetchOnMount: 'always' } as const;

export function useAdminDashboard() {
  return useQuery({
    queryKey: dashboardKeys.admin,
    queryFn: ({ signal }) => apiGet<AdminDashboard>('/admin/dashboard', signal),
    ...ALWAYS_FRESH,
  });
}

export function useStudentDashboard() {
  return useQuery({
    queryKey: dashboardKeys.mine,
    queryFn: ({ signal }) => apiGet<StudentDashboard>('/me/dashboard', signal),
    ...ALWAYS_FRESH,
  });
}
