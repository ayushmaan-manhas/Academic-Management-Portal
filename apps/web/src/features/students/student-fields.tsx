import { useId } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import {
  CLASS_LEVELS,
  PARENT_RELATION_LABELS,
  PARENT_RELATIONS,
  SUGGESTED_BOARDS,
  type AdminStudent,
  type AdminStudentUpdateFormValues,
  type ClassLevel,
  type MyProfile,
  type ParentRelation,
} from '@study-shack/shared';
import {
  ChoiceChips,
  Input,
  Select,
  type ChipOption,
  type SelectOption,
} from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';
import { DateOfBirthField } from './date-of-birth-field.tsx';

// The fields that describe a student, in groups. The register wizard shows one group
// on each step; the admin's form shows them all on one page.
//
// Each group reads the form from React Hook Form's context (<FormProvider>), so the
// same group works inside any form whose values include these fields.
//
// The pickers (date of birth, class, branch) call the field's onBlur when a choice is
// made. A picker has no "blur" of its own to tell the form it was used, and without
// that an error under it would stay after the choice that fixes it.
export type StudentDetailsValues = AdminStudentUpdateFormValues;

// The fields of each group, for checking one group at a time and for placing the
// server's errors.
export const STUDENT_FIELDS = [
  'name',
  'dateOfBirth',
  'school',
  'board',
  'classLevel',
  'subjects',
  'phone',
  'email',
] as const;
export const PARENT_FIELDS = [
  'parent.name',
  'parent.relation',
  'parent.phone',
  'parent.email',
] as const;
export const ADDRESS_FIELDS = [
  'address.line1',
  'address.area',
  'address.city',
  'address.state',
  'address.pincode',
  'branchId',
] as const;

export function emptyStudentValues(): Partial<StudentDetailsValues> {
  return {
    name: '',
    dateOfBirth: '',
    school: '',
    board: '',
    subjects: '',
    phone: '',
    email: '',
    parent: { name: '', relation: 'mother', phone: '', email: '' },
    address: { line1: '', area: '', city: '', state: '', pincode: '' },
    branchId: '',
  };
}

export function valuesFromStudent(student: AdminStudent | MyProfile): StudentDetailsValues {
  return {
    name: student.name,
    dateOfBirth: student.dateOfBirth,
    school: student.school,
    board: student.board,
    // A saved class is always one of the twelve.
    classLevel: student.classLevel as ClassLevel,
    subjects: student.subjects,
    phone: student.phone ?? '',
    email: student.email ?? '',
    parent: { ...student.parent, email: student.parent.email ?? '' },
    address: { ...student.address },
    branchId: student.branch.id,
  };
}

const CLASS_OPTIONS: ReadonlyArray<SelectOption<ClassLevel>> = CLASS_LEVELS.map((level) => ({
  value: level,
  label: `Class ${level}`,
}));

const RELATION_OPTIONS: ReadonlyArray<ChipOption<ParentRelation>> = PARENT_RELATIONS.map(
  (relation) => ({ value: relation, label: PARENT_RELATION_LABELS[relation] }),
);

interface GroupProps {
  // True on the public form, where the browser may offer the family's saved details.
  // The admin types other people's details, so there the browser stays quiet.
  autoFill?: boolean;
}

