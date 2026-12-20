import { zodResolver } from '@hookform/resolvers/zod';
import { Ban, KeyRound, RotateCcw, Save } from 'lucide-react';
import { useId, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import {
  adminStudentUpdateSchema,
  type AdminStudent,
  type AdminStudentUpdateFormValues,
  type AdminStudentUpdateInput,
  type TemporaryPassword,
} from '@study-shack/shared';
import { Button, Card, Dialog, Notice, Switch, toast } from '../../../components/ui/index.ts';
import {
  ADDRESS_FIELDS,
  PARENT_FIELDS,
  STUDENT_FIELDS,
  valuesFromStudent,
} from '../../../features/students/student-fields.tsx';
import {
  useResetStudentPassword,
  useSetEnrollments,
  useSetStudentDisabled,
  useUpdateStudent,
} from '../../../features/students/student-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { formatDate, formatDateTime } from '../../../lib/dates.ts';
import { formatInr } from '../../../lib/format.ts';
import { EnrollmentForm } from './enrollment-form.tsx';
import { StudentDetailsCards } from './student-details-cards.tsx';
import { TemporaryPasswordDialog } from './temporary-password-dialog.tsx';

const DETAIL_FIELDS = [...STUDENT_FIELDS, ...PARENT_FIELDS, ...ADDRESS_FIELDS] as const;

// The student's details as a form. Saving sends the whole form again.
export function StudentDetailsForm({ student }: { student: AdminStudent }) {
  const update = useUpdateStudent(student.id);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<AdminStudentUpdateFormValues, unknown, AdminStudentUpdateInput>({
    resolver: zodResolver(adminStudentUpdateSchema),
    defaultValues: valuesFromStudent(student),
  });
  const {
    handleSubmit,
    setError,
    reset,
    formState: { isSubmitting, isDirty },
  } = form;

  const onSubmit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        const saved = await update.mutateAsync(values);
        reset(valuesFromStudent(saved));
        toast.success('Details saved');
      } catch (error) {
        setProblem(
          applyFieldErrors(error, DETAIL_FIELDS, (field, issue) => setError(field, issue)),
        );
      }
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  return (
    <FormProvider {...form}>
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-6">
        {problem ? (
          <Notice tone="danger" title="The details were not saved">
            {problem}
          </Notice>
        ) : null}
        <StudentDetailsCards />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            size="lg"
            loading={isSubmitting}
            leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Save details
          </Button>
          {isDirty ? (
            <p role="status" className="text-sm text-ink-muted">
              You have changes that are not saved yet.
            </p>
          ) : null}
        </div>
      </form>
    </FormProvider>
  );
}

