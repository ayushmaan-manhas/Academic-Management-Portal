import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import {
  enrollmentsInputSchema,
  MAX_ENROLLMENTS,
  type EnrollmentsFormValues,
  type EnrollmentsInput,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  MoneyInput,
  Notice,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import { Combobox, type ComboboxOption } from '../../../components/ui/combobox.tsx';
import {
  useCourseChoices,
  type EnrollmentChoice,
} from '../../../features/students/student-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatInr } from '../../../lib/format.ts';

interface EnrollmentFormProps {
  // The <form>'s id, so a button outside it (a dialog's footer) can submit it.
  id: string;
  // The student's branch: its courses are listed first.
  branchId: string;
  // The courses the student is in now.
  current: ReadonlyArray<EnrollmentChoice & { courseName: string }>;
  // Saves the list. A refusal from the server is shown on the row it names.
  onSubmit: (choices: EnrollmentChoice[]) => Promise<void>;
  // What to say above the server's message when saving fails.
  problemTitle: string;
  // Buttons under the rows. Gets "has unsaved changes" to show beside them.
  children?: (state: { isDirty: boolean; isSubmitting: boolean }) => ReactNode;
}

// An empty row fails the id check, whose own message ("This id is not valid") would
// mean nothing here. The server's messages are shown as they are.
function courseError(error: { type?: unknown; message?: string } | undefined): string | undefined {
  if (!error) return undefined;
  return error.type === 'server' && error.message ? error.message : 'Choose a course.';
}

// The row a server error such as "enrollments.1.courseId" belongs to.
const ROW_ERROR = /^enrollments\.(\d+)\.(courseId|monthlyFee)$/;

// A student's courses and what each costs a month. The list is saved as a whole: a
// course taken off the list is ended (its history is kept), a new one starts today.
export function EnrollmentForm({
  id,
  branchId,
  current,
  onSubmit,
  problemTitle,
  children,
}: EnrollmentFormProps) {
  const courses = useCourseChoices();
  const [problem, setProblem] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<EnrollmentsFormValues, unknown, EnrollmentsInput>({
    resolver: zodResolver(enrollmentsInputSchema),
    defaultValues: {
      enrollments: current.map(({ courseId, monthlyFee }) => ({ courseId, monthlyFee })),
    },
  });
  // A "field array": a list of rows that can grow and shrink inside one form.
  const { fields, append, remove } = useFieldArray({ control, name: 'enrollments' });
  const rows = useWatch({ control, name: 'enrollments' }) ?? [];

  if (courses.isPending) {
    return (
      <SkeletonGroup label="Loading the courses" className="grid gap-3">
        <Skeleton className="h-14 rounded-control" />
        <Skeleton className="h-14 rounded-control" />
      </SkeletonGroup>
    );
  }
  if (courses.isError) {
    return (
      <Notice
        tone="danger"
        title="The courses could not load"
        action={
          <Button variant="secondary" size="sm" onClick={() => void courses.refetch()}>
            Try again
          </Button>
        }
      >
        Check your connection and try again.
      </Notice>
    );
  }

  // Courses taught at the student's branch come first.
  const options: ComboboxOption[] = [...courses.data]
    .sort(
      (a, b) =>
        Number(b.branches.some((branch) => branch.id === branchId)) -
        Number(a.branches.some((branch) => branch.id === branchId)),
    )
    .map((course) => ({
      value: course.id,
      label: course.branches.some((branch) => branch.id === branchId)
        ? course.name
        : `${course.name} (not taught at this branch)`,
      keywords: [course.board, course.subject, `class ${course.classLevel}`],
    }));
  // A course the student is already in stays in the list even after it is archived.
  for (const enrollment of current) {
    if (!options.some((option) => option.value === enrollment.courseId)) {
      options.push({ value: enrollment.courseId, label: `${enrollment.courseName} (archived)` });
    }
  }

  // Each row offers every course that no other row has taken.
  const optionsFor = (index: number): ComboboxOption[] => {
    const taken = new Set(rows.filter((_, at) => at !== index).map((row) => row.courseId));
    return options.filter((option) => !taken.has(option.value));
  };

  const total = rows.reduce(
    (sum, row) => sum + (typeof row.monthlyFee === 'number' ? row.monthlyFee : 0),
    0,
  );

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await onSubmit(values.enrollments);
      reset({ enrollments: values.enrollments });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setProblem('Something went wrong. Please try again.');
        return;
      }
      let placed = false;
      for (const [path, messages] of Object.entries(error.fields ?? {})) {
        const match = ROW_ERROR.exec(path);
        if (!match || !messages[0]) continue;
        setError(`enrollments.${Number(match[1])}.${match[2] as 'courseId' | 'monthlyFee'}`, {
          type: 'server',
          message: messages[0],
        });
        placed = true;
      }
      if (!placed) setProblem(error.message);
    }
  });

  return (
    <form
      id={id}
      onSubmit={(event) => {
        // A dialog's form sits inside the page's own tree; keep the submit to this form.
        event.stopPropagation();
        void submit(event);
      }}
      noValidate
      className="grid gap-4"
    >
      {problem ? (
        <Notice tone="danger" title={problemTitle}>
          {problem}
        </Notice>
      ) : null}

      {options.length === 0 ? (
        <Notice
          tone="info"
          title="There are no courses yet"
          action={
            <ButtonLink to="/admin/courses/new" variant="secondary" size="sm">
              Add a course
            </ButtonLink>
          }
        >
          Add a course first; then it can be given to students.
        </Notice>
      ) : null}

      {fields.length === 0 && options.length > 0 ? (
        <p className="rounded-control border border-dashed border-line px-4 py-5 text-sm text-ink-muted">
          No courses yet. Add the first one below.
        </p>
      ) : null}

      <ul className="grid gap-3">
        {fields.map((field, index) => (
          <li
            key={field.id}
            className="grid gap-3 rounded-control border border-line bg-surface-sunken/50 p-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-start"
          >
            <Controller
              control={control}
              name={`enrollments.${index}.courseId`}
              render={({ field: input }) => (
                <Combobox
                  label={`Course ${index + 1}`}
                  value={input.value ?? ''}
                  onChange={input.onChange}
                  options={optionsFor(index)}
                  emptyText="No course matches"
                  error={courseError(errors.enrollments?.[index]?.courseId)}
                />
              )}
            />
            <Controller
              control={control}
              name={`enrollments.${index}.monthlyFee`}
              render={({ field: input }) => (
                <MoneyInput
                  label="Monthly fee"
                  value={typeof input.value === 'number' ? input.value : null}
                  onChange={input.onChange}
                  error={errors.enrollments?.[index]?.monthlyFee?.message}
                />
              )}
            />
            <Button
              variant="ghost"
              className="h-14 px-4"
              aria-label={`Remove course ${index + 1}`}
              onClick={() => remove(index)}
            >
              <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={fields.length >= MAX_ENROLLMENTS || fields.length >= options.length}
          // The fee starts empty: a fee nobody typed must not be saved by accident.
          onClick={() => append({ courseId: '', monthlyFee: null as unknown as number })}
          leftIcon={<Plus aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Add a course
        </Button>
        <p className="text-sm text-ink-muted">
          Each month: <span className="font-medium text-ink tabular-nums">{formatInr(total)}</span>
        </p>
      </div>

      {children ? children({ isDirty, isSubmitting }) : null}
    </form>
  );
}
