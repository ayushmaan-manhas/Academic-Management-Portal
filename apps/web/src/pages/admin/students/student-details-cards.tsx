import { Card, type SelectOption } from '../../../components/ui/index.ts';
import { useBranchChoices } from '../../../features/courses/course-queries.ts';
import {
  AddressFields,
  BranchField,
  ParentFields,
  StudentFields,
} from '../../../features/students/student-fields.tsx';

// The three groups of a student's details as cards, for the admin's forms. They must
// sit inside a <FormProvider> (see student-fields.tsx).
export function StudentDetailsCards() {
  const branches = useBranchChoices();
  const branchOptions: SelectOption[] = (branches.data ?? []).map((branch) => ({
    value: branch.id,
    label: branch.isActive
      ? `${branch.name}, ${branch.address.city}`
      : `${branch.name}, ${branch.address.city} (hidden from the website)`,
  }));

  return (
    <>
      <Card>
        <h3 className="font-display text-heading font-medium text-ink">The student</h3>
        <div className="mt-5">
          <StudentFields />
        </div>
      </Card>
      <Card>
        <h3 className="font-display text-heading font-medium text-ink">Parent or guardian</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          Emails about the student also go to the parent&apos;s address.
        </p>
        <div className="mt-5">
          <ParentFields />
        </div>
      </Card>
      <Card>
        <h3 className="font-display text-heading font-medium text-ink">Address and branch</h3>
        <div className="mt-5 grid gap-4">
          <AddressFields />
          <BranchField
            options={branchOptions}
            disabled={branches.isPending}
            {...(branches.isPending
              ? { hint: 'Loading the branches' }
              : branches.isError
                ? { hint: 'The branches could not load. Reload the page to choose one.' }
                : {})}
          />
        </div>
      </Card>
    </>
  );
}