// The student's current courses with their monthly fees, and the courses they have left.
export function StudentCoursesCard({ student }: { student: AdminStudent }) {
  const save = useSetEnrollments(student.id);
  const formId = useId();
  const current = student.enrollments.filter((item) => item.isActive);
  const past = student.enrollments.filter((item) => !item.isActive);

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Courses and fees</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        The student sees the study material of these courses. Each fee is what that course costs
        this student each month. Taking a course off the list ends it today and keeps its history.
      </p>
      <div className="mt-5">
        <EnrollmentForm
          id={formId}
          branchId={student.branch.id}
          current={current}
          problemTitle="The courses were not saved"
          onSubmit={async (choices) => {
            await save.mutateAsync(choices);
            toast.success('Courses and fees saved');
          }}
        >
          {({ isDirty, isSubmitting }) => (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                loading={isSubmitting}
                leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
              >
                Save courses
              </Button>
              {isDirty ? (
                <p role="status" className="text-sm text-ink-muted">
                  You have changes that are not saved yet.
                </p>
              ) : null}
            </div>
          )}
        </EnrollmentForm>
      </div>

      {past.length > 0 ? (
        <div className="mt-6 border-t border-line pt-5">
          <h4 className="font-medium text-ink">Past courses</h4>
          <ul className="mt-3 grid gap-2">
            {past.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm"
              >
                <span className="text-ink">{item.courseName}</span>
                <span className="text-ink-muted">
                  {formatDate(item.startDate)} to {item.endDate ? formatDate(item.endDate) : ''} ·{' '}
                  {formatInr(item.monthlyFee)} a month
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

// The login: reset the password, and turn the account off or on.
export function StudentAccountCard({ student }: { student: AdminStudent }) {
  const reset = useResetStudentPassword(student.id);
  const setDisabled = useSetStudentDisabled(student.id);
  const [confirming, setConfirming] = useState<'reset' | 'disable' | null>(null);
  const [emailIt, setEmailIt] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<TemporaryPassword | null>(null);
  const [showResult, setShowResult] = useState(false);

  const disabled = student.status === 'disabled';
  const hasEmail = Boolean(student.email ?? student.parent.email);
  const say = (error: unknown): void =>
    setProblem(error instanceof ApiError ? error.message : 'That did not work. Try again.');

  const open = (what: 'reset' | 'disable'): void => {
    setProblem(null);
    setEmailIt(false);
    setConfirming(what);
  };

  const confirmReset = (): void => {
    reset.mutate(emailIt && hasEmail, {
      onSuccess: (made) => {
        setConfirming(null);
        setResult(made);
        setShowResult(true);
      },
      onError: say,
    });
  };

  const change = (turnOff: boolean): void => {
    setProblem(null);
    setDisabled.mutate(turnOff, {
      onSuccess: () => {
        setConfirming(null);
        toast.success(
          turnOff ? `${student.name}'s account is turned off` : `${student.name} can sign in again`,
        );
      },
      onError: say,
    });
  };

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Login</h3>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-ink-muted">Username</dt>
          <dd className="font-medium text-ink">{student.username}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Last signed in</dt>
          <dd className="text-ink">
            {student.lastLoginAt ? formatDateTime(student.lastLoginAt) : 'Not yet'}
          </dd>
        </div>
      </dl>
      {student.mustChangePassword ? (
        <Notice tone="info" className="mt-4">
          {student.name} has a temporary password, and must choose a new one at the next sign-in.
        </Notice>
      ) : null}
      {problem && confirming === null ? (
        <Notice tone="danger" className="mt-4">
          {problem}
        </Notice>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-3">
        <Button
          variant="secondary"
          onClick={() => open('reset')}
          leftIcon={<KeyRound aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Reset password
        </Button>
        {disabled ? (
          <Button
            variant="secondary"
            loading={setDisabled.isPending}
            onClick={() => change(false)}
            leftIcon={<RotateCcw aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Turn the account back on
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={() => open('disable')}
            leftIcon={<Ban aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Disable account
          </Button>
        )}
      </div>

      <Dialog
        open={confirming === 'reset'}
        onClose={() => setConfirming(null)}
        title={`Reset ${student.name}'s password?`}
        description="Their current password stops working and every device is signed out. You get a temporary password to pass on."
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button loading={reset.isPending} onClick={confirmReset}>
              Reset password
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {problem ? <Notice tone="danger">{problem}</Notice> : null}
          <Switch
            label="Also email it to the family"
            description={
              hasEmail
                ? 'To the student’s and the parent’s address.'
                : 'There is no email address on this record.'
            }
            checked={emailIt && hasEmail}
            disabled={!hasEmail}
            onChange={(event) => setEmailIt(event.currentTarget.checked)}
          />
        </div>
      </Dialog>

      <Dialog
        open={confirming === 'disable'}
        onClose={() => setConfirming(null)}
        title={`Disable ${student.name}'s account?`}
        description="They are signed out and cannot sign in. Their records, courses and fees are all kept, and you can turn the account back on at any time."
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setConfirming(null)}>
              Keep it on
            </Button>
            <Button variant="danger" loading={setDisabled.isPending} onClick={() => change(true)}>
              Disable account
            </Button>
          </>
        }
      >
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
      </Dialog>

      <TemporaryPasswordDialog
        open={showResult}
        onClose={() => setShowResult(false)}
        title="The new temporary password"
        username={student.username}
        result={result}
      />
    </Card>
  );
}
