import { useState } from 'react';
import { Button, Dialog, Notice, Textarea } from '../../components/ui/index.ts';
import { formatMeeting } from '../../lib/dates.ts';

interface CancelDialogProps {
  open: boolean;
  onClose: () => void;
  // When the meeting is, as the API sent it.
  startAt: string;
  // The admin must say why; a visitor may leave it out.
  reasonRequired?: boolean;
  // Who reads the reason, for the hint under the box.
  reasonHint: string;
  pending: boolean;
  problem: string | null;
  onConfirm: (reason: string) => void;
}

const REASON_LIMIT = 300;

// "Cancel this booking?" with a box for the reason. Used by the visitor's manage link,
// the student's list and the admin's drawer.
export function CancelDialog({
  open,
  onClose,
  startAt,
  reasonRequired = false,
  reasonHint,
  pending,
  problem,
  onConfirm,
}: CancelDialogProps) {
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);

  const confirm = (): void => {
    const text = reason.trim();
    if (reasonRequired && text.length < 3) {
      setMissing(true);
      return;
    }
    setMissing(false);
    onConfirm(text);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cancel this booking?"
      description={`${formatMeeting(startAt)}. The time goes back to being free for someone else.`}
      footer={
        <>
          <Button variant="ghost" data-autofocus onClick={onClose}>
            Keep the booking
          </Button>
          <Button variant="danger" loading={pending} onClick={confirm}>
            Cancel the booking
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        <Textarea
          label={reasonRequired ? 'Reason' : 'Reason (optional)'}
          rows={3}
          maxLength={REASON_LIMIT}
          hint={reasonHint}
          error={missing ? 'Say why in a few words, so the visitor knows.' : undefined}
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value)}
        />
      </div>
    </Dialog>
  );
}
