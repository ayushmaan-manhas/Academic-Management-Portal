import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, ArchiveRestore, ArrowLeft, BookX, Save, Trash2, WifiOff } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import {
  buildCourseName,
  CLASS_LEVELS,
  courseInputSchema,
  SUGGESTED_BOARDS,
  type AdminCourse,
  type ClassLevel,
  type CourseFormValues,
  type CourseInput,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  Checkbox,
  Dialog,
  EmptyState,
  Input,
  Notice,
  Select,
  Skeleton,
  SkeletonGroup,
  Textarea,
  toast,
  type SelectOption,
} from '../../../components/ui/index.ts';
import {
  useAdminCourse,
  useBranchChoices,
  useCreateCourse,
  useDeleteCourse,
  useSetCourseArchived,
  useUpdateCourse,
} from '../../../features/courses/course-queries.ts';
import { CourseStatusBadge } from '../../../features/courses/course-status.tsx';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { cn } from '../../../lib/cn.ts';

const FIELDS = ['board', 'classLevel', 'subject', 'description', 'branchIds'] as const;

const CLASS_OPTIONS: ReadonlyArray<SelectOption<ClassLevel>> = CLASS_LEVELS.map((level) => ({
  value: level,
  label: `Class ${level}`,
}));

const backLinkClasses =
  'inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink';

function BackLink({ course }: { course?: AdminCourse | undefined }) {
  return (
    <Link
      to={course ? `/admin/courses/${course.id}` : '/admin/courses'}
      className={backLinkClasses}
    >
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
      {course ? course.name : 'All courses'}
    </Link>
  );
}

function valuesFrom(course: AdminCourse | undefined): Partial<CourseFormValues> {
  if (!course) return { board: '', subject: '', description: '', branchIds: [] };
  return {
    board: course.board,
    // A saved class is always one of the twelve.
    classLevel: course.classLevel as ClassLevel,
    subject: course.subject,
    description: course.description,
    branchIds: course.branches.map((branch) => branch.id),
  };
}

