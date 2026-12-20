import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  RULE_BODY_MAX,
  ruleInputSchema,
  type Rule,
  type RuleFormValues,
  type RuleInput,
} from '@study-shack/shared';
import { Button, Dialog, Notice, Switch, Textarea, toast } from '../../../components/ui/index.ts';
import {
  useCreateRule,
  useUpdateRule,
  type RuleChange,
} from '../../../features/rules/rule-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { useOpenKey } from '../../../lib/use-open-key.ts';

const FIELDS = ['title', 'body'] as const;

interface RuleFormProps {
  formId: string;
  rule: Rule | null;
  save: (input: RuleInput) => Promise<RuleChange>;
  onDone: () => void;
}

function RuleForm({ formId, rule, save, onDone }: RuleFormProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<RuleFormValues, unknown, RuleInput>({
    resolver: zodResolver(ruleInputSchema),
    defaultValues: {
      title: rule?.title ?? '',
      body: rule?.body ?? '',
      isActive: rule?.isActive ?? true,
      notify: false,
    },
  });
  const shown = useWatch({ control, name: 'isActive' });

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const { notified } = await save({ ...values, notify: values.isActive && values.notify });
      toast.success(rule ? 'Rule saved' : 'Rule added', {
        description:
          notified > 0
            ? notified === 1
              ? 'One student was told that the rules have changed.'
              : `${notified} students were told that the rules have changed.`
            : values.isActive
              ? 'Students see it in their portal.'
              : 'It is hidden from students.',
      });
      onDone();
    } catch (error) {
      if (applyFieldErrors(error, FIELDS, setError)) return;
      setProblem(error instanceof ApiError ? error.message : 'The rule could not be saved.');
    }
  });

  return (
    <form
      id={formId}
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        // A form inside a dialog must not hand its submit on to a form around it.
        event.stopPropagation();
        void onSubmit(event);
      }}
    >
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      <Textarea
        label="The rule"
        rows={2}
        data-autofocus
        error={errors.title?.message}
        hint="One sentence that says what is expected."
        {...register('title')}
      />
      <Textarea
        label="More about it (optional)"
        rows={4}
        maxLength={RULE_BODY_MAX}
        error={errors.body?.message}
        hint="Why the rule is there, or what happens if it is not kept."
        {...register('body')}
      />
      <Switch
        label="Show this rule to students"
        description="Turn it off to keep a rule without showing it, for example while you are still writing it."
        {...register('isActive', {
          // A hidden rule is no news for students.
          onChange: (event: { target: { checked: boolean } }) => {
            if (!event.target.checked) setValue('notify', false);
          },
        })}
      />
      <Switch
        label="Tell every student that the rules have changed"
        description="Each student gets a notification with a link to the rules."
        disabled={!shown}
        {...register('notify')}
      />
    </form>
  );
}

interface RuleFormDialogProps {
  open: boolean;
  onClose: () => void;
  // The rule to edit. Null adds a new one.
  rule: Rule | null;
}

// Add or edit one rule. The request lives here, not in the form, so the button in the
// dialog's footer can show that it is running.
export function RuleFormDialog({ open, onClose, rule }: RuleFormDialogProps) {
  const formId = useId();
  const openKey = useOpenKey(open);
  const create = useCreateRule();
  const update = useUpdateRule();
  const busy = create.isPending || update.isPending;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={rule ? 'Edit the rule' : 'Add a rule'}
      description={
        rule ? 'Students see the new wording at once.' : 'It goes to the end of the list.'
      }
      className="w-[min(36rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={busy}>
            {rule ? 'Save the rule' : 'Add the rule'}
          </Button>
        </>
      }
    >
      <RuleForm
        key={`${rule?.id ?? 'new'}-${openKey}`}
        formId={formId}
        rule={rule}
        save={(input) =>
          rule ? update.mutateAsync({ id: rule.id, input }) : create.mutateAsync(input)
        }
        onDone={onClose}
      />
    </Dialog>
  );
}
