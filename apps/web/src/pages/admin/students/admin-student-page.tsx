import { ArrowLeft, CircleCheck, CircleX, UserRoundX, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { AdminStudent } from '@study-shack/shared';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Notice,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import { PhotoControl } from '../../../features/students/student-photo.tsx';
import {
  useAdminStudent,
  useRemoveStudentPhoto,
  useSetStudentPhoto,
} from '../../../features/students/student-queries.ts';
import { StudentStatusBadge } from '../../../features/students/student-status.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';
import { ApproveDialog, RejectDialog } from './decision-dialogs.tsx';
import { StudentAttendanceCard } from './student-attendance-card.tsx';
import { StudentFeesCard } from './student-fees-card.tsx';
import { StudentAccountCard, StudentCoursesCard, StudentDetailsForm } from './student-sections.tsx';

const backLinkClasses =
  'inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink';

// A registration goes back to the queue; a student goes back to the list.
function BackLink({ student }: { student?: AdminStudent }) {
  const isRegistration = student?.status === 'pending' || student?.status === 'rejected';
  return (
    <Link
      to={isRegistration ? '/admin/registrations' : '/admin/students'}
      className={backLinkClasses}
    >
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
      {isRegistration ? 'All registrations' : 'All students'}
    </Link>
  );
}

// Who the student is, at a glance, with their photo.
function StudentHeader({ student }: { student: AdminStudent }) {
  const setPhoto = useSetStudentPhoto(student.id);
  const removePhoto = useRemoveStudentPhoto(student.id);

  return (
    <Card>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-title font-semibold break-words text-ink">
            {student.name}
          </h2>
          <StudentStatusBadge status={student.status} />
          {student.admissionNo ? (
            <Badge tone="brand" icon={null}>
              {student.admissionNo}
            </Badge>
          ) : null}
        </div>
        <p className="text-ink-muted">
          {student.board}, class {student.classLevel} · {student.branch.name}, {student.branch.city}{' '}
          · registered {formatDateTime(student.registeredAt)}
          {student.approvedAt ? ` · approved ${formatDateTime(student.approvedAt)}` : ''}
        </p>
        <PhotoControl
          photo={student.photo}
          name={student.name}
          onPick={(file) => setPhoto.mutateAsync(file)}
          onRemove={() => removePhoto.mutateAsync()}
        />
      </div>
    </Card>
  );
}

// The admin's answer to a registration: approve it, or reject it with a reason.
function Decision({ student }: { student: AdminStudent }) {
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const rejected = student.status === 'rejected';

  return (
    <>
      {rejected ? (
        <Notice
          tone="warning"
          title="You rejected this registration"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDialog('approve')}
              leftIcon={<CircleCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Approve it after all
            </Button>
          }
        >
          The reason sent to the family: {student.rejectReason ?? 'none was recorded'}
        </Notice>
      ) : (
        <Card>
          <h3 className="font-display text-heading font-medium text-ink">
            This registration is waiting for your answer
          </h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
            Read the details below, and correct anything first if you need to. The family gets an
            email with your answer, and {student.name} can sign in only once approved.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              onClick={() => setDialog('approve')}
              leftIcon={<CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Approve
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDialog('reject')}
              leftIcon={<CircleX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Reject
            </Button>
          </div>
        </Card>
      )}
      <ApproveDialog
        student={student}
        open={dialog === 'approve'}
        onClose={() => setDialog(null)}
      />
      <RejectDialog student={student} open={dialog === 'reject'} onClose={() => setDialog(null)} />
    </>
  );
}

// One student (/admin/students/:id). A registration that has not been approved opens
// here too, with the approve and reject buttons in place of the courses and the login.
export function AdminStudentPage() {
  const { id } = useParams();
  const query = useAdminStudent(id);

  if (query.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <SkeletonGroup label="Loading the student" className="grid gap-6">
          <Skeleton className="h-44 rounded-card" />
          <Skeleton className="h-56 rounded-card" />
          <Skeleton className="h-80 rounded-card" />
        </SkeletonGroup>
      </div>
    );
  }

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <Card padded={false}>
          <EmptyState
            tone={missing ? 'neutral' : 'danger'}
            icon={missing ? UserRoundX : WifiOff}
            title={missing ? 'This student was not found' : 'This student could not load'}
            description={
              missing
                ? 'The address may be wrong. Look for them in the list.'
                : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/admin/students">All students</ButtonLink>
              ) : (
                <Button variant="secondary" onClick={() => void query.refetch()}>
                  Try again
                </Button>
              )
            }
          />
        </Card>
      </div>
    );
  }

  const student = query.data;
  const isStudent = student.status === 'active' || student.status === 'disabled';

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <BackLink student={student} />
      <StudentHeader student={student} />
      {isStudent ? (
        <>
          <StudentCoursesCard key={`courses-${student.id}`} student={student} />
          <StudentFeesCard key={`fees-${student.id}`} student={student} />
          <StudentAttendanceCard key={`attendance-${student.id}`} student={student} />
          <StudentAccountCard student={student} />
        </>
      ) : (
        <Decision student={student} />
      )}
      {/* The key rebuilds the form when a different student is opened. */}
      <StudentDetailsForm key={student.id} student={student} />
    </div>
  );
}
