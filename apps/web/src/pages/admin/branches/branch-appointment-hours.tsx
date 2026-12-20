import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarOff, Clock, Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import {
  appointmentHoursSchema,
  MAX_BLOCKED_DATES,
  MAX_WEEKLY_HOURS,
  WEEKDAY_NAMES,
  type AdminBranch,
  type AppointmentHours,
  type AppointmentHoursFormValues,
} from '@study-shack/shared';
import {
  Button,
  Card,
  DatePicker,
  Input,
  Notice,
  Select,
  toast,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { useSaveAppointmentHours } from '../../../features/appointments/appointment-queries.ts';
import { applyFieldErrors } from '../../../lib/api-client.ts';
import { formatTimeOfDay, todayInIst } from '../../../lib/dates.ts';

const WEEKDAYS: ReadonlyArray<SelectOption> = WEEKDAY_NAMES.map((name, index) => ({
  value: String(index),
  label: name,
}));

// Every quarter of an hour from 6 am to 10 pm.
const TIMES: ReadonlyArray<SelectOption> = Array.from({ length: 65 }, (_, index) => {
  const minutes = 6 * 60 + index * 15;
  const value = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { value, label: formatTimeOfDay(value) };
});

// A time saved some other way (say 05:40) is still shown, in its place in the list.
function timesWith(value: string): ReadonlyArray<SelectOption> {
  if (value === '' || TIMES.some((option) => option.value === value)) return TIMES;
  return [...TIMES, { value, label: formatTimeOfDay(value) }].sort((a, b) =>
    a.value.localeCompare(b.value),
  );
}

const valuesFrom = (branch: AdminBranch): AppointmentHoursFormValues => ({
  weekly: branch.appointmentHours.weekly.map((entry) => ({ ...entry })),
  blockedDates: branch.appointmentHours.blockedDates.map((entry) => ({ ...entry })),
});

type FieldName =
  | `weekly.${number}.weekday`
  | `weekly.${number}.start`
  | `weekly.${number}.end`
  | `blockedDates.${number}.date`
  | `blockedDates.${number}.reason`;

// When the teacher takes meetings at this branch: hours for each day of the week, and
// single days off. The website's Book a visit page offers times only inside these hours.
export function BranchAppointmentHours({ branch }: { branch: AdminBranch }) {
  const save = useSaveAppointmentHours(branch.id);
  const [problem, setProblem] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<AppointmentHoursFormValues, unknown, AppointmentHours>({
    resolver: zodResolver(appointmentHoursSchema),
    defaultValues: valuesFrom(branch),
  });
  // useFieldArray keeps a list of rows in the form: add one, remove one, and each row
  // keeps its own values and errors.
  const weekly = useFieldArray({ control, name: 'weekly' });
  const blocked = useFieldArray({ control, name: 'blockedDates' });

  const onSubmit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        const saved = await save.mutateAsync(values);
        reset(valuesFrom(saved));
        toast.success('Appointment hours saved');
      } catch (error) {
        // The server names the row at fault ("weekly.2.start"), for example when these
        // hours overlap another branch's.
        const fields: FieldName[] = [
          ...values.weekly.flatMap((_, index): FieldName[] => [
            `weekly.${index}.weekday`,
            `weekly.${index}.start`,
            `weekly.${index}.end`,
          ]),
          ...values.blockedDates.flatMap((_, index): FieldName[] => [
            `blockedDates.${index}.date`,
            `blockedDates.${index}.reason`,
          ]),
        ];
        const message = applyFieldErrors(error, fields, (field, fieldError) =>
          setError(field, fieldError),
        );
        setProblem(message ?? 'Some rows need a look. Each one is marked below.');
      }
    },
    () => setProblem('Some rows need a look. Each one is marked below.'),
  );

  const addHours = (): void => {
    // A new row follows on from the last one: the same times on the next day.
    const last = weekly.fields.at(-1);
    weekly.append({
      weekday: last ? (last.weekday + 1) % 7 : 1,
      start: last?.start ?? '16:00',
      end: last?.end ?? '19:00',
    });
  };

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Appointment hours</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        When you take meetings at this branch. Visitors can book only inside these hours. You are
        one person, so hours here cannot overlap your hours at another branch.
      </p>

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-5 grid gap-8">
        {problem ? (
          <Notice tone="danger" title="The hours were not saved">
            {problem}
          </Notice>
        ) : null}

        <section aria-labelledby="weekly-hours-title" className="grid gap-4">
          <h4 id="weekly-hours-title" className="text-sm font-medium text-ink">
            Every week
          </h4>
          {weekly.fields.length === 0 ? (
            <p className="flex items-start gap-3 rounded-control border border-dashed border-line p-4 text-sm leading-6 text-ink-muted">
              <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={1.5} />
              No hours yet, so this branch offers no times on the Book a visit page.
            </p>
          ) : (
            <ul className="grid gap-4">
              {weekly.fields.map((row, index) => (
                <li
                  key={row.id}
                  className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start sm:border-0 sm:p-0"
                >
                  <Controller
                    control={control}
                    name={`weekly.${index}.weekday`}
                    render={({ field }) => (
                      <Select
                        label="Day"
                        value={String(field.value)}
                        onChange={(value) => field.onChange(Number(value))}
                        options={WEEKDAYS}
                        error={errors.weekly?.[index]?.weekday?.message}
                      />
                    )}
                  />
                  <Controller
                    control={control}
                    name={`weekly.${index}.start`}
                    render={({ field }) => (
                      <Select
                        label="From"
                        value={field.value}
                        onChange={field.onChange}
                        options={timesWith(field.value)}
                        error={errors.weekly?.[index]?.start?.message}
                      />
                    )}
                  />
                  <Controller
                    control={control}
                    name={`weekly.${index}.end`}
                    render={({ field }) => (
                      <Select
                        label="To"
                        value={field.value}
                        onChange={field.onChange}
                        options={timesWith(field.value)}
                        error={errors.weekly?.[index]?.end?.message}
                      />
                    )}
                  />
                  <Button
                    variant="ghost"
                    onClick={() => weekly.remove(index)}
                    leftIcon={<Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />}
                    className="justify-self-start sm:mt-1.5"
                  >
                    <span className="sm:sr-only">
                      Remove<span className="sr-only"> hours row {index + 1}</span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button
            variant="secondary"
            onClick={addHours}
            disabled={weekly.fields.length >= MAX_WEEKLY_HOURS}
            leftIcon={<Plus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            className="justify-self-start"
          >
            Add hours
          </Button>
        </section>

        <section aria-labelledby="days-off-title" className="grid gap-4">
          <div>
            <h4 id="days-off-title" className="text-sm font-medium text-ink">
              Days off
            </h4>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              Single days when you take no meetings here, such as a holiday. Visitors see the
              reason.
            </p>
          </div>
          {blocked.fields.length > 0 ? (
            <ul className="grid gap-4">
              {blocked.fields.map((row, index) => (
                <li
                  key={row.id}
                  className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-start sm:border-0 sm:p-0"
                >
                  <Controller
                    control={control}
                    name={`blockedDates.${index}.date`}
                    render={({ field }) => (
                      <DatePicker
                        label="Date"
                        value={field.value}
                        onChange={field.onChange}
                        min={todayInIst()}
                        error={errors.blockedDates?.[index]?.date?.message}
                      />
                    )}
                  />
                  <Input
                    label="Reason (optional)"
                    maxLength={120}
                    error={errors.blockedDates?.[index]?.reason?.message}
                    {...register(`blockedDates.${index}.reason`)}
                  />
                  <Button
                    variant="ghost"
                    onClick={() => blocked.remove(index)}
                    leftIcon={<Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />}
                    className="justify-self-start sm:mt-1.5"
                  >
                    <span className="sm:sr-only">
                      Remove<span className="sr-only"> day off {index + 1}</span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => blocked.append({ date: '', reason: '' })}
            disabled={blocked.fields.length >= MAX_BLOCKED_DATES}
            leftIcon={<CalendarOff aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            className="justify-self-start"
          >
            Add a day off
          </Button>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            loading={isSubmitting}
            disabled={!isDirty}
            leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Save hours
          </Button>
          {isDirty ? (
            <p role="status" className="text-sm text-ink-muted">
              You have changes that are not saved yet.
            </p>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
