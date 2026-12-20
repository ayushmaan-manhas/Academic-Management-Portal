import { useQuery } from '@tanstack/react-query';
import { Check, Mail, Plus, SearchX, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CLASS_LEVELS,
  MAX_PICKED_STUDENTS,
  SUGGESTED_BOARDS,
  type AdminStudentRow,
  type Audience,
  type ClassLevel,
} from '@study-shack/shared';
import {
  ChoiceChips,
  Input,
  Notice,
  Select,
  Skeleton,
  type ChipOption,
  type SelectOption,
} from '../../components/ui/index.ts';
import { Combobox, type ComboboxOption } from '../../components/ui/combobox.tsx';
import { apiGetList } from '../../lib/api-client.ts';
import { useDebouncedValue } from '../../lib/use-debounced-value.ts';
import { useBranchChoices } from '../courses/course-queries.ts';
import { useCourseChoices } from '../students/student-queries.ts';
import { useAudiencePreview } from './notification-queries.ts';

// The audience while it is being chosen. Each kind keeps its own choice, so switching
// between kinds does not throw one away.
export type AudienceKind = 'all' | 'course' | 'class' | 'branch' | 'students';

export interface PickedStudent {
  id: string;
  name: string;
  detail: string;
}

export interface AudienceDraft {
  kind: AudienceKind;
  courseId: string;
  board: string;
  classLevel: ClassLevel | '';
  branchId: string;
  students: PickedStudent[];
}

export const EMPTY_AUDIENCE: AudienceDraft = {
  kind: 'all',
  courseId: '',
  board: '',
  classLevel: '',
  branchId: '',
  students: [],
};

// The finished choice as the API takes it, or null while something is still missing.
export function toAudience(draft: AudienceDraft): Audience | null {
  switch (draft.kind) {
    case 'all':
      return { type: 'all' };
    case 'course':
      return draft.courseId ? { type: 'course', courseId: draft.courseId } : null;
    case 'class':
      return draft.board && draft.classLevel
        ? { type: 'class', board: draft.board, classLevel: draft.classLevel }
        : null;
    case 'branch':
      return draft.branchId ? { type: 'branch', branchId: draft.branchId } : null;
    case 'students': {
      const [first, ...rest] = draft.students;
      if (!first) return null;
      return rest.length === 0
        ? { type: 'student', studentId: first.id }
        : { type: 'students', studentIds: draft.students.map((student) => student.id) };
    }
  }
}

const KINDS: ReadonlyArray<ChipOption<AudienceKind>> = [
  { value: 'all', label: 'Everyone' },
  { value: 'course', label: 'A course' },
  { value: 'class', label: 'A class' },
  { value: 'branch', label: 'A branch' },
  { value: 'students', label: 'Chosen students' },
];

const BOARD_OPTIONS: SelectOption[] = SUGGESTED_BOARDS.map((board) => ({
  value: board,
  label: board,
}));
const CLASS_OPTIONS: Array<SelectOption<ClassLevel>> = CLASS_LEVELS.map((level) => ({
  value: level,
  label: `Class ${level}`,
}));

const students = (count: number): string => (count === 1 ? '1 student' : `${count} students`);

// Finds active students by name, username, admission number or a parent's mobile.
function useStudentSearch(text: string) {
  const q = text.trim();
  return useQuery({
    queryKey: ['admin', 'students', 'list', 'picker', q],
    queryFn: ({ signal }) =>
      apiGetList<AdminStudentRow>(
        `/admin/students?status=active&limit=8&q=${encodeURIComponent(q)}`,
        signal,
      ),
    enabled: q.length >= 2,
  });
}

