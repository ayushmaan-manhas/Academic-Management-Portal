import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, UserRoundPlus } from 'lucide-react';
import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import {
  adminStudentCreateSchema,
  type AdminStudentCreateFormValues,
  type AdminStudentCreateInput,
  type CreatedStudent,
} from '@study-shack/shared';
import { Button, ButtonLink, Card, Input, Notice, Switch } from '../../../components/ui/index.ts';
import {
  ADDRESS_FIELDS,
  emptyStudentValues,
  PARENT_FIELDS,
  STUDENT_FIELDS,
} from '../../../features/students/student-fields.tsx';
import { useCreateStudent } from '../../../features/students/student-queries.ts';
import { applyFieldErrors } from '../../../lib/api-client.ts';
import { StudentDetailsCards } from './student-details-cards.tsx';
import { TemporaryPasswordDialog } from './temporary-password-dialog.tsx';

const FIELDS = [...STUDENT_FIELDS, ...PARENT_FIELDS, ...ADDRESS_FIELDS, 'username'] as const;

// "Add a student" (/admin/students/new). The student is active straight away, with a
// temporary password that they must replace the first time they sign in.
export function AdminStudentFormPage() {
  const navigate = useNavigate();
  const create = useCreateStudent();
  const [problem, setProblem] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedStudent | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<AdminStudentCreateFormValues, unknown, AdminStudentCreateInput>({
    resolver: zodResolver(adminStudentCreateSchema),
    defaultValues: { ...emptyStudentValues(), username: '', emailPassword: false },
  });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = form;

  const onSubmit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        setCreated(await create.mutateAsync(values));
        setShowPassword(true);
      } catch (error) {
        setProblem(applyFieldErrors(error, FIELDS, (field, issue) => setError(field, issue)));
      }
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  const openStudent = (): void => {
    setShowPassword(false);
    if (created) void navigate(`/admin/students/${created.student.id}`, { replace: true });
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <Link
        to="/admin/students"
        className="inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
        All students
      </Link>
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Add a student</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          For a family that registers with you in person. The student can sign in at once; their
          courses and fees are given on the next screen.
        </p>
      </header>

      <FormProvider {...form}>
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-6">
          {problem ? (
            <Notice tone="danger" title="The student was not added">
              {problem}
            </Notice>
          ) : null}

          <StudentDetailsCards />

          <Card>
            <h3 className="font-display text-heading font-medium text-ink">Login</h3>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              You choose the username. The temporary password is made for you and shown once, after
              you save.
            </p>
            <div className="mt-5 grid gap-5">
              <Input
                label="Username"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                hint="Small letters, numbers, dots and underscores, such as meera.sharma"
                error={errors.username?.message}
                className="max-w-md"
                {...register('username')}
              />
              <Switch
                label="Also email the username and temporary password"
                description="To the student’s and the parent’s address, if you entered them above."
                {...register('emailPassword')}
              />
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              size="lg"
              loading={isSubmitting}
              leftIcon={<UserRoundPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Add student
            </Button>
            <ButtonLink to="/admin/students" variant="ghost" size="lg">
              Cancel
            </ButtonLink>
          </div>
        </form>
      </FormProvider>

      <TemporaryPasswordDialog
        open={showPassword}
        onClose={openStudent}
        title={created ? `${created.student.name} is added` : 'Student added'}
        username={created?.student.username ?? ''}
        result={created}
      />
    </div>
  );
}
