import { ImagePlus, Images, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { MAX_BRANCH_PHOTOS, type AdminBranch, type BranchPhoto } from '@study-shack/shared';
import { Button, Card, Dialog, EmptyState, Notice, toast } from '../../../components/ui/index.ts';
import {
  useAddBranchPhotos,
  useRemoveBranchPhoto,
} from '../../../features/branches/admin-branch-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';

const MAX_MEGABYTES = 8;

// The photos of one branch: add up to eight, remove any.
//
// The server never stores an uploaded file as it arrives. It decodes each picture and
// saves a fresh WebP copy, at most 1600 px wide, with the camera's hidden data (such as
// where the photo was taken) stripped out. A file that is not really a picture is refused.
export function BranchPhotos({ branch }: { branch: AdminBranch }) {
  const picker = useRef<HTMLInputElement>(null);
  const add = useAddBranchPhotos(branch.id);
  const remove = useRemoveBranchPhoto(branch.id);
  const [problem, setProblem] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<BranchPhoto | null>(null);

  const room = MAX_BRANCH_PHOTOS - branch.photos.length;

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = [...(event.currentTarget.files ?? [])];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (files.length === 0) return;
    setProblem(null);

    if (files.length > room) {
      setProblem(
        room === 1
          ? 'There is room for 1 more photo. Choose one.'
          : `There is room for ${room} more photos. Choose fewer.`,
      );
      return;
    }
    const tooBig = files.find((file) => file.size > MAX_MEGABYTES * 1024 * 1024);
    if (tooBig) {
      setProblem(`“${tooBig.name}” is larger than ${MAX_MEGABYTES} MB. Choose a smaller photo.`);
      return;
    }

    add.mutate(files, {
      onSuccess: () => toast.success(files.length === 1 ? 'Photo added' : 'Photos added'),
      onError: (error) =>
        setProblem(error instanceof ApiError ? error.message : 'The upload failed. Try again.'),
    });
  };

  const confirmRemove = (): void => {
    if (!toRemove) return;
    remove.mutate(toRemove.key, {
      onSuccess: () => {
        toast.success('Photo removed');
        setToRemove(null);
      },
      onError: (error) => {
        setProblem(error instanceof ApiError ? error.message : 'The photo could not be removed.');
        setToRemove(null);
      },
    });
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-heading font-medium text-ink">Photos</h3>
          <p className="mt-1 text-sm leading-6 text-ink-muted">
            {branch.photos.length} of {MAX_BRANCH_PHOTOS} added. JPEG, PNG or WebP, up to{' '}
            {MAX_MEGABYTES} MB each. They show on the branch&apos;s page on the website.
          </p>
        </div>
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={handleFiles}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <Button
          variant="secondary"
          disabled={room <= 0}
          loading={add.isPending}
          onClick={() => picker.current?.click()}
          leftIcon={<ImagePlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Add photos
        </Button>
      </div>

      {problem ? (
        <Notice tone="danger" className="mt-4">
          {problem}
        </Notice>
      ) : null}

      {branch.photos.length === 0 ? (
        <EmptyState
          icon={Images}
          title="No photos yet"
          description="A few photos of the classrooms and the entrance help parents picture the branch."
          className="py-8"
        />
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {branch.photos.map((photo, index) => (
            <li
              key={photo.key}
              className="relative overflow-hidden rounded-control border border-line"
            >
              <img
                src={photo.url}
                alt={`Photo ${index + 1} of ${branch.name}`}
                width={photo.width}
                height={photo.height}
                loading="lazy"
                decoding="async"
                className="aspect-4/3 size-full object-cover"
              />
              <Button
                variant="danger"
                size="sm"
                className="absolute right-2 bottom-2"
                onClick={() => setToRemove(photo)}
                leftIcon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Remove
                <span className="sr-only">photo {index + 1}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={toRemove !== null}
        onClose={() => setToRemove(null)}
        title="Remove this photo?"
        description="It will disappear from the website at once. This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setToRemove(null)}>
              Keep it
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={confirmRemove}>
              Remove photo
            </Button>
          </>
        }
      >
        {toRemove ? (
          <img
            src={toRemove.url}
            alt=""
            width={toRemove.width}
            height={toRemove.height}
            className="max-h-64 w-full rounded-control object-contain"
          />
        ) : null}
      </Dialog>
    </Card>
  );
}
