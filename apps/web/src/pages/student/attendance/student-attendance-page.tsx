import { AttendanceOverview } from '../../../features/attendance/attendance-overview.tsx';
import { useMyAttendance } from '../../../features/attendance/attendance-queries.ts';

// The student's own attendance. The server takes the student from the login, so this
// page never names one.
export function StudentAttendancePage() {
  const attendance = useMyAttendance();

  return (
    <div className="grid gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Attendance</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          How often you were in class: the last 30 days, each month, each course and every day the
          teacher has marked.
        </p>
      </header>
      <AttendanceOverview
        overview={attendance.data}
        isLoading={attendance.isPending}
        error={attendance.error}
        onRetry={() => void attendance.refetch()}
        subject="you"
      />
    </div>
  );
}
