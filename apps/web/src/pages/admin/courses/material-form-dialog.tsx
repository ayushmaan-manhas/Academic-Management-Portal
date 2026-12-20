import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, Link2, Plus, Trash2, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import {
  materialInputSchema,
  MATERIAL_IMAGE_MAX_MB,
  MAX_MATERIAL_IMAGES,
  MAX_MATERIAL_LINKS,
  type Material,
  type MaterialFormValues,
  type MaterialInput,
} from '@study-shack/shared';
import {
  Button,
  Dialog,
  Input,
  Notice,
  Switch,
  Textarea,
  toast,
} from '../../../components/ui/index.ts';
import { useCreateMaterial, useUpdateMaterial } from '../../../features/courses/course-queries.ts';
import { checkPhotos, PHOTO_TYPES } from '../../../features/courses/material-photos.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatFileSize } from '../../../lib/format.ts';

interface MaterialFormDialogProps {
  open: boolean;
  onClose: () => void;
  courseId: string;
  courseName: string;
  // The item to edit. Leave out to add a new one.
  material?: Material | null;
}

// Add or edit one study material item: a title, text, links and whether it is pinned.
// A new item can take its photos in the same step; on a saved item, photos are added
// and removed on the item's card.
export function MaterialFormDialog({
  open,
  onClose,
  courseId,
  courseName,
  material,
}: MaterialFormDialogProps) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  // Each opening gets a fresh form. The count changes only when the dialog opens, so
  // the form stays in place while the dialog animates away.
  const [opening, setOpening] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((count) => count + 1);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={material ? 'Edit study material' : 'Add study material'}
      description={
        material ? `In ${courseName}.` : `Students of ${courseName} will see it in their portal.`
      }
      className="w-[min(40rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={busy}>
            {material ? 'Save changes' : 'Add material'}
          </Button>
        </>
      }
    >
      <MaterialForm
        key={`${material?.id ?? 'new'}-${opening}`}
        formId={formId}
        courseId={courseId}
        material={material ?? null}
        onBusy={setBusy}
        onDone={onClose}
      />
    </Dialog>
  );
}

function valuesFrom(material: Material | null): MaterialFormValues {
  return {
    title: material?.title ?? '',
    description: material?.description ?? '',
    links: material?.links.map((link) => ({ label: link.label, url: link.url })) ?? [],
    pinned: material?.pinned ?? false,
    notifyStudents: false,
  };
}

