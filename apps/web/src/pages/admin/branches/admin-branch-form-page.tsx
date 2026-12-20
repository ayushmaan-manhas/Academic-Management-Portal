import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ExternalLink, MapPinOff, Save, Trash2, WifiOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import {
  branchInputSchema,
  type AdminBranch,
  type BranchFormValues,
  type BranchInput,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  Dialog,
  EmptyState,
  Input,
  Notice,
  Skeleton,
  SkeletonGroup,
  Switch,
  Textarea,
  toast,
} from '../../../components/ui/index.ts';
import {
  useAdminBranch,
  useCreateBranch,
  useDeleteBranch,
  useUpdateBranch,
} from '../../../features/branches/admin-branch-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { BranchAppointmentHours } from './branch-appointment-hours.tsx';
import { BranchPhotos } from './branch-photos.tsx';
import { BranchPinField } from './branch-pin-field.tsx';

const FIELDS = [
  'name',
  'description',
  'headTeacherName',
  'timingsText',
  'address.line1',
  'address.area',
  'address.city',
  'address.state',
  'address.pincode',
  'location',
  'phone',
  'whatsapp',
  'email',
] as const;

const backLinkClasses =
  'inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink';

function BackLink() {
  return (
    <Link to="/admin/branches" className={backLinkClasses}>
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
      All branches
    </Link>
  );
}

function valuesFrom(branch: AdminBranch | undefined): Partial<BranchFormValues> {
  if (!branch) {
    return {
      name: '',
      description: '',
      headTeacherName: '',
      timingsText: '',
      address: { line1: '', area: '', city: '', state: '', pincode: '' },
      phone: '',
      whatsapp: '',
      email: '',
      isActive: true,
    };
  }
  return {
    name: branch.name,
    description: branch.description,
    headTeacherName: branch.headTeacherName,
    timingsText: branch.timingsText,
    address: branch.address,
    location: branch.location,
    phone: branch.phone,
    whatsapp: branch.whatsapp ?? '',
    email: branch.email ?? '',
    isActive: branch.isActive,
  };
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">{title}</h3>
      {description ? <p className="mt-1 text-sm leading-6 text-ink-muted">{description}</p> : null}
      <div className="mt-5 grid gap-4">{children}</div>
    </Card>
  );
}

