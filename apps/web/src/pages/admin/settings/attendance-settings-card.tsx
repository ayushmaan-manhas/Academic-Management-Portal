import { WifiOff } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
} from '../../../components/ui/index.ts';
import {
  useAttendanceSettings,
  useSaveAttendanceSettings,
} from '../../../features/attendance/attendance-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';

// The attendance switch in Settings: whether a family is emailed when their child is
// marked absent. It is saved the moment it is flipped.
export function AttendanceSettingsCard() {
  const settings = useAttendanceSettings();
  const save = useSaveAttendanceSettings();

  const flip = (emailParentOnAbsent: boolean): void => {
    save.mutate(
      { emailParentOnAbsent },
      {
        onSuccess: () =>
          toast.success(
            emailParentOnAbsent
              ? 'Families will be emailed about absences'
              : 'Families will no longer be emailed about absences',
          ),
        onError: (error) =>
          toast.error('The setting could not be saved', {
            description:
              error instanceof ApiError ? error.message : 'Check your connection and try again.',
          }),
      },
    );
  };

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Attendance</h3>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        What happens when you mark a class under Attendance.
      </p>
      <div className="mt-6">
        {settings.isPending ? (
          <SkeletonGroup label="Loading the attendance settings">
            <Skeleton className="h-14 rounded-control" />
          </SkeletonGroup>
        ) : settings.isError ? (
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The attendance settings could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void settings.refetch()}>
                Try again
              </Button>
            }
          />
        ) : (
          <Switch
            label="Email the family when a student is marked absent"
            description="Sent to the student’s and the parent’s email address, for a day marked today or yesterday. A student gets one email for an absence, not one each time you save."
            checked={settings.data.emailParentOnAbsent}
            onChange={(event) => flip(event.currentTarget.checked)}
          />
        )}
      </div>
    </Card>
  );
}