function MaterialForm({
  formId,
  courseId,
  material,
  onBusy,
  onDone,
}: {
  formId: string;
  courseId: string;
  material: Material | null;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const create = useCreateMaterial(courseId);
  const update = useUpdateMaterial(courseId);
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MaterialFormValues, unknown, MaterialInput>({
    resolver: zodResolver(materialInputSchema),
    defaultValues: valuesFrom(material),
  });
  // A list of fields that can grow and shrink: one row for each link.
  const links = useFieldArray({ control, name: 'links' });

  const onSubmit = handleSubmit(
    async (input) => {
      setProblem(null);
      onBusy(true);
      try {
        if (material) {
          await update.mutateAsync({ id: material.id, input });
          toast.success('Study material saved');
        } else {
          const result = await create.mutateAsync({ input, files });
          if (result.photoProblem) {
            toast.warning('The item was added, but its photos were not', {
              description: `${result.photoProblem} Add them again from the item.`,
            });
          } else {
            toast.success('Study material added');
          }
        }
        onDone();
      } catch (error) {
        if (!(error instanceof ApiError)) {
          setProblem('Something went wrong. Please try again.');
          return;
        }
        // The server names a field the way the form does: "title" or "links.0.url".
        let placed = false;
        for (const [field, messages] of Object.entries(error.fields ?? {})) {
          const message = messages[0];
          if (!message) continue;
          const link = /^links\.(\d+)\.(label|url)$/.exec(field);
          if (link) {
            setError(`links.${Number(link[1])}.${link[2] as 'label' | 'url'}`, { message });
            placed = true;
          } else if (field === 'title' || field === 'description') {
            setError(field, { message });
            placed = true;
          }
        }
        setProblem(placed ? 'Some details need a look. Each one is marked below.' : error.message);
      } finally {
        onBusy(false);
      }
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = [...(event.currentTarget.files ?? [])];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (chosen.length === 0) return;
    const complaint = checkPhotos(chosen, MAX_MATERIAL_IMAGES - files.length);
    setPhotoProblem(complaint);
    if (!complaint) setFiles((current) => [...current, ...chosen]);
  };

  return (
    <form
      id={formId}
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="grid gap-5 pt-1"
    >
      {problem ? (
        <Notice tone="danger" title="The study material was not saved">
          {problem}
        </Notice>
      ) : null}

      <Input
        label="Title"
        data-autofocus
        autoComplete="off"
        error={errors.title?.message}
        {...register('title')}
      />
      <Textarea
        label="Text (optional)"
        rows={6}
        hint="Notes, homework or instructions. Line breaks are kept, and web addresses become links."
        error={errors.description?.message}
        {...register('description')}
      />

      <fieldset className="grid gap-3">
        <legend className="mb-1 font-medium text-ink">Links</legend>
        {links.fields.length === 0 ? (
          <p className="text-sm leading-6 text-ink-muted">
            Add a link to a video, a worksheet or a page of a textbook.
          </p>
        ) : (
          <ul className="grid gap-3">
            {links.fields.map((field, index) => (
              <li
                key={field.id}
                className="grid gap-3 rounded-control border border-line bg-glass p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-start"
              >
                <Input
                  label={`Link ${index + 1} name`}
                  autoComplete="off"
                  error={errors.links?.[index]?.label?.message}
                  {...register(`links.${index}.label`)}
                />
                <Input
                  label={`Link ${index + 1} address`}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  error={errors.links?.[index]?.url?.message}
                  {...register(`links.${index}.url`)}
                />
                <Button
                  variant="ghost"
                  className="h-14 px-4"
                  aria-label={`Remove link ${index + 1}`}
                  onClick={() => links.remove(index)}
                >
                  <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {errors.links?.root?.message || errors.links?.message ? (
          <p role="alert" className="text-sm text-danger">
            {errors.links.root?.message ?? errors.links.message}
          </p>
        ) : null}
        <div>
          <Button
            variant="secondary"
            size="sm"
            disabled={links.fields.length >= MAX_MATERIAL_LINKS}
            onClick={() => links.append({ label: '', url: '' })}
            leftIcon={
              links.fields.length === 0 ? (
                <Link2 aria-hidden="true" className="size-4" strokeWidth={1.5} />
              ) : (
                <Plus aria-hidden="true" className="size-4" strokeWidth={1.5} />
              )
            }
          >
            {links.fields.length === 0 ? 'Add a link' : 'Add another link'}
          </Button>
        </div>
      </fieldset>

      {material ? null : (
        <fieldset className="grid gap-3">
          <legend className="mb-1 font-medium text-ink">Photos</legend>
          <p className="text-sm leading-6 text-ink-muted">
            Photos of notes or the board. Up to {MAX_MATERIAL_IMAGES}, each at most{' '}
            {MATERIAL_IMAGE_MAX_MB} MB (JPEG, PNG or WebP). Only signed-in people who may see this
            course can open them.
          </p>
          {photoProblem ? <Notice tone="danger">{photoProblem}</Notice> : null}
          {files.length > 0 ? (
            <ul className="grid gap-2">
              {files.map((file, index) => (
                <li
                  // Two chosen files can share a name, so the position is part of the key.
                  key={`${file.name}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-control border border-line bg-glass py-1.5 pr-1.5 pl-4"
                >
                  <span className="min-w-0 text-sm text-ink">
                    <span className="block truncate">{file.name}</span>
                    <span className="text-ink-muted">{formatFileSize(file.size)}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Leave out ${file.name}`}
                    onClick={() =>
                      setFiles((current) => current.filter((_, position) => position !== index))
                    }
                  >
                    <X aria-hidden="true" className="size-4" strokeWidth={1.5} />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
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
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={files.length >= MAX_MATERIAL_IMAGES}
              onClick={() => picker.current?.click()}
              leftIcon={<ImagePlus aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              {files.length === 0 ? 'Choose photos' : 'Choose more photos'}
            </Button>
          </div>
        </fieldset>
      )}

      <Switch
        label="Pin to the top"
        description="Pinned items stay first in the course’s list."
        {...register('pinned')}
      />
      {material ? null : (
        <Switch
          label="Tell the students"
          description="Puts a notification in the portal of each student who is in this course now."
          {...register('notifyStudents')}
        />
      )}
    </form>
  );
}