function StudentPicker({
  picked,
  onChange,
}: {
  picked: PickedStudent[];
  onChange: (next: PickedStudent[]) => void;
}) {
  const [text, setText] = useState('');
  // Wait until the typing pauses, so "meera" sends one search and not five.
  const settled = useDebouncedValue(text, 300);
  const search = useStudentSearch(settled);
  const searching = settled.trim().length >= 2;
  const full = picked.length >= MAX_PICKED_STUDENTS;
  const isPicked = (id: string): boolean => picked.some((student) => student.id === id);

  return (
    <div className="grid gap-3">
      {picked.length > 0 ? (
        <ul aria-label="Chosen students" className="flex flex-wrap gap-2">
          {picked.map((student) => (
            <li
              key={student.id}
              className="flex max-w-full items-center gap-1 rounded-full border border-brand/45 bg-brand/12 py-1 pr-1 pl-3.5 text-sm text-ink"
            >
              <span className="truncate">{student.name}</span>
              <button
                type="button"
                aria-label={`Remove ${student.name}`}
                onClick={() => onChange(picked.filter((entry) => entry.id !== student.id))}
                className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/20 hover:text-ink"
              >
                <X aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Input
        label="Find a student"
        hint="Type a name, an admission number or a parent’s mobile"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        inputMode="search"
        autoComplete="off"
        disabled={full}
      />
      {full ? (
        <Notice tone="info">
          A message can go to at most {MAX_PICKED_STUDENTS} chosen students. For more, send to a
          course, a class or a branch.
        </Notice>
      ) : null}

      {searching ? (
        search.isPending ? (
          <div role="status" className="grid gap-2">
            <Skeleton className="h-12 rounded-control" />
            <Skeleton className="h-12 rounded-control" />
            <span className="sr-only">Searching</span>
          </div>
        ) : search.isError ? (
          <Notice tone="danger">
            The search did not work. Check your connection and try again.
          </Notice>
        ) : search.data.items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <SearchX aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
            No active student matches “{settled.trim()}”.
          </p>
        ) : (
          <ul aria-label="Matching students" className="grid gap-2">
            {search.data.items.map((row) => {
              const added = isPicked(row.id);
              const detail = [row.admissionNo, `${row.board}, class ${row.classLevel}`]
                .filter(Boolean)
                .join(' · ');
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={added || full}
                    onClick={() => onChange([...picked, { id: row.id, name: row.name, detail }])}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-control border border-line bg-glass px-4 py-2 text-left transition-colors duration-150 hover:border-brand/60 disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{row.name}</span>
                      <span className="block truncate text-sm text-ink-muted">{detail}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-ink">
                      {added ? (
                        <>
                          <Check aria-hidden="true" className="size-4" strokeWidth={1.5} />
                          Added
                        </>
                      ) : (
                        <>
                          <Plus aria-hidden="true" className="size-4" strokeWidth={1.5} />
                          Add
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </div>
  );
}

// Says who the message will reach, as the choice changes.
function AudienceCount({ audience }: { audience: Audience | null }) {
  // The count follows the choice after a short pause, not on every click. The choice
  // is compared as text: two objects that say the same thing are the same choice.
  const key = JSON.stringify(audience);
  const settledKey = useDebouncedValue(key, 350);
  const settled = useMemo(() => JSON.parse(settledKey) as Audience | null, [settledKey]);
  const preview = useAudiencePreview(settled);

  if (audience === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        <Users aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        Finish the choice above to see how many students it reaches.
      </p>
    );
  }
  if (preview.isError) {
    return (
      <Notice tone="danger">
        The number of students could not be worked out. Check your connection.
      </Notice>
    );
  }
  if (settledKey !== key || preview.data === undefined) {
    return (
      <div role="status" className="flex items-center gap-2">
        <Skeleton className="h-5 w-56" />
        <span className="sr-only">Counting the students</span>
      </div>
    );
  }

  const { count, withEmail } = preview.data;
  if (count === 0) {
    return (
      <Notice tone="warning" title="Nobody would get this">
        No active student matches this choice.
      </Notice>
    );
  }
  return (
    <div aria-live="polite" className="grid gap-1 text-sm">
      <p className="flex items-center gap-2 text-ink">
        <Users aria-hidden="true" className="size-4 shrink-0 text-brand" strokeWidth={1.5} />
        <span>
          This reaches <strong className="font-semibold">{students(count)}</strong>.
        </span>
      </p>
      <p className="flex items-center gap-2 text-ink-muted">
        <Mail aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        {count === 1
          ? withEmail === 1
            ? 'They can also be reached by email.'
            : 'They have no email address on file.'
          : withEmail === count
            ? 'All of them can also be reached by email.'
            : withEmail === 0
              ? 'None of them has an email address on file.'
              : `${withEmail} of them can also be reached by email.`}
      </p>
    </div>
  );
}

interface AudiencePickerProps {
  value: AudienceDraft;
  onChange: (next: AudienceDraft) => void;
  // Shown when the form was sent with the choice unfinished.
  error?: string | null;
}

// Chooses who a message is for: everyone, a course, a class, a branch or chosen
// students. A live count underneath says how many students that is.
export function AudiencePicker({ value, onChange, error }: AudiencePickerProps) {
  const branches = useBranchChoices();
  const courses = useCourseChoices();
  const set = (changed: Partial<AudienceDraft>): void => onChange({ ...value, ...changed });

  const branchOptions: SelectOption[] = (branches.data ?? []).map((branch) => ({
    value: branch.id,
    label: `${branch.name}, ${branch.address.city}`,
  }));
  const courseOptions: ComboboxOption[] = (courses.data ?? []).map((course) => ({
    value: course.id,
    label: course.name,
    keywords: [course.subject, `class ${course.classLevel}`],
  }));

  return (
    <fieldset className="grid gap-4">
      <legend className="mb-3 font-medium text-ink">Who is it for?</legend>
      <ChoiceChips
        label="Send to"
        options={KINDS}
        value={value.kind}
        onChange={(kind) => set({ kind })}
      />

      {value.kind === 'course' ? (
        <Combobox
          label="Course"
          value={value.courseId}
          onChange={(courseId) => set({ courseId })}
          options={courseOptions}
          emptyText="No course matches"
          hint="Students who are in this course now"
          className="max-w-xl"
        />
      ) : null}
      {value.kind === 'class' ? (
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <Select
            label="Board"
            value={value.board}
            onChange={(board) => set({ board })}
            options={BOARD_OPTIONS}
          />
          <Select
            label="Class"
            value={value.classLevel}
            onChange={(classLevel) => set({ classLevel })}
            options={CLASS_OPTIONS}
          />
        </div>
      ) : null}
      {value.kind === 'branch' ? (
        <Select
          label="Branch"
          value={value.branchId}
          onChange={(branchId) => set({ branchId })}
          options={branchOptions}
          hint="Every active student of this branch"
          className="max-w-xl"
        />
      ) : null}
      {value.kind === 'students' ? (
        <div className="max-w-xl">
          <StudentPicker picked={value.students} onChange={(next) => set({ students: next })} />
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <AudienceCount audience={toAudience(value)} />
    </fieldset>
  );
}
