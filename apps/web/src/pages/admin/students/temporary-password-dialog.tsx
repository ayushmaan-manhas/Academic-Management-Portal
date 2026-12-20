import { Copy, MailCheck } from 'lucide-react';
import type { TemporaryPassword } from '@study-shack/shared';
import { Button, Dialog, Notice, toast } from '../../../components/ui/index.ts';

interface TemporaryPasswordDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  username: string;
  // Kept by the caller while the dialog animates away.
  result: TemporaryPassword | null;
}

// Shows a temporary password, once. Only its hash is stored, so after this dialog
// closes nobody can read it again; the admin can only make a new one.
export function TemporaryPasswordDialog({
  open,
  onClose,
  title,
  username,
  result,
}: TemporaryPasswordDialogProps) {
  const copy = (): void => {
    if (!result) return;
    navigator.clipboard
      .writeText(`Username: ${username}\nTemporary password: ${result.temporaryPassword}`)
      .then(() => toast.success('Copied'))
      .catch(() => toast.error('Could not copy. Select the text and copy it by hand.'));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description="Give these to the family now. The student will be asked to choose their own password the first time they sign in."
      footer={
        <>
          <Button
            variant="secondary"
            onClick={copy}
            leftIcon={<Copy aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Copy both
          </Button>
          <Button data-autofocus onClick={onClose}>
            I have noted it
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <dl className="grid gap-3 rounded-control border border-line bg-surface-sunken/60 p-4">
          <div>
            <dt className="text-sm text-ink-muted">Username</dt>
            <dd className="font-mono text-lg break-all text-ink select-all">{username}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">Temporary password</dt>
            <dd className="font-mono text-lg tracking-wider break-all text-ink select-all">
              {result?.temporaryPassword ?? ''}
            </dd>
          </div>
        </dl>
        <Notice tone="warning" title="This is the only time it is shown">
          The password is not kept anywhere it can be read. If it is lost, reset it again.
        </Notice>
        {result && result.emailedTo.length > 0 ? (
          <Notice tone="success" icon={MailCheck} title="Also on its way by email">
            To {result.emailedTo.join(' and ')}.
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}