function BranchForm({ branch }: { branch?: AdminBranch }) {
  const navigate = useNavigate();
  const create = useCreateBranch();
  const update = useUpdateBranch(branch?.id ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BranchFormValues, unknown, BranchInput>({
    resolver: zodResolver(branchInputSchema),
    defaultValues: valuesFrom(branch),
  });

  const onSubmit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        if (branch) {
          const saved = await update.mutateAsync(values);
          reset(valuesFrom(saved));
          toast.success('Branch saved');
        } else {
          const saved = await create.mutateAsync(values);
          toast.success('Branch added. You can add its photos now.');
          void navigate(`/admin/branches/${saved.id}`, { replace: true });
        }
      } catch (error) {
        setProblem(
          applyFieldErrors(error, FIELDS, (field, fieldError) => setError(field, fieldError)),
        );
      }
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  // "Sector 17-C, Chandigarh 160017": the part of the address a map search understands.
  const addressText = (): string => {
    const { area, city, pincode } = getValues('address');
    return [area, [city, pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  };

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-6">
      {problem ? (
        <Notice tone="danger" title="The branch was not saved">
          {problem}
        </Notice>
      ) : null}

      <Section title="Details">
        <Input
          label="Branch name"
          hint="Usually the area, such as “Sector 17”"
          error={errors.name?.message}
          {...register('name')}
        />
        <Textarea
          label="About this branch (optional)"
          rows={3}
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Head teacher (optional)"
            error={errors.headTeacherName?.message}
            {...register('headTeacherName')}
          />
          <Input
            label="Timings (optional)"
            hint="For example: Monday to Saturday, 3 pm to 8 pm"
            error={errors.timingsText?.message}
            {...register('timingsText')}
          />
        </div>
      </Section>

      <Section title="Address">
        <Input
          label="Building and street"
          autoComplete="off"
          error={errors.address?.line1?.message}
          {...register('address.line1')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Area or sector"
            error={errors.address?.area?.message}
            {...register('address.area')}
          />
          <Input label="City" error={errors.address?.city?.message} {...register('address.city')} />
          <Input
            label="State"
            error={errors.address?.state?.message}
            {...register('address.state')}
          />
          <Input
            label="PIN code"
            inputMode="numeric"
            maxLength={6}
            error={errors.address?.pincode?.message}
            {...register('address.pincode')}
          />
        </div>
      </Section>

      <Section
        title="Place on the map"
        description="The pin decides where the branch appears on the website’s map and how “near me” measures the distance to it."
      >
        <Controller
          control={control}
          name="location"
          render={({ field }) => {
            const point = field.value ?? null;
            return (
              <BranchPinField
                value={point}
                onChange={(next) => field.onChange(next)}
                getAddressText={addressText}
                error={
                  errors.location
                    ? point
                      ? (errors.location.message ?? 'Move the pin to the branch.')
                      : 'Drop a pin on the map to show where the branch is.'
                    : undefined
                }
              />
            );
          }}
        />
      </Section>

      <Section title="Contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Phone"
            type="tel"
            inputMode="tel"
            hint="A mobile number, or a landline with its STD code"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <Input
            label="WhatsApp number (optional)"
            type="tel"
            inputMode="tel"
            error={errors.whatsapp?.message}
            {...register('whatsapp')}
          />
        </div>
        <Input
          label="Email (optional)"
          type="email"
          inputMode="email"
          error={errors.email?.message}
          {...register('email')}
        />
      </Section>

      <Section title="On the website">
        <Switch
          label="Show this branch on the website"
          description="Turn this off to hide the branch from the map and lists without deleting it."
          {...register('isActive')}
        />
      </Section>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          {branch ? 'Save changes' : 'Add branch'}
        </Button>
        <ButtonLink to="/admin/branches" variant="ghost" size="lg">
          Cancel
        </ButtonLink>
        {branch && isDirty ? (
          <p role="status" className="text-sm text-ink-muted">
            You have changes that are not saved yet.
          </p>
        ) : null}
      </div>
    </form>
  );
}

function DeleteBranch({ branch }: { branch: AdminBranch }) {
  const navigate = useNavigate();
  const remove = useDeleteBranch(branch.id);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = (): void => {
    setProblem(null);
    remove.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${branch.name} was deleted`);
        void navigate('/admin/branches', { replace: true });
      },
      onError: (error) =>
        setProblem(error instanceof ApiError ? error.message : 'The branch could not be deleted.'),
    });
  };

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Delete this branch</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        Deleting removes the branch and its photos for good. To take it off the website for a while,
        turn off “Show this branch on the website” instead.
      </p>
      <Button
        variant="danger"
        className="mt-4"
        onClick={() => setOpen(true)}
        leftIcon={<Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />}
      >
        Delete branch
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Delete ${branch.name}?`}
        description="The branch and its photos will be removed for good. This cannot be undone."
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setOpen(false)}>
              Keep the branch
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

// "Add a branch" (/admin/branches/new) and "Edit branch" (/admin/branches/:id).
export function AdminBranchFormPage() {
  const { id } = useParams();
  const query = useAdminBranch(id);

  if (!id) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <header>
          <h2 className="font-display text-title font-semibold text-ink">Add a branch</h2>
          <p className="mt-1 text-ink-muted">Photos can be added once the branch has been saved.</p>
        </header>
        <BranchForm />
      </div>
    );
  }

  if (query.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <SkeletonGroup label="Loading the branch" className="grid gap-6">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-64 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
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
            icon={missing ? MapPinOff : WifiOff}
            title={missing ? 'This branch was not found' : 'This branch could not load'}
            description={
              missing ? 'It may have been deleted.' : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/admin/branches">All branches</ButtonLink>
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

  const branch = query.data;
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <BackLink />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">{branch.name}</h2>
          <p className="mt-1 text-ink-muted">
            {branch.address.area}, {branch.address.city}
          </p>
        </div>
        {branch.isActive ? (
          <a
            href={`/centers/${branch.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-full text-sm font-medium text-brand underline-offset-4 hover:underline"
          >
            See it on the website
            <ExternalLink aria-hidden="true" className="size-4" strokeWidth={1.5} />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </header>
      {/* The key rebuilds the form when a different branch is opened. */}
      <BranchForm key={branch.id} branch={branch} />
      <BranchAppointmentHours key={`hours-${branch.id}`} branch={branch} />
      <BranchPhotos branch={branch} />
      <DeleteBranch branch={branch} />
    </div>
  );
}
