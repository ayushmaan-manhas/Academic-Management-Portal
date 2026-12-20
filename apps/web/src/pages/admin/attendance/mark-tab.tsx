import {
  CalendarCheck2,
  CheckCheck,
  Eraser,
  Keyboard,
  Save,
  UsersRound,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useBlocker, useSearchParams } from 'react-router';
import {
  ATTENDANCE_STATUS_KEYS,
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUSES,
  emptyAttendanceCounts,
  type AttendanceRoster,
  type AttendanceStatus,
  type RosterStudent,
} from '@study-shack/shared';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  DatePicker,
  Dialog,
  EmptyState,
  Notice,
  Select,
  Skeleton,
  SkeletonGroup,
  toast,
  type SelectOption,
} from '../../../components/ui/index.ts';
import {
  useClearAttendance,
  useRoster,
  useSaveAttendance,
  type RosterKey,
} from '../../../features/attendance/attendance-queries.ts';
import {
  ATTENDANCE_STYLE,
  AttendanceCountsRow,
} from '../../../features/attendance/attendance-status.tsx';
import { useBranchChoices } from '../../../features/courses/course-queries.ts';
import { PrivateImage } from '../../../features/courses/private-image.tsx';
import { useCourseChoices } from '../../../features/students/student-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { cn } from '../../../lib/cn.ts';
import {
  formatDate,
  formatLongDate,
  formatTime,
  parseYmd,
  todayInIst,
} from '../../../lib/dates.ts';
import { readStored, writeStored } from '../../../lib/storage.ts';
import { useFinePointer } from '../../../lib/use-media-query.ts';

type Marks = Record<string, AttendanceStatus | null>;
const NO_EDITS: Marks = {};

// The branch and course marked last, so tomorrow's visit starts where today's ended.
const LAST_PLACE = 'ss.attendance.place';

function lastPlace(): { branchId: string; courseId: string } {
  const [branchId = '', courseId = ''] = (readStored(LAST_PLACE) ?? '').split('|');
  return { branchId, courseId };
}

// Which status each key sets: p, a, l and e.
const STATUS_OF_KEY = new Map<string, AttendanceStatus>(
  ATTENDANCE_STATUSES.map((status) => [ATTENDANCE_STATUS_KEYS[status].toLowerCase(), status]),
);

// What the screen starts from: on a day that was never saved everyone is present, and
// on a saved day each student has what was saved (a student who joined since has nothing).
function startingMarks(roster: AttendanceRoster): Marks {
  const fresh = roster.markedAt === null;
  return Object.fromEntries(
    roster.students.map((student) => [student.studentId, fresh ? 'present' : student.status]),
  );
}

// ---------- One student's row ----------

interface StudentRowProps {
  student: RosterStudent;
  status: AttendanceStatus | null;
  onChange: (status: AttendanceStatus) => void;
}

