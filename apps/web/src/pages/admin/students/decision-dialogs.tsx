import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, CircleX } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  rejectRegistrationSchema,
  type AdminStudent,
  type RejectRegistrationInput,
} from '@study-shack/shared';
import { Button, Dialog, Notice, Textarea, toast } from '../../../components/ui/index.ts';
import {
  useApproveRegistration,
  useRejectRegistration,
} from '../../../features/students/student-queries.ts';
import { applyFieldErrors } from '../../../lib/api-client.ts';
import { EnrollmentForm } from './enrollment-form.tsx';

interface DecisionDialogProps {
  student: AdminStudent;
  open: boolean;
  onClose: () => void;
}

// Approve a registration, with the student's courses and fees in the same step.
export function ApproveDialog({ student, open, onClose }: DecisionDialogProps) {
  const approve = useApproveRegistration(student.id);
  const formId = useId();
  // A new key each time the dialog opens gives an empty form, and keeps the old one
  // in place while the dialog animates away.
  const [formKey, setFormKey] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFormKey((key) => key + 1);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Approve ${student.name}?`}
      description="They get an admission number and can sign in straight away. Their courses can be given now, or later from this page."
      className="w-[min(44rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={approve.isPending}
            leftIcon={<CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Approve
          </Button>
        </>
      }
    >
      <EnrollmentForm
        key={formKey}
        id={formId}
        branchId={student.branch.id}
        current={[]}
        problemTitle="The registration was not approved"
        onSubmit={async (choices) => {
          const saved = await approve.mutateAsync(choices);
          toast.success(`${saved.name} is approved, as ${saved.admissionNo ?? 'a student'}`);
          onClose();
        }}
      />
    </Dialog>
  );
}

function RejectForm({
  student,
  formId,
  onDone,
  reject,
}: {
  student: AdminStudent;
  formId: string;
  onDone: () => void;
  reject: ReturnType<typeof useRejectRegistration>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RejectRegistrationInput>({
    resolver: zodResolver(rejectRegistrationSchema),
    defaultValues: { reason: '' },
  });

  const submit = handleSubmit(async ({ reason }) => {
    setProblem(null);
    try {
      await reject.mutateAsync(reason);
      toast.success(`${student.name}'s registration was rejected`);
      onDone();
    } catch (error) {
      setProblem(applyFieldErrors(error, ['reason'], (field, issue) => setError(field, issue)));
    }
  });

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.stopPropagation();
        void submit(event);
      }}
      noValidate
      className="grid gap-4"
    >
      {problem ? (
        <Notice tone="danger" title="The registration was not rejected">
          {problem}
        </Notice>
      ) : null}
      <Textarea
        label="Reason"
        rows={3}
        data-autofocus
        hint="The family reads this in their email, so write it for them."
        error={errors.reason?.message}
        {...register('reason')}
      />
    </form>
  );
}

// Reject a registration. The family is told why by email.
export function RejectDialog({ student, open, onClose }: DecisionDialogProps) {
  const reject = useRejectRegistration(student.id);
  const formId = useId();
  const [formKey, setFormKey] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFormKey((key) => key + 1);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Reject ${student.name}'s registration?`}
      description="The account stays unable to sign in. You can still approve it later."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it waiting
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="danger"
            loading={reject.isPending}
            leftIcon={<CircleX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Reject registration
          </Button>
        </>
      }
    >
      <RejectForm
        key={formKey}
        student={student}
        formId={formId}
        reject={reject}
        onDone={onClose}
      />
    </Dialog>
  );
}