export function StudentFields({ autoFill = false }: GroupProps) {
  const {
    register,
    control,
    setValue,
    formState: { errors },
  } = useFormContext<StudentDetailsValues>();
  const board = useWatch({ control, name: 'board' });
  const suggestionsId = useId();

  return (
    <div className="grid gap-4">
      <Input
        label="Student’s full name"
        autoComplete="off"
        error={errors.name?.message}
        {...register('name')}
      />
      <Controller
        control={control}
        name="dateOfBirth"
        render={({ field }) => (
          <DateOfBirthField
            value={field.value ?? ''}
            onChange={(value) => {
              field.onChange(value);
              // Only once all three parts are chosen; a half-chosen date is not an error yet.
              if (value) field.onBlur();
            }}
            error={errors.dateOfBirth?.message}
          />
        )}
      />
      <Input
        label="School"
        autoComplete="off"
        error={errors.school?.message}
        {...register('school')}
      />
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
            <span className="sr-only" id={suggestionsId}>
              Common boards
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
              onChange={(value) => {
                field.onChange(value);
                field.onBlur();
              }}
              options={CLASS_OPTIONS}
              error={errors.classLevel ? 'Choose a class from 1 to 12.' : undefined}
            />
          )}
        />
      </div>
      <Input
        label="Subjects of interest (optional)"
        hint="For example: Maths and Science"
        autoComplete="off"
        error={errors.subjects?.message}
        {...register('subjects')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Student’s mobile (optional)"
          type="tel"
          inputMode="tel"
          autoComplete={autoFill ? 'tel-national' : 'off'}
          error={errors.phone?.message}
          {...register('phone')}
        />
        <Input
          label="Student’s email (optional)"
          type="email"
          inputMode="email"
          autoComplete={autoFill ? 'email' : 'off'}
          autoCapitalize="none"
          error={errors.email?.message}
          {...register('email')}
        />
      </div>
    </div>
  );
}

export function ParentFields({ autoFill = false }: GroupProps) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<StudentDetailsValues>();

  return (
    <div className="grid gap-4">
      <Input
        label="Parent’s or guardian’s name"
        autoComplete={autoFill ? 'name' : 'off'}
        error={errors.parent?.name?.message}
        {...register('parent.name')}
      />
      <Controller
        control={control}
        name="parent.relation"
        render={({ field }) => (
          <ChoiceChips
            label="This person is the student’s"
            showLabel
            options={RELATION_OPTIONS}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete={autoFill ? 'tel-national' : 'off'}
          error={errors.parent?.phone?.message}
          {...register('parent.phone')}
        />
        <Input
          label="Email"
          type="email"
          inputMode="email"
          autoComplete={autoFill ? 'email' : 'off'}
          autoCapitalize="none"
          hint="Notices and fee reminders are sent here too"
          error={errors.parent?.email?.message}
          {...register('parent.email')}
        />
      </div>
    </div>
  );
}

export function AddressFields({ autoFill = false }: GroupProps) {
  const {
    register,
    formState: { errors },
  } = useFormContext<StudentDetailsValues>();

  return (
    <div className="grid gap-4">
      <Input
        label="House or flat, and street"
        autoComplete={autoFill ? 'address-line1' : 'off'}
        error={errors.address?.line1?.message}
        {...register('address.line1')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Area or sector"
          autoComplete={autoFill ? 'address-line2' : 'off'}
          error={errors.address?.area?.message}
          {...register('address.area')}
        />
        <Input
          label="City"
          autoComplete={autoFill ? 'address-level2' : 'off'}
          error={errors.address?.city?.message}
          {...register('address.city')}
        />
        <Input
          label="State"
          autoComplete={autoFill ? 'address-level1' : 'off'}
          error={errors.address?.state?.message}
          {...register('address.state')}
        />
        <Input
          label="PIN code"
          inputMode="numeric"
          maxLength={6}
          autoComplete={autoFill ? 'postal-code' : 'off'}
          error={errors.address?.pincode?.message}
          {...register('address.pincode')}
        />
      </div>
    </div>
  );
}

// The branch the student attends.
export function BranchField({
  options,
  disabled = false,
  hint,
}: {
  options: ReadonlyArray<SelectOption>;
  disabled?: boolean;
  hint?: string;
}) {
  const {
    control,
    formState: { errors },
  } = useFormContext<StudentDetailsValues>();

  return (
    <Controller
      control={control}
      name="branchId"
      render={({ field }) => (
        <Select
          label="Branch"
          value={field.value ?? ''}
          onChange={(value) => {
            field.onChange(value);
            field.onBlur();
          }}
          options={options}
          disabled={disabled}
          hint={hint}
          error={errors.branchId ? 'Choose a branch from the list.' : undefined}
        />
      )}
    />
  );
}
