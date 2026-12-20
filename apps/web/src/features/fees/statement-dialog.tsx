import { useState } from 'react';
import { financialYearOf } from '@study-shack/shared';
import { Button, DatePicker, Dialog, Notice } from '../../components/ui/index.ts';
import { formatDate, todayInIst } from '../../lib/dates.ts';
import { useOpenKey } from '../../lib/use-open-key.ts';
import { DownloadButton } from './download.tsx';

interface StatementDialogProps {
  open: boolean;
  onClose: () => void;
  // The statement's address under /api/v1, without the dates: "/me/statement.pdf".
  path: string;
  // The start of the saved file's name: "fee-statement" or "fee-statement-SS-2026-0001".
  filePrefix: string;
  // Whose statement it is, for the admin: "Meera Sharma". Left out for the student's own.
  studentName?: string;
}

function RangeForm({
  path,
  filePrefix,
  onClose,
}: Pick<StatementDialogProps, 'path' | 'filePrefix' | 'onClose'>) {
  // A statement usually covers India's financial year, 1 April to 31 March.
  const [range, setRange] = useState(() => financialYearOf(todayInIst()));
  const backwards = range.from > range.to;

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <DatePicker
          label="From"
          value={range.from}
          onChange={(from) => setRange((current) => ({ ...current, from }))}
        />
        <DatePicker
          label="To"
          value={range.to}
          onChange={(to) => setRange((current) => ({ ...current, to }))}
        />
      </div>
      {backwards ? (
        <Notice tone="danger">The end date cannot be before the start date.</Notice>
      ) : (
        <p className="text-sm leading-6 text-ink-muted">
          Every fee due from {formatDate(range.from)} to {formatDate(range.to)}, with what has been
          paid and what is still open. It is a PDF you can print or forward.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        {backwards ? null : (
          <DownloadButton
            variant="primary"
            path={`${path}?from=${range.from}&to=${range.to}`}
            fileName={`${filePrefix}-${range.from}-to-${range.to}.pdf`}
            onDone={onClose}
          >
            Download statement
          </DownloadButton>
        )}
      </div>
    </div>
  );
}

// Picks the dates for a fee statement and downloads it.
export function StatementDialog({
  open,
  onClose,
  path,
  filePrefix,
  studentName,
}: StatementDialogProps) {
  const key = useOpenKey(open);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={studentName ? `Fee statement for ${studentName}` : 'Fee statement'}
      description="Choose the dates it should cover."
    >
      <RangeForm key={key} path={path} filePrefix={filePrefix} onClose={onClose} />
    </Dialog>
  );
}
