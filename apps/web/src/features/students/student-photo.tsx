import { Camera, CircleAlert, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { STUDENT_PHOTO_MAX_MB, type StudentPhoto as Photo } from '@study-shack/shared';
import { Avatar, Button, toast } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api-client.ts';
import { PHOTO_TYPES } from '../courses/material-photos.ts';
import { PrivateImage } from '../courses/private-image.tsx';

// A student's round photo, or their initials when there is none. The photo is a
// private file, so it is shown through PrivateImage (fetched with the login).
export function StudentPhoto({ photo, name }: { photo: Photo | null; name: string }) {
  if (!photo) return <Avatar name={name} size="lg" />;
  return (
    <span className="inline-flex size-16 shrink-0 rounded-full bg-aurora p-0.5">
      <PrivateImage
        url={photo.url}
        alt={`Photo of ${name}`}
        width={photo.width}
        height={photo.height}
        className="size-full rounded-full"
      />
    </span>
  );
}

interface PhotoControlProps {
  photo: Photo | null;
  name: string;
  // Each returns a promise that settles when the server has answered.
  onPick: (file: File) => Promise<unknown>;
  onRemove: () => Promise<unknown>;
}

// The photo with its two buttons: choose a new one, or remove it.
export function PhotoControl({ photo, name, onPick, onRemove }: PhotoControlProps) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'saving' | 'removing' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const run = (kind: 'saving' | 'removing', work: Promise<unknown>, done: string): void => {
    setBusy(kind);
    setProblem(null);
    work
      .then(() => toast.success(done))
      .catch((error: unknown) =>
        setProblem(error instanceof ApiError ? error.message : 'That did not work. Try again.'),
      )
      .finally(() => setBusy(null));
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (!file) return;
    if (file.size > STUDENT_PHOTO_MAX_MB * 1024 * 1024) {
      setProblem(`That photo is larger than ${STUDENT_PHOTO_MAX_MB} MB. Choose a smaller one.`);
      return;
    }
    run('saving', onPick(file), 'Photo saved');
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <StudentPhoto photo={photo} name={name} />
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2">
          <input
            ref={picker}
            type="file"
            accept={PHOTO_TYPES}
            onChange={handleFile}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
          <Button
            variant="secondary"
            size="sm"
            loading={busy === 'saving'}
            disabled={busy !== null}
            onClick={() => picker.current?.click()}
            leftIcon={<Camera aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            {photo ? 'Change photo' : 'Add a photo'}
          </Button>
          {photo ? (
            <Button
              variant="ghost"
              size="sm"
              loading={busy === 'removing'}
              disabled={busy !== null}
              onClick={() => run('removing', onRemove(), 'Photo removed')}
              leftIcon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Remove photo
            </Button>
          ) : null}
        </div>
        {problem ? (
          <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-danger">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            <span>{problem}</span>
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-ink-muted">
            A JPEG, PNG or WebP of up to {STUDENT_PHOTO_MAX_MB} MB. Only the student and the teacher
            can see it.
          </p>
        )}
      </div>
    </div>
  );
}
