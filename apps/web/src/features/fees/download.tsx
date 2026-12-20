import { Download } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, toast } from '../../components/ui/index.ts';
import type { ButtonSize, ButtonVariant } from '../../components/ui/button.tsx';
import { ApiError, apiGetBlob } from '../../lib/api-client.ts';

// Saves a private file (a receipt, a statement) to the device.
//
// A plain link cannot do it: the browser would ask for the file without the login.
// So the file is fetched with the login, and a link to those bytes in memory is
// "clicked" by the page, which starts an ordinary download under the given name.
export async function downloadFile(path: string, fileName: string): Promise<void> {
  const blob = await apiGetBlob(path);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser needs the address for a moment after the click; then free the memory.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

interface DownloadButtonProps {
  // The file's address under /api/v1, as the API gives it ("/files/payments/…/receipt.pdf").
  path: string;
  fileName: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  // Called once the file is saved, e.g. to close a dialog.
  onDone?: () => void;
  className?: string;
}

// A button that downloads a private file, with a spinner while it arrives.
export function DownloadButton({
  path,
  fileName,
  children,
  variant = 'secondary',
  size = 'md',
  onDone,
  className,
}: DownloadButtonProps) {
  const [busy, setBusy] = useState(false);

  const handleClick = (): void => {
    setBusy(true);
    downloadFile(path, fileName)
      .then(() => onDone?.())
      .catch((error: unknown) => {
        toast.error('The file could not be downloaded', {
          description:
            error instanceof ApiError ? error.message : 'Check your connection and try again.',
        });
      })
      .finally(() => setBusy(false));
  };

  return (
    <Button
      variant={variant}
      size={size}
      loading={busy}
      onClick={handleClick}
      {...(className ? { className } : {})}
      leftIcon={
        <Download
          aria-hidden="true"
          className={size === 'sm' ? 'size-4' : 'size-5'}
          strokeWidth={1.5}
        />
      }
    >
      {children}
    </Button>
  );
}

export const receiptFileName = (receiptNo: string): string => `receipt-${receiptNo}.pdf`;