function StudentRow({ student, status, onChange }: StudentRowProps) {
  return (
    <li
      data-student={student.studentId}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-3">
        {student.photo ? (
          <PrivateImage
            url={student.photo.url}
            alt=""
            width={student.photo.width}
            height={student.photo.height}
            className="size-10 shrink-0 rounded-full"
          />
        ) : (
          <Avatar name={student.name} size="md" />
        )}
        <div className="min-w-0">
          <p className="font-medium break-words text-ink">{student.name}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            {student.admissionNo ?? 'No admission number'}
            {!student.enrolled ? <Badge tone="neutral">Has left this course</Badge> : null}
            {status === null ? <Badge tone="warning">Not marked</Badge> : null}
          </p>
        </div>
      </div>

      {/* Radio buttons underneath: Tab goes from student to student, and the arrow
          keys or P, A, L, E change the status. */}
      <fieldset>
        <legend className="sr-only">Attendance of {student.name}</legend>
        <div className="flex gap-1.5">
          {ATTENDANCE_STATUSES.map((option) => {
            const chosen = option === status;
            const style = ATTENDANCE_STYLE[option];
            const Icon = style.icon;
            return (
              <label
                key={option}
                className={cn(
                  'inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-sm font-medium sm:px-3',
                  'transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
                  chosen
                    ? cn(style.tint, 'text-ink')
                    : 'border-line bg-glass text-ink-muted hover:border-brand/50 hover:text-ink',
                )}
              >
                <input
                  type="radio"
                  name={`attendance-${student.studentId}`}
                  value={option}
                  checked={chosen}
                  onChange={() => onChange(option)}
                  aria-label={ATTENDANCE_STATUS_LABELS[option]}
                  className="sr-only"
                />
                <Icon
                  aria-hidden="true"
                  className={cn('size-4', chosen ? style.ink : 'text-ink-muted')}
                  strokeWidth={2.5}
                />
                <span aria-hidden="true" className="sm:hidden">
                  {ATTENDANCE_STATUS_KEYS[option]}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  {ATTENDANCE_STATUS_LABELS[option]}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </li>
  );
}

// ---------- The roster of one day ----------

interface RosterProps {
  roster: AttendanceRoster;
  marks: Marks;
  // True once the teacher has changed something that is not saved.
  touched: boolean;
  onMark: (studentId: string, status: AttendanceStatus) => void;
  onAllPresent: () => void;
  onSaved: () => void;
}

function Roster({ roster, marks, touched, onMark, onAllPresent, onSaved }: RosterProps) {
  const save = useSaveAttendance();
  const clear = useClearAttendance();
  const finePointer = useFinePointer();
  const [confirmClear, setConfirmClear] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const key: RosterKey = {
    branchId: roster.branchId,
    courseId: roster.courseId,
    date: roster.date,
  };
  const counts = useMemo(() => {
    const sums = emptyAttendanceCounts();
    for (const status of Object.values(marks)) if (status) sums[status] += 1;
    return sums;
  }, [marks]);
  const unmarked = Object.values(marks).filter((status) => status === null).length;
  const saved = roster.markedAt !== null;
  // A day that was never saved still has to be saved, even if nobody was changed.
  const needsSaving = !saved || touched;

  const handleKey = (event: KeyboardEvent<HTMLUListElement>): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const status = STATUS_OF_KEY.get(event.key.toLowerCase());
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-student]');
    const studentId = row?.dataset.student;
    if (!status || !row || !studentId) return;
    event.preventDefault();
    onMark(studentId, status);
    // On to the next student, so a whole class can be typed: P P A P L …
    const next = row.nextElementSibling;
    const target =
      next?.querySelector<HTMLInputElement>('input:checked') ??
      next?.querySelector<HTMLInputElement>('input');
    if (target) target.focus();
    else requestAnimationFrame(() => row.querySelector<HTMLInputElement>('input:checked')?.focus());
  };

  const submit = (): void => {
    setProblem(null);
    const chosen = Object.entries(marks).flatMap(([studentId, status]) =>
      status ? [{ studentId, status }] : [],
    );
    save.mutate(
      { ...key, marks: chosen },
      {
        onSuccess: (result) => {
          onSaved();
          toast.success('Attendance saved', {
            description:
              result.absentEmails > 0
                ? result.absentEmails === 1
                  ? 'One family is being emailed about an absence.'
                  : `${result.absentEmails} families are being emailed about an absence.`
                : `${roster.courseName}, ${formatDate(roster.date)}`,
          });
        },
        onError: (error) =>
          setProblem(
            error instanceof ApiError ? error.message : 'The attendance could not be saved.',
          ),
      },
    );
  };

  const clearDay = (): void => {
    clear.mutate(key, {
      onSuccess: () => {
        setConfirmClear(false);
        onSaved();
        toast.success('The day was cleared', {
          description: `${roster.courseName}, ${formatDate(roster.date)}`,
        });
      },
      onError: (error) => {
        setConfirmClear(false);
        setProblem(error instanceof ApiError ? error.message : 'The day could not be cleared.');
      },
    });
  };

  if (roster.students.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState
          icon={UsersRound}
          title="Nobody to mark"
          description={`No student of ${roster.branchName} was in ${roster.courseName} on ${formatDate(roster.date)}. Give students this course on their own pages.`}
          action={
            <ButtonLink to="/admin/students" variant="secondary">
              Open Students
            </ButtonLink>
          }
        />
      </Card>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h3 className="font-display text-heading font-medium text-ink">
            {formatLongDate(roster.date)}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            {roster.courseName} at {roster.branchName}:{' '}
            {saved && roster.markedAt
              ? `saved at ${formatTime(roster.markedAt)}`
              : 'not saved yet, everyone starts as present'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onAllPresent}
            leftIcon={<CheckCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Everyone present
          </Button>
          {saved ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmClear(true)}
              leftIcon={<Eraser aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Clear this day
            </Button>
          ) : null}
        </div>
      </div>

      {finePointer ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Keyboard aria-hidden="true" className="size-4 shrink-0 text-brand" strokeWidth={1.5} />
          Click a student’s status, then type P, A, L or E: each key marks the student and moves to
          the next one.
        </p>
      ) : null}

      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      {unmarked > 0 ? (
        <Notice tone="warning">
          {unmarked === 1
            ? 'One student has no mark for this day yet. Choose one for them, or leave them out.'
            : `${unmarked} students have no mark for this day yet. Choose one for each, or leave them out.`}
        </Notice>
      ) : null}

      <Card padded={false}>
        <ul
          aria-label={`Students of ${roster.courseName}`}
          onKeyDown={handleKey}
          className="divide-y divide-line"
        >
          {roster.students.map((student) => (
            <StudentRow
              key={student.studentId}
              student={student}
              status={marks[student.studentId] ?? null}
              onChange={(status) => onMark(student.studentId, status)}
            />
          ))}
        </ul>
      </Card>

      {/* The counts and the Save button stay in view however long the class is. */}
      <div className="glass-strong sticky bottom-24 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card border border-line p-4 shadow-lift lg:bottom-6">
        <AttendanceCountsRow counts={counts} />
        <Button
          onClick={submit}
          loading={save.isPending}
          disabled={!needsSaving}
          leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          {needsSaving ? 'Save attendance' : 'Saved'}
        </Button>
      </div>

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={`Clear ${formatDate(roster.date)}?`}
        description={`Every mark of ${roster.courseName} at ${roster.branchName} for this day is removed, as if the day had never been marked. Use this for a day marked by mistake, such as a holiday.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Keep the day
            </Button>
            <Button variant="danger" loading={clear.isPending} onClick={clearDay} data-autofocus>
              Clear this day
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-ink-muted">
          The students’ percentages change at once. You can mark the day again afterwards.
        </p>
      </Dialog>
    </div>
  );
}

// ---------- Choosing the branch, the course and the day ----------

interface Place {
  branchId: string;
  courseId: string;
  date: string;
}

// Mark attendance: choose a branch, a course and a day, set each student's status and
// save the whole class in one request. Saving the same day again changes it.
export function MarkTab() {
  const [params, setParams] = useSearchParams();
  const today = todayInIst();
  const remembered = useMemo(lastPlace, []);
  const askedDate = params.get('date') ?? '';
  const place: Place = {
    branchId: params.get('branch') ?? remembered.branchId,
    courseId: params.get('course') ?? remembered.courseId,
    // A date from the address is used only if it is a real day that has come.
    date: parseYmd(askedDate) && askedDate <= today ? askedDate : today,
  };

  const branches = useBranchChoices();
  const courses = useCourseChoices();
  // What the teacher has changed since the roster on screen was loaded or saved.
  const [edits, setEdits] = useState<{ key: string; marks: Marks }>({ key: '', marks: {} });

  const branchOptions: SelectOption[] = (branches.data ?? []).map((branch) => ({
    value: branch.id,
    label: `${branch.name}, ${branch.address.city}`,
  }));
  const branchKnown = branchOptions.some((option) => option.value === place.branchId);
  const coursesHere = (courses.data ?? []).filter((course) =>
    course.branches.some((branch) => branch.id === place.branchId),
  );
  const courseOptions: SelectOption[] = coursesHere.map((course) => ({
    value: course.id,
    label: course.name,
  }));
  const courseKnown = courseOptions.some((option) => option.value === place.courseId);

  const rosterKey: RosterKey | null =
    branchKnown && courseKnown
      ? { branchId: place.branchId, courseId: place.courseId, date: place.date }
      : null;
  const roster = useRoster(rosterKey);
  const editKey = roster.data
    ? `${roster.data.branchId}|${roster.data.courseId}|${roster.data.date}|${roster.data.markedAt ?? ''}`
    : '';
  const changed = edits.key === editKey ? edits.marks : NO_EDITS;
  const touched = Object.keys(changed).length > 0;
  const marks = useMemo<Marks>(
    () => (roster.data ? { ...startingMarks(roster.data), ...changed } : {}),
    [roster.data, changed],
  );

  // Unsaved marks must not be lost by accident. Every way of leaving the class on
  // screen is a navigation: another branch, course or day, the Reports tab, a menu
  // entry, the Back button. While there are unsaved marks the router holds it and
  // the "Leave without saving?" dialog decides.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      touched &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  // Closing or reloading the browser tab: only the browser's own question can stop that.
  useEffect(() => {
    if (!touched) return;
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [touched]);

  // The class on screen is where the page opens next time.
  const shownBranch = branchKnown ? place.branchId : '';
  const shownCourse = courseKnown ? place.courseId : '';
  useEffect(() => {
    if (shownBranch) writeStored(LAST_PLACE, `${shownBranch}|${shownCourse}`);
  }, [shownBranch, shownCourse]);

  const move = (next: Place): void => {
    setParams(
      {
        ...(next.branchId ? { branch: next.branchId } : {}),
        ...(next.courseId ? { course: next.courseId } : {}),
        ...(next.date !== today ? { date: next.date } : {}),
      },
      { replace: true },
    );
  };

  const setMark = (studentId: string, status: AttendanceStatus): void => {
    if (!roster.data) return;
    const base = startingMarks(roster.data);
    setEdits((current) => {
      const next = { ...(current.key === editKey ? current.marks : {}) };
      // Going back to what the roster started with is no change at all.
      if (base[studentId] === status) delete next[studentId];
      else next[studentId] = status;
      return { key: editKey, marks: next };
    });
  };
  const allPresent = (): void => {
    if (!roster.data) return;
    const base = startingMarks(roster.data);
    setEdits({
      key: editKey,
      marks: Object.fromEntries(
        roster.data.students
          .filter((student) => base[student.studentId] !== 'present')
          .map((student) => [student.studentId, 'present' as const]),
      ),
    });
  };

  return (
    <div className="grid max-w-4xl gap-6 pt-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Select
          label="Branch"
          value={branchKnown ? place.branchId : ''}
          onChange={(branchId) => move({ ...place, branchId, courseId: '' })}
          options={branchOptions}
        />
        <Select
          label="Course"
          value={courseKnown ? place.courseId : ''}
          onChange={(courseId) => move({ ...place, courseId })}
          options={courseOptions}
          disabled={!branchKnown}
          hint={
            !branchKnown
              ? 'Choose a branch first.'
              : !courses.isPending && courseOptions.length === 0
                ? 'No course is taught at this branch yet.'
                : undefined
          }
        />
        <DatePicker
          label="Day"
          value={place.date}
          max={today}
          onChange={(date) => move({ ...place, date })}
        />
      </div>

      {branches.isError || courses.isError ? (
        <Notice
          tone="danger"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void branches.refetch();
                void courses.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          The branches and courses could not load.
        </Notice>
      ) : null}

      {!rosterKey ? (
        <Card padded={false}>
          <EmptyState
            icon={CalendarCheck2}
            title="Choose a branch and a course"
            description="The class list for the day shows here, with everyone set to present. Change the students who were absent, late or excused, then save."
          />
        </Card>
      ) : roster.isPending ? (
        <SkeletonGroup label="Loading the class list" className="grid gap-3">
          <Skeleton className="h-12 w-72 max-w-full" />
          <Skeleton className="h-16 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
          <Skeleton className="h-16 rounded-card" />
        </SkeletonGroup>
      ) : roster.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The class list could not load"
            description={
              roster.error instanceof ApiError
                ? roster.error.message
                : 'Check your connection and try again.'
            }
            action={
              <Button variant="secondary" onClick={() => void roster.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <Roster
          roster={roster.data}
          marks={marks}
          touched={touched}
          onMark={setMark}
          onAllPresent={allPresent}
          onSaved={() => setEdits({ key: '', marks: {} })}
        />
      )}

      <Dialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Leave without saving?"
        description="You changed some students on this day and have not saved it. If you leave, those changes are lost."
        footer={
          <>
            <Button variant="ghost" onClick={() => blocker.reset?.()} data-autofocus>
              Stay here
            </Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              Leave without saving
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-ink-muted">
          To keep them, stay here and press “Save attendance” first.
        </p>
      </Dialog>
    </div>
  );
}
