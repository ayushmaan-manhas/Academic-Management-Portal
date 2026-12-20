import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AttendanceGroup,
  AttendanceOverview,
  AttendanceReportRow,
  AttendanceRoster,
  AttendanceSaveInput,
  AttendanceSaveResult,
  AttendanceSettings,
  AttendanceSort,
  AttendanceSummary,
} from '@study-shack/shared';
import { apiDelete, apiGet, apiGetList, apiPut } from '../../lib/api-client.ts';

// Attendance, for both portals.
export const attendanceKeys = {
  admin: ['admin', 'attendance'] as const,
  settings: ['admin', 'attendance', 'settings'] as const,
  mine: ['me', 'attendance'] as const,
};

export const REPORT_PAGE_SIZE = 20;

// ---------- Admin: marking a day ----------

export interface RosterKey {
  branchId: string;
  courseId: string;
  date: string;
}

const rosterQuery = (key: RosterKey): string =>
  new URLSearchParams({
    branchId: key.branchId,
    courseId: key.courseId,
    date: key.date,
  }).toString();

const rosterCacheKey = (key: RosterKey) =>
  [...attendanceKeys.admin, 'roster', key.branchId, key.courseId, key.date] as const;

// Who to mark on a day, and what is saved so far. `key` is null until a branch, a
// course and a day are all chosen.
export function useRoster(key: RosterKey | null) {
  return useQuery({
    queryKey: key ? rosterCacheKey(key) : [...attendanceKeys.admin, 'roster', 'none'],
    queryFn: ({ signal }) =>
      apiGet<AttendanceRoster>(`/admin/attendance/roster?${rosterQuery(key as RosterKey)}`, signal),
    enabled: key !== null,
    // The marks on screen are the teacher's own until she saves; a refetch behind her
    // back must not replace them.
    refetchOnWindowFocus: false,
  });
}

export function useSaveAttendance() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AttendanceSaveInput) =>
      apiPut<AttendanceSaveResult>('/admin/attendance', input),
    onSuccess: (saved) => {
      // Reports and every student's figures have changed; the roster itself is put
      // in place from the answer, so the screen does not flash.
      void client.invalidateQueries({
        queryKey: attendanceKeys.admin,
        predicate: (query) => query.queryKey[2] !== 'roster',
      });
      client.setQueryData(rosterCacheKey(saved.roster), saved.roster);
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useClearAttendance() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (key: RosterKey) =>
      apiDelete<AttendanceRoster>(`/admin/attendance?${rosterQuery(key)}`),
    onSuccess: (roster) => {
      void client.invalidateQueries({
        queryKey: attendanceKeys.admin,
        predicate: (query) => query.queryKey[2] !== 'roster',
      });
      client.setQueryData(rosterCacheKey(roster), roster);
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

// ---------- Admin: reports ----------

export interface ReportFilters {
  groupBy: AttendanceGroup;
  branchId: string;
  courseId: string;
  from: string;
  to: string;
  sort: AttendanceSort;
}

// The filters as the API reads them. Empty ones are left out.
export function reportQuery(filters: ReportFilters, page?: number): string {
  const params = new URLSearchParams({ groupBy: filters.groupBy, sort: filters.sort });
  if (filters.branchId) params.set('branchId', filters.branchId);
  if (filters.courseId) params.set('courseId', filters.courseId);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (page !== undefined) {
    params.set('page', String(page));
    params.set('limit', String(REPORT_PAGE_SIZE));
  }
  return params.toString();
}

export function useAttendanceReport(filters: ReportFilters, page: number, enabled = true) {
  return useQuery({
    queryKey: [...attendanceKeys.admin, 'report', filters, page],
    queryFn: ({ signal }) =>
      apiGetList<AttendanceReportRow>(
        `/admin/attendance/report?${reportQuery(filters, page)}`,
        signal,
      ),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAttendanceSummary(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: [...attendanceKeys.admin, 'summary', filters],
    queryFn: ({ signal }) =>
      apiGet<AttendanceSummary>(`/admin/attendance/summary?${reportQuery(filters)}`, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

// One student's attendance as the admin sees it: the same view the student has.
export function useStudentAttendance(studentId: string) {
  return useQuery({
    queryKey: [...attendanceKeys.admin, 'student', studentId],
    queryFn: ({ signal }) =>
      apiGet<AttendanceOverview>(`/admin/students/${studentId}/attendance`, signal),
  });
}

// ---------- Admin: settings ----------

export function useAttendanceSettings() {
  return useQuery({
    queryKey: attendanceKeys.settings,
    queryFn: ({ signal }) => apiGet<AttendanceSettings>('/admin/settings/attendance', signal),
  });
}

// The switch moves at once and goes back if the server refuses. This is an
// "optimistic update": the screen shows the result we expect before the answer arrives.
export function useSaveAttendanceSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AttendanceSettings) =>
      apiPut<AttendanceSettings>('/admin/settings/attendance', input),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: attendanceKeys.settings });
      const before = client.getQueryData<AttendanceSettings>(attendanceKeys.settings);
      client.setQueryData(attendanceKeys.settings, input);
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context?.before) client.setQueryData(attendanceKeys.settings, context.before);
    },
    onSuccess: (saved) => {
      client.setQueryData(attendanceKeys.settings, saved);
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

// ---------- The student's own attendance ----------

export function useMyAttendance() {
  return useQuery({
    queryKey: attendanceKeys.mine,
    queryFn: ({ signal }) => apiGet<AttendanceOverview>('/me/attendance', signal),
  });
}
