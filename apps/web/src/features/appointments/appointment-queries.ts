import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  AdminAppointment,
  AdminBranch,
  Appointment,
  AppointmentBooked,
  AppointmentBookingInput,
  AppointmentCalendarDay,
  AppointmentHours,
  AppointmentStatus,
  BranchSlots,
} from '@study-shack/shared';
import { apiGet, apiGetList, apiPatch, apiPost, apiPut } from '../../lib/api-client.ts';

// Server data for appointments: the visitor's booking flow, their manage link, a
// student's own bookings, and the admin's screens.
//
// Only types are imported from the shared package here: the admin menu uses the count
// hook below, and a value import would pull Zod into that download.

// ---------- Booking ----------

// The free times at one branch, for the whole booking window. They change as other
// people book, so the answer is only trusted for half a minute.
export function useBranchSlots(branchId: string) {
  return useQuery({
    queryKey: ['appointments', 'slots', branchId],
    queryFn: ({ signal }) => apiGet<BranchSlots>(`/branches/${branchId}/slots`, signal),
    enabled: branchId !== '',
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

// After any booking or cancellation the free slots and every list are out of date.
function refreshAppointments(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ['appointments'] });
  void client.invalidateQueries({ queryKey: ['admin', 'appointments'] });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
}

// Books a slot. A signed-in student books under their own login; everyone else books
// as a visitor.
export function useBookAppointment(asStudent: boolean) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AppointmentBookingInput) =>
      asStudent
        ? apiPost<AppointmentBooked>('/me/appointments', input)
        : apiPost<AppointmentBooked>('/appointments', input, { auth: false }),
    // Whether it worked or the slot had just gone, the list of free slots has changed.
    onSettled: () => refreshAppointments(client),
  });
}

// ---------- The manage link ----------

export function useManagedAppointment(token: string) {
  return useQuery({
    queryKey: ['appointments', 'manage', token],
    queryFn: ({ signal }) => apiGet<Appointment>(`/appointments/manage/${token}`, signal),
    // A link that is wrong will not become right by asking again.
    retry: false,
  });
}

export function useCancelManagedAppointment(token: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      apiPost<Appointment>(`/appointments/manage/${token}/cancel`, { reason }, { auth: false }),
    onSuccess: (saved) => {
      client.setQueryData(['appointments', 'manage', token], saved);
      void client.invalidateQueries({ queryKey: ['appointments', 'slots'] });
    },
  });
}

// ---------- A student's own bookings ----------

export function useMyAppointments() {
  return useQuery({
    queryKey: ['appointments', 'mine'],
    queryFn: ({ signal }) => apiGet<Appointment[]>('/me/appointments', signal),
  });
}

export function useCancelMyAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPost<Appointment>(`/me/appointments/${id}/cancel`, { reason }),
    onSuccess: () => refreshAppointments(client),
  });
}

// ---------- Admin ----------

export const APPOINTMENT_PAGE_SIZE = 20;

export interface AppointmentSearch {
  status: AppointmentStatus | 'all';
  // '' means every branch.
  branchId: string;
  // One calendar day in India, or '' for any day.
  date: string;
  page: number;
}

export function useAdminAppointments(search: AppointmentSearch) {
  return useQuery({
    queryKey: ['admin', 'appointments', 'list', search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(APPOINTMENT_PAGE_SIZE),
      });
      if (search.status !== 'all') query.set('status', search.status);
      if (search.branchId) query.set('branchId', search.branchId);
      if (search.date) {
        query.set('from', search.date);
        query.set('to', search.date);
      }
      // Bookings still to come read best soonest first; finished ones, latest first.
      const upcoming = search.status === 'pending' || search.status === 'confirmed';
      query.set('order', upcoming || search.date ? 'asc' : 'desc');
      return apiGetList<AdminAppointment>(`/admin/appointments?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

// How many bookings are waiting to be confirmed, for the count beside "Appointments"
// in the menu. It asks for one and reads the total, and checks again every minute.
export function usePendingAppointmentCount(enabled: boolean): number {
  const query = useQuery({
    enabled,
    queryKey: ['admin', 'appointments', 'pending-count'],
    queryFn: async ({ signal }) =>
      (await apiGetList<AdminAppointment>('/admin/appointments?status=pending&limit=1', signal))
        .meta.total,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  return query.data ?? 0;
}

export function useAppointmentCalendar(from: string, to: string, branchId: string) {
  return useQuery({
    queryKey: ['admin', 'appointments', 'calendar', { from, to, branchId }],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ from, to });
      if (branchId) query.set('branchId', branchId);
      return apiGet<AppointmentCalendarDay[]>(
        `/admin/appointments/calendar?${query.toString()}`,
        signal,
      );
    },
    placeholderData: keepPreviousData,
  });
}

export type AppointmentAction =
  | { kind: 'confirm' | 'complete' | 'no-show' }
  | { kind: 'cancel'; reason: string }
  | { kind: 'note'; adminNote: string };

// Every change the admin can make to one booking.
export function useAppointmentAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: AppointmentAction) => {
      if (action.kind === 'note') {
        return apiPatch<AdminAppointment>(`/admin/appointments/${id}`, {
          adminNote: action.adminNote,
        });
      }
      return apiPost<AdminAppointment>(
        `/admin/appointments/${id}/${action.kind}`,
        action.kind === 'cancel' ? { reason: action.reason } : {},
      );
    },
    onSuccess: () => refreshAppointments(client),
  });
}

// Saves when the teacher takes meetings at a branch.
export function useSaveAppointmentHours(branchId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AppointmentHours) =>
      apiPut<AdminBranch>(`/admin/branches/${branchId}/appointment-hours`, input),
    onSuccess: (saved) => {
      client.setQueryData(['admin', 'branches', 'detail', saved.id], saved);
      void client.invalidateQueries({ queryKey: ['admin', 'branches', 'list'] });
      refreshAppointments(client);
    },
  });
}