// Where the course is taught: a tick box for every branch.
function BranchChoices({
  value,
  onChange,
  error,
}: {
  value: ReadonlyArray<string>;
  onChange: (next: string[]) => void;
  error: string | undefined;
}) {
  const branches = useBranchChoices();

  if (branches.isPending) {
    return (
      <SkeletonGroup label="Loading the branches" className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </SkeletonGroup>
    );
  }
  if (branches.isError) {
    return (
      <Notice
        tone="danger"
        title="The branches could not load"
        action={
          <Button variant="secondary" size="sm" onClick={() => void branches.refetch()}>
            Try again
          </Button>
        }
      >
        Check your connection. The branches already chosen are kept.
      </Notice>
    );
  }
  if (branches.data.length === 0) {
    return (
      <Notice
        tone="info"
        title="There are no branches yet"
        action={
          <ButtonLink to="/admin/branches/new" variant="secondary" size="sm">
            Add a branch
          </ButtonLink>
        }
      >
        You can save the course now and choose its branches later.
      </Notice>
    );
  }

  const toggle = (id: string, checked: boolean): void =>
    onChange(checked ? [...value, id] : value.filter((chosen) => chosen !== id));

  return (
    <fieldset>
      <legend className="sr-only">Branches where this course is taught</legend>
      <ul className="grid gap-3 sm:grid-cols-2">
        {branches.data.map((branch) => (
          <li key={branch.id} className="rounded-control border border-line bg-glass px-4 py-3">
            <Checkbox
              label={branch.name}
              description={
                branch.isActive
                  ? branch.address.city
                  : `${branch.address.city} · hidden from the website`
              }
              checked={value.includes(branch.id)}
              onChange={(event) => toggle(branch.id, event.currentTarget.checked)}
              className="w-full"
            />
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function CourseForm({ course }: { course?: AdminCourse }) {
  const navigate = useNavigate();
  const create = useCreateCourse();
  const update = useUpdateCourse(course?.id ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const suggestionsId = useId();

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CourseFormValues, unknown, CourseInput>({
    resolver: zodResolver(courseInputSchema),
    defaultValues: valuesFrom(course),
  });

  const [board, classLevel, subject] = useWatch({
    control,
    name: ['board', 'classLevel', 'subject'],
  });
  // The name appears once all three parts are in.
  const name =
    board?.trim() && classLevel && subject?.trim()
      ? buildCourseName(board, classLevel, subject)
      : null;

  const onSubmit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        if (course) {
          const saved = await update.mutateAsync(values);
          reset(valuesFrom(saved));
          toast.success('Course saved');
        } else {
          const saved = await create.mutateAsync(values);
          toast.success(`${saved.name} added. You can post its study material now.`);
          void navigate(`/admin/courses/${saved.id}`, { replace: true });
        }
      } catch (error) {
        setProblem(
          applyFieldErrors(error, FIELDS, (field, fieldError) => setError(field, fieldError)),
        );
      }
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-6">
      {problem ? (
        <Notice tone="danger" title="The course was not saved">
          {problem}
        </Notice>
      ) : null}

      <Card>
        <h3 className="font-display text-heading font-medium text-ink">Board, class and subject</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          The three together make the course&apos;s name, and no two courses can share a name.
        </p>
        <div className="mt-5 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Input
                label="Board"
                autoComplete="off"
                autoCapitalize="characters"
                error={errors.board?.message}
                {...register('board')}
              />
              {/* Shortcuts for the usual boards; any other board can be typed. */}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink-muted" id={suggestionsId}>
                  Common boards:
                </span>
                {SUGGESTED_BOARDS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    aria-describedby={suggestionsId}
                    aria-pressed={board?.trim() === suggestion}
                    onClick={() =>
                      setValue('board', suggestion, { shouldDirty: true, shouldValidate: true })
                    }
                    className={cn(
                      'inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-150',
                      board?.trim() === suggestion
                        ? 'border-brand bg-brand/18 text-ink'
                        : 'border-line bg-glass text-ink-muted hover:border-brand/50 hover:text-ink',
                    )}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
            <Controller
              control={control}
              name="classLevel"
              render={({ field }) => (
                <Select
                  label="Class"
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  options={CLASS_OPTIONS}
                  error={errors.classLevel ? 'Choose a class from 1 to 12.' : undefined}
                />
              )}
            />
          </div>
          <Input
            label="Subject"
            hint="For example: Mathematics, Science or Social Science"
            autoComplete="off"
            error={errors.subject?.message}
            {...register('subject')}
          />

          <div
            aria-live="polite"
            className="rounded-control border border-line bg-surface-sunken/60 px-4 py-3"
          >
            <p className="text-sm text-ink-muted">Course name</p>
            <p className={cn('mt-0.5 font-display text-lg', name ? 'text-ink' : 'text-ink-muted')}>
              {name ?? 'Fill in the board, the class and the subject'}
            </p>
          </div>

          <Textarea
            label="About this course (optional)"
            rows={3}
            hint="A line or two for your own reference, such as the book or the batch"
            error={errors.description?.message}
            {...register('description')}
          />
        </div>
      </Card>

      <Card>
        <h3 className="font-display text-heading font-medium text-ink">Taught at</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          Tick each branch that teaches this course. The course shows on the website once it is
          taught at a branch that is showing there.
        </p>
        <div className="mt-5">
          <Controller
            control={control}
            name="branchIds"
            render={({ field }) => (
              <BranchChoices
                value={field.value ?? []}
                onChange={field.onChange}
                error={errors.branchIds?.message}
              />
            )}
          />
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          {course ? 'Save changes' : 'Add course'}
        </Button>
        <ButtonLink
          to={course ? `/admin/courses/${course.id}` : '/admin/courses'}
          variant="ghost"
          size="lg"
        >
          Cancel
        </ButtonLink>
        {course && isDirty ? (
          <p role="status" className="text-sm text-ink-muted">
            You have changes that are not saved yet.
          </p>
        ) : null}
      </div>
    </form>
  );
}

// Archive (or restore) and delete, kept apart from the form and from each other.
function ArchiveCourse({ course }: { course: AdminCourse }) {
  const setArchived = useSetCourseArchived(course.id);
  const [problem, setProblem] = useState<string | null>(null);
  const archived = course.status === 'archived';

  const change = (): void => {
    setProblem(null);
    setArchived.mutate(!archived, {
      onSuccess: () =>
        toast.success(archived ? `${course.name} is active again` : `${course.name} was archived`),
      onError: (error) =>
        setProblem(error instanceof ApiError ? error.message : 'The course could not be changed.'),
    });
  };

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">
        {archived ? 'Bring this course back' : 'Archive this course'}
      </h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        {archived
          ? 'The course is archived: it is off the website, and its study material is kept. Restoring it puts it back.'
          : 'Archiving takes the course off the website and keeps its study material. Use it when a course is not running this year. You can bring it back at any time.'}
      </p>
      {problem ? (
        <Notice tone="danger" className="mt-4">
          {problem}
        </Notice>
      ) : null}
      <Button
        variant="secondary"
        className="mt-4"
        loading={setArchived.isPending}
        onClick={change}
        leftIcon={
          archived ? (
            <ArchiveRestore aria-hidden="true" className="size-5" strokeWidth={1.5} />
          ) : (
            <Archive aria-hidden="true" className="size-5" strokeWidth={1.5} />
          )
        }
      >
        {archived ? 'Restore course' : 'Archive course'}
      </Button>
    </Card>
  );
}

function DeleteCourse({ course }: { course: AdminCourse }) {
  const navigate = useNavigate();
  const remove = useDeleteCourse(course.id);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = (): void => {
    setProblem(null);
    remove.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${course.name} was deleted`);
        void navigate('/admin/courses', { replace: true });
      },
      onError: (error) =>
        setProblem(error instanceof ApiError ? error.message : 'The course could not be deleted.'),
    });
  };

  const items =
    course.materialCount === 0
      ? 'The course'
      : course.materialCount === 1
        ? 'The course, its 1 study material item and that item’s photos'
        : `The course, its ${course.materialCount} study material items and their photos`;

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Delete this course</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        Deleting removes the course and all of its study material for good. To take it off the
        website and keep everything, archive it instead.
      </p>
      <Button
        variant="danger"
        className="mt-4"
        onClick={() => setOpen(true)}
        leftIcon={<Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />}
      >
        Delete course
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Delete ${course.name}?`}
        description={`${items} will be removed for good. This cannot be undone.`}
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setOpen(false)}>
              Keep the course
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={confirm}>
              Delete for good
            </Button>
          </>
        }
      >
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
      </Dialog>
    </Card>
  );
}

// "Add a course" (/admin/courses/new) and "Edit course" (/admin/courses/:id/edit).
export function AdminCourseFormPage() {
  const { id } = useParams();
  const query = useAdminCourse(id);

  if (!id) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <header>
          <h2 className="font-display text-title font-semibold text-ink">Add a course</h2>
          <p className="mt-1 text-ink-muted">
            Study material is posted on the course once it has been saved.
          </p>
        </header>
        <CourseForm />
      </div>
    );
  }

  if (query.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <SkeletonGroup label="Loading the course" className="grid gap-6">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-48 rounded-card" />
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
            icon={missing ? BookX : WifiOff}
            title={missing ? 'This course was not found' : 'This course could not load'}
            description={
              missing ? 'It may have been deleted.' : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/admin/courses">All courses</ButtonLink>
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

  const course = query.data;
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <BackLink course={course} />
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-title font-semibold text-ink">Edit {course.name}</h2>
        <CourseStatusBadge status={course.status} />
      </header>
      {/* The key rebuilds the form when a different course is opened. */}
      <CourseForm key={course.id} course={course} />
      <ArchiveCourse course={course} />
      <DeleteCourse course={course} />
    </div>
  );
}
