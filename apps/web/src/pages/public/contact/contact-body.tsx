import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowRight,
  Clock,
  CircleHelp,
  Mail,
  MapPin,
  MapPinOff,
  MessageCircle,
  Phone,
  Send,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import {
  contactFormSchema,
  type ContactFormInput,
  type ContactFormValues,
  type PublicBranch,
} from '@study-shack/shared';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Notice,
  Select,
  Skeleton,
  SkeletonGroup,
  Textarea,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { addressLine, useAcademy, useBranches } from '../../../features/branches/branch-queries.ts';
import { LazyBranchMap } from '../../../features/branches/map/lazy-map.tsx';
import { apiPost, applyFieldErrors } from '../../../lib/api-client.ts';
import { formatPhone, telHref, whatsappHref } from '../../../lib/format.ts';
import { Reveal } from '../../../motion/reveal.tsx';
import { StatusFigure } from '../../auth/status-figure.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';

// The Select needs a real value for "no branch"; the form itself stores an empty string.
const NO_BRANCH = 'none';
const FIELDS = ['name', 'phone', 'email', 'branchId', 'subject', 'message'] as const;
const MESSAGE_LIMIT = 2000;

const emptyForm: ContactFormValues = {
  name: '',
  phone: '',
  email: '',
  branchId: '',
  subject: '',
  message: '',
  website: '',
};

const contactLinkClasses =
  'inline-flex items-center gap-2 rounded-sm text-ink underline-offset-4 hover:underline';

