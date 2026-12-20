import { zodResolver } from '@hookform/resolvers/zod';
import { Save, WifiOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import {
  myProfileUpdateSchema,
  PARENT_RELATION_LABELS,
  type MyProfile,
  type MyProfileUpdateFormValues,
  type MyProfileUpdateInput,
} from '@study-shack/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Notice,
  Skeleton,
  SkeletonGroup,
  toast,
} from '../../components/ui/index.ts';
import {
  useMyProfile,
  useRemoveMyPhoto,
  useSetMyPhoto,
  useUpdateMyProfile,
} from '../../features/students/my-queries.ts';
import { AddressFields } from '../../features/students/student-fields.tsx';
import { PhotoControl } from '../../features/students/student-photo.tsx';
import { applyFieldErrors } from '../../lib/api-client.ts';
import { formatDate } from '../../lib/dates.ts';
import { formatInr } from '../../lib/format.ts';

const FIELDS = [
  'phone',
  'email',
  'parent.phone',
  'parent.email',
  'address.line1',
  'address.area',
  'address.city',
  'address.state',
  'address.pincode',
] as const;

const linkClasses = 'rounded-sm font-medium text-brand underline-offset-4 hover:underline';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="break-words text-ink">{children}</dd>
    </div>
  );
}

const valuesFrom = (profile: MyProfile): MyProfileUpdateFormValues => ({
  phone: profile.phone ?? '',
  email: profile.email ?? '',
  address: { ...profile.address },
  parent: { phone: profile.parent.phone, email: profile.parent.email ?? '' },
});

// The details a family may change themselves: phone numbers, emails and the address.
function ContactForm({ profile }: { profile: MyProfile }) {
  const update = useUpdateMyProfile();
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<MyProfileUpdateFormValues, unknown, MyProfileUpdateInput>({
    resolver: zodResolver(myProfileUpdateSchema),
    defaultValues: valuesFrom(profile),
  });
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = form;

  const onSubmit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        reset(valuesFrom(await update.mutateAsync(values)));
        toast.success('Contact details saved');
      } catch (error) {
        setProblem(applyFieldErrors(error, FIELDS, (field, issue) => setError(field, issue)));
      }
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Contact details</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        Keep these up to date: notices and fee reminders go to these numbers and addresses.
      </p>
      <FormProvider {...form}>
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-5 grid gap-5">
          {problem ? (
            <Notice tone="danger" title="The details were not saved">
              {problem}
            </Notice>
          ) : null}

          <fieldset className="grid gap-4">
            <legend className="mb-3 font-medium text-ink">Student</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Mobile (optional)"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                error={errors.phone?.message}
                {...register('phone')}
              />
              <Input
                label="Email (optional)"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                error={errors.email?.message}
                {...register('email')}
              />
            </div>
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-3 font-medium text-ink">
              {PARENT_RELATION_LABELS[profile.parent.relation]}: {profile.parent.name}
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Mobile"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                error={errors.parent?.phone?.message}
                {...register('parent.phone')}
              />
              <Input
                label="Email (optional)"
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                error={errors.parent?.email?.message}
                {...register('parent.email')}
              />
            </div>
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-3 font-medium text-ink">Address</legend>
            <AddressFields autoFill />
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              loading={isSubmitting}
              leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Save contact details
            </Button>
            {isDirty ? (
              <p role="status" className="text-sm text-ink-muted">
                You have changes that are not saved yet.
              </p>
            ) : null}
          </div>
        </form>
      </FormProvider>
    </Card>
  );
}

// "Profile" (/student/profile): the student's record at the academy. The academy's
// side (name, class, branch, courses) is read-only here; the contact details can be
// changed.
export function StudentProfilePage() {
  const query = useMyProfile();
  const setPhoto = useSetMyPhoto();
  const removePhoto = useRemoveMyPhoto();

  if (query.isPending) {
    return (
      <SkeletonGroup label="Loading your profile" className="mx-auto grid max-w-3xl gap-6">
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-80 rounded-card" />
      </SkeletonGroup>
    );
  }

  if (query.isError) {
    return (
      <Card padded={false} className="mx-auto max-w-3xl">
        <EmptyState
          tone="danger"
          icon={WifiOff}
          title="Your profile could not load"
          description="Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }

  const profile = query.data;

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <Card>
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-title font-semibold break-words text-ink">
              {profile.name}
            </h2>
            {profile.admissionNo ? (
              <Badge tone="brand" icon={null}>
                {profile.admissionNo}
              </Badge>
            ) : null}
          </div>
          <PhotoControl
            photo={profile.photo}
            name={profile.name}
            onPick={(file) => setPhoto.mutateAsync(file)}
            onRemove={() => removePhoto.mutateAsync()}
          />
        </div>
      </Card>

      <Card>
        <h3 className="font-display text-heading font-medium text-ink">At the academy</h3>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <Fact label="Admission number">{profile.admissionNo ?? 'Not given yet'}</Fact>
          <Fact label="Username">{profile.username}</Fact>
          <Fact label="Class">
            {profile.board}, class {profile.classLevel}
          </Fact>
          <Fact label="School">{profile.school}</Fact>
          <Fact label="Branch">
            {profile.branch.name}, {profile.branch.city}
          </Fact>
          <Fact label="Date of birth">{formatDate(profile.dateOfBirth)}</Fact>
        </dl>
        <p className="mt-4 text-sm text-ink-muted">
          To change any of these, ask your teacher. Your password and signed-in devices are under{' '}
          <Link to="/student/account" className={linkClasses}>
            Account and security
          </Link>
          .
        </p>
      </Card>

      <Card>
        <h3 className="font-display text-heading font-medium text-ink">My courses</h3>
        {profile.enrollments.length === 0 ? (
          <p className="mt-3 text-sm leading-6 text-ink-muted">
            You are not in a course yet. Your teacher will add your courses.
          </p>
        ) : (
          <>
            <ul className="mt-4 grid gap-2">
              {profile.enrollments.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                >
                  <Link to={`/student/materials/${item.courseId}`} className={linkClasses}>
                    {item.courseName}
                  </Link>
                  <span className="text-sm text-ink-muted tabular-nums">
                    {formatInr(item.monthlyFee)} a month
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line pt-3">
              <span className="text-sm text-ink-muted">Fees each month</span>
              <span className="font-medium text-ink tabular-nums">
                {formatInr(profile.monthlyTotal)}
              </span>
            </p>
          </>
        )}
      </Card>

      {/* The key rebuilds the form if a different student signs in on this device. */}
      <ContactForm key={profile.id} profile={profile} />
    </div>
  );
}
