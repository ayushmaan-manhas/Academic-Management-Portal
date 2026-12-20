import { ExternalLink, ImagePlus, Pencil, Pin, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { MAX_MATERIAL_IMAGES, type Material, type MaterialImage } from '@study-shack/shared';
import { Badge, Button, Card, Dialog, Notice, toast } from '../../../components/ui/index.ts';
import {
  useAddMaterialImages,
  useDeleteMaterial,
  useRemoveMaterialImage,
} from '../../../features/courses/course-queries.ts';
import { LinkedText } from '../../../features/courses/linked-text.tsx';
import { checkPhotos, PHOTO_TYPES } from '../../../features/courses/material-photos.ts';
import { PrivateImage } from '../../../features/courses/private-image.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';

interface MaterialCardProps {
  material: Material;
  courseId: string;
  onEdit: (material: Material) => void;
}

// One study material item as the admin sees it: its text, links and photos, with the
// buttons to edit it, add photos and delete it.
export function MaterialCard({ material, courseId, onEdit }: MaterialCardProps) {
  const picker = useRef<HTMLInputElement>(null);
  const addImages = useAddMaterialImages(courseId);
  const removeImage = useRemoveMaterialImage(courseId);
  const remove = useDeleteMaterial(courseId);
  const [problem, setProblem] = useState<string | null>(null);
  // The photo open in the viewer, by its file name.
  const [viewing, setViewing] = useState<string | null>(null);
  const [lastViewed, setLastViewed] = useState<MaterialImage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const room = MAX_MATERIAL_IMAGES - material.images.length;
  const viewedIndex = material.images.findIndex((image) => image.key === viewing);
  // Kept while the viewer animates away, so its picture does not vanish first.
  const viewed = material.images[viewedIndex] ?? lastViewed;

  const openPhoto = (image: MaterialImage): void => {
    setLastViewed(image);
    setViewing(image.key);
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = [...(event.currentTarget.files ?? [])];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (files.length === 0) return;
    const complaint = checkPhotos(files, room);
    setProblem(complaint);
    if (complaint) return;

    addImages.mutate(
      { id: material.id, files },
      {
        onSuccess: () => toast.success(files.length === 1 ? 'Photo added' : 'Photos added'),
        onError: (error) =>
          setProblem(error instanceof ApiError ? error.message : 'The upload failed. Try again.'),
      },
    );
  };

  const confirmRemovePhoto = (): void => {
    if (!viewing) return;
    removeImage.mutate(
      { id: material.id, key: viewing },
      {
        onSuccess: () => {
          toast.success('Photo removed');
          setViewing(null);
        },
        onError: (error) => {
          setProblem(error instanceof ApiError ? error.message : 'The photo could not be removed.');
          setViewing(null);
        },
      },
    );
  };

  const confirmDelete = (): void => {
    remove.mutate(material.id, {
      onSuccess: () => {
        toast.success('Study material deleted');
        setDeleting(false);
      },
      onError: (error) => {
        setProblem(error instanceof ApiError ? error.message : 'The item could not be deleted.');
        setDeleting(false);
      },
    });
  };

  return (
    <Card>
      <article aria-label={material.title} className="grid gap-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-lg font-medium break-words text-ink">
                {material.title}
              </h4>
              {material.pinned ? (
                <Badge tone="brand" icon={Pin}>
                  Pinned
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              Posted {formatDateTime(material.createdAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onEdit(material)}
              leftIcon={<Pencil aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Edit
              <span className="sr-only">: {material.title}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDeleting(true)}
              leftIcon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Delete
              <span className="sr-only">: {material.title}</span>
            </Button>
          </div>
        </header>

        {material.description ? (
          <LinkedText text={material.description} className="text-ink" />
        ) : null}

        {material.links.length > 0 ? (
          <ul aria-label="Links" className="flex flex-wrap gap-2">
            {material.links.map((link) => (
              <li key={`${link.label}-${link.url}`} className="max-w-full">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full border border-line bg-glass px-4 text-sm font-medium text-ink transition-colors duration-150 hover:border-brand/50"
                >
                  <ExternalLink
                    aria-hidden="true"
                    className="size-4 shrink-0 text-brand"
                    strokeWidth={1.5}
                  />
                  <span className="truncate">{link.label}</span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}

        {problem ? <Notice tone="danger">{problem}</Notice> : null}

        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              {material.images.length === 0
                ? 'No photos'
                : `${material.images.length} of ${MAX_MATERIAL_IMAGES} photos. Press one to see it larger or remove it.`}
            </p>
            <input
              ref={picker}
              type="file"
              accept={PHOTO_TYPES}
              multiple
              onChange={handleFiles}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={room <= 0}
              loading={addImages.isPending}
              onClick={() => picker.current?.click()}
              leftIcon={<ImagePlus aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Add photos
              <span className="sr-only">to {material.title}</span>
            </Button>
          </div>
          {material.images.length > 0 ? (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
              {material.images.map((image, index) => (
                <li key={image.key}>
                  <button
                    type="button"
                    onClick={() => openPhoto(image)}
                    aria-label={`Open photo ${index + 1} of ${material.title}`}
                    className="block w-full overflow-hidden rounded-control border border-line transition-colors duration-150 hover:border-brand/60"
                  >
                    <PrivateImage
                      url={image.url}
                      alt={`Photo ${index + 1} of ${material.title}`}
                      width={image.width}
                      height={image.height}
                      className="aspect-square w-full"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </article>

      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewedIndex >= 0 ? `Photo ${viewedIndex + 1} of ${material.images.length}` : 'Photo'}
        description={material.title}
        className="w-[min(56rem,calc(100vw-2rem))]"
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setViewing(null)}>
              Close
            </Button>
            <Button
              variant="danger"
              loading={removeImage.isPending}
              onClick={confirmRemovePhoto}
              leftIcon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Remove photo
            </Button>
          </>
        }
      >
        {viewed ? (
          <PrivateImage
            url={viewed.url}
            alt={`Photo of ${material.title}`}
            width={viewed.width}
            height={viewed.height}
            className="mx-auto max-h-[min(50dvh,26rem)] w-full rounded-control"
            natural
          />
        ) : null}
      </Dialog>

      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete “${material.title}”?`}
        description={
          material.images.length > 0
            ? 'The item and its photos will be removed for good. This cannot be undone.'
            : 'The item will be removed for good. This cannot be undone.'
        }
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={confirmDelete}>
              Delete for good
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </Card>
  );
}