function ContactForm({ branches }: { branches: ReadonlyArray<PublicBranch> | undefined }) {
  const [params] = useSearchParams();
  const wantedBranch = params.get('branch') ?? '';
  const [sentTo, setSentTo] = useState<{ name: string; email: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<ContactFormValues, unknown, ContactFormInput>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: emptyForm,
  });

  // Arriving from a branch page ("Ask about a visit"), that branch is chosen already.
  // It waits for the branch list, so an id that is not a real branch is ignored.
  useEffect(() => {
    if (!wantedBranch || dirtyFields.branchId) return;
    if (branches?.some((branch) => branch.id === wantedBranch)) {
      setValue('branchId', wantedBranch);
    }
  }, [wantedBranch, branches, dirtyFields.branchId, setValue]);

  const branchOptions: SelectOption[] = [
    { value: NO_BRANCH, label: 'No particular branch' },
    ...(branches ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.name}, ${branch.address.city}`,
    })),
  ];

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await apiPost('/contact', values, { auth: false });
      setSentTo({ name: values.name, email: values.email });
      reset(emptyForm);
    } catch (error) {
      setProblem(
        applyFieldErrors(error, FIELDS, (field, fieldError) => setError(field, fieldError)),
      );
    }
  });

  if (sentTo) {
    return (
      <Card className="h-full">
        <div role="status" className="grid justify-items-center gap-4 py-8 text-center">
          <StatusFigure kind="envelope" />
          <h2 className="font-display text-heading font-medium text-ink">
            Thank you, {sentTo.name}. Your message is with us.
          </h2>
          <p className="max-w-md leading-7 text-ink-muted">
            We have emailed a copy to <span className="font-medium text-ink">{sentTo.email}</span>.
            The teacher will reply by email or phone. If the copy does not arrive, look in the spam
            folder.
          </p>
          <Button variant="secondary" onClick={() => setSentTo(null)}>
            Send another message
          </Button>
        </div>
      </Card>
    );
  }

  const messageLength = watch('message').length;

  return (
    <Card>
      <h2 className="font-display text-heading font-medium text-ink">Send us a message</h2>
      <p className="mt-1 text-sm text-ink-muted">Every field is needed except the branch.</p>

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-6 grid gap-4">
        {problem ? (
          <Notice tone="danger" title="Your message was not sent">
            {problem}
          </Notice>
        ) : null}

        <Input
          label="Your name"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            hint="A 10-digit mobile number"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <Input
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            hint="We reply to this address"
            error={errors.email?.message}
            {...register('email')}
          />
        </div>
        <Controller
          control={control}
          name="branchId"
          render={({ field }) => (
            <Select
              label="Branch (optional)"
              name={field.name}
              value={typeof field.value === 'string' && field.value ? field.value : NO_BRANCH}
              onChange={(value) => field.onChange(value === NO_BRANCH ? '' : value)}
              options={branchOptions}
              error={errors.branchId?.message}
            />
          )}
        />
        <Input label="Subject" error={errors.subject?.message} {...register('subject')} />
        <Textarea
          label="Message"
          rows={6}
          maxLength={MESSAGE_LIMIT}
          hint={`${messageLength} of ${MESSAGE_LIMIT} characters`}
          error={errors.message?.message}
          {...register('message')}
        />

        {/* A "honeypot". People never see or reach this field; programs that fill in
            every field do, and the server quietly drops their message. */}
        <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
          <label>
            Website
            <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
          </label>
        </div>

        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          className="justify-self-start"
        >
          Send message
        </Button>
      </form>
    </Card>
  );
}

// The academy's own phone, email and address, from the admin's Settings screen.
function AcademyDetails() {
  const academy = useAcademy();

  if (academy.isPending) {
    return (
      <SkeletonGroup label="Loading the contact details" className="grid gap-3">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-5 w-40" />
      </SkeletonGroup>
    );
  }

  const contact = academy.data?.contact;
  const nothing = !contact || (!contact.phone && !contact.email && !contact.address);
  if (academy.isError || nothing) {
    return (
      <p className="leading-7 text-ink-muted">
        Use the form, or call the branch nearest to you. Every branch is listed below.
      </p>
    );
  }

  return (
    <ul className="grid gap-3">
      {contact.phone ? (
        <li>
          <a href={telHref(contact.phone)} className={contactLinkClasses}>
            <Phone aria-hidden="true" className="size-5 text-brand" strokeWidth={1.5} />
            {formatPhone(contact.phone)}
          </a>
        </li>
      ) : null}
      {contact.email ? (
        <li>
          <a href={`mailto:${contact.email}`} className={`${contactLinkClasses} break-all`}>
            <Mail aria-hidden="true" className="size-5 shrink-0 text-brand" strokeWidth={1.5} />
            {contact.email}
          </a>
        </li>
      ) : null}
      {contact.address ? (
        <li className="flex items-start gap-2 whitespace-pre-line text-ink">
          <MapPin
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-brand"
            strokeWidth={1.5}
          />
          {contact.address}
        </li>
      ) : null}
    </ul>
  );
}

function BranchContact({
  branch,
  selected,
  onShow,
}: {
  branch: PublicBranch;
  selected: boolean;
  onShow: () => void;
}) {
  return (
    <Card
      id={`contact-branch-${branch.id}`}
      className={`h-full scroll-mt-32 outline-2 outline-offset-2 transition-[outline-color] duration-200 ${
        selected ? 'outline-brand' : 'outline-transparent'
      }`}
    >
      <p className="text-xs font-medium tracking-wider text-brand uppercase">
        {branch.address.city}
      </p>
      <h3 className="mt-1 font-display text-heading font-medium text-ink">
        <Link
          to={`/centers/${branch.slug}`}
          className="rounded-sm underline-offset-4 hover:underline"
        >
          {branch.name}
        </Link>
      </h3>
      <ul className="mt-4 grid gap-2.5 text-sm">
        <li className="flex items-start gap-2 text-ink-muted">
          <MapPin
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-brand"
            strokeWidth={1.5}
          />
          {addressLine(branch)}
        </li>
        {branch.timingsText ? (
          <li className="flex items-start gap-2 text-ink-muted">
            <Clock
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-brand"
              strokeWidth={1.5}
            />
            {branch.timingsText}
          </li>
        ) : null}
        <li>
          <a href={telHref(branch.phone)} className={contactLinkClasses}>
            <Phone aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
            {formatPhone(branch.phone)}
          </a>
        </li>
        {branch.whatsapp ? (
          <li>
            <a
              href={whatsappHref(branch.whatsapp)}
              target="_blank"
              rel="noreferrer"
              className={contactLinkClasses}
            >
              <MessageCircle aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
              WhatsApp
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        ) : null}
        {branch.email ? (
          <li>
            <a href={`mailto:${branch.email}`} className={`${contactLinkClasses} break-all`}>
              <Mail aria-hidden="true" className="size-4 shrink-0 text-brand" strokeWidth={1.5} />
              {branch.email}
            </a>
          </li>
        ) : null}
      </ul>
      <Button variant="ghost" size="sm" className="mt-4 -ml-3" onClick={onShow}>
        Show on the map
        <span className="sr-only">: {branch.name}</span>
      </Button>
    </Card>
  );
}

// Everything on Contact us below the heading: the form, the academy's details and the
// branches. The heading itself is in contact-page.tsx, which comes with the first download.
export function ContactBody() {
  const branches = useBranches();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const showOnMap = (id: string): void => {
    setSelectedId(id);
    document.getElementById('contact-map')?.scrollIntoView({ block: 'center' });
  };
  const showInList = (id: string): void => {
    setSelectedId(id);
    document.getElementById(`contact-branch-${id}`)?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
        <Reveal>
          <ContactForm branches={branches.data} />
        </Reveal>

        <div className="grid gap-6">
          <Reveal delay={0.08}>
            <Card>
              <h2 className="font-display text-heading font-medium text-ink">Reach us directly</h2>
              <div className="mt-4">
                <AcademyDetails />
              </div>
            </Card>
          </Reveal>
          <Reveal delay={0.14}>
            <Card>
              <span className="glass grid size-12 place-items-center rounded-full text-brand">
                <CircleHelp aria-hidden="true" className="size-6" strokeWidth={1.5} />
              </span>
              <h2 className="mt-4 font-display text-heading font-medium text-ink">
                A quick answer may be waiting
              </h2>
              <p className="mt-2 leading-7 text-ink-muted">
                How fees are paid, whether parents get a login, what happens after a missed class.
              </p>
              <Link
                to="/#faq"
                className="mt-4 inline-flex items-center gap-2 rounded-full font-medium text-brand underline-offset-4 hover:underline"
              >
                Read the common questions
                <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Link>
            </Card>
          </Reveal>
        </div>
      </div>

      <section aria-labelledby="contact-branches-title" className="mt-24 sm:mt-32">
        <SectionHeading
          id="contact-branches-title"
          eyebrow="Our branches"
          title="Call or visit a branch."
          lead="Each branch has its own phone number and hours."
        />

        <div className="mt-10">
          {branches.isPending ? (
            <SkeletonGroup
              label="Loading the branches"
              className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
            >
              <Skeleton className="h-56 rounded-card" />
              <Skeleton className="h-56 rounded-card" />
              <Skeleton className="h-56 rounded-card max-md:hidden" />
            </SkeletonGroup>
          ) : branches.isError ? (
            <div className="glass rounded-card">
              <EmptyState
                tone="danger"
                icon={WifiOff}
                title="The branches could not load"
                description="Check your connection and try again."
                action={
                  <Button variant="secondary" onClick={() => void branches.refetch()}>
                    Try again
                  </Button>
                }
              />
            </div>
          ) : branches.data.length === 0 ? (
            <div className="glass rounded-card">
              <EmptyState
                icon={MapPinOff}
                title="Branches will appear here soon"
                description="Until then, use the form above and we will tell you the nearest one."
              />
            </div>
          ) : (
            <>
              <div id="contact-map" className="scroll-mt-32">
                <LazyBranchMap
                  branches={branches.data}
                  selectedId={selectedId}
                  onSelect={showInList}
                  label="Map of every Study Shack branch"
                  className="h-80 shadow-soft sm:h-[26rem]"
                />
              </div>
              <ul className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {branches.data.map((branch) => (
                  <li key={branch.id}>
                    <BranchContact
                      branch={branch}
                      selected={branch.id === selectedId}
                      onShow={() => showOnMap(branch.id)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </>
  );
}
