import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog } from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';
import { PrivateImage } from './private-image.tsx';

interface Photo {
  key: string;
  // The file's address under /api/v1 ("/files/materials/…").
  url: string;
  width: number;
  height: number;
}

interface PhotoGalleryProps {
  photos: ReadonlyArray<Photo>;
  // What the photos belong to, for their names: "Photo 2 of Chapter 4 notes".
  title: string;
  // The grid of thumbnails. The default suits a full-width card.
  className?: string;
}

// Private photos as a grid of thumbnails. Pressing one opens it large, with buttons
// (and the arrow keys) to page through the rest. Used by study material and by
// notifications.
export function PhotoGallery({ photos, title, className }: PhotoGalleryProps) {
  // The photo open in the viewer, by its position; null when the viewer is closed.
  const [viewing, setViewing] = useState<number | null>(null);
  // Kept while the viewer animates away, so its picture does not vanish first.
  const [lastViewed, setLastViewed] = useState(0);
  const count = photos.length;
  const index = viewing ?? lastViewed;
  const viewed = photos[index];

  const show = (next: number): void => {
    setLastViewed(next);
    setViewing(next);
  };
  const step = (by: number): void => show((index + by + count) % count);

  // While the viewer is open, the left and right arrow keys page through the photos,
  // wherever the focus is inside it.
  const isOpen = viewing !== null;
  useEffect(() => {
    if (!isOpen || count < 2) return;
    const handleKey = (event: KeyboardEvent): void => {
      const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (by === 0) return;
      const next = (index + by + count) % count;
      setLastViewed(next);
      setViewing(next);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, count, index]);

  if (count === 0) return null;

  return (
    <>
      <ul
        aria-label="Photos"
        className={cn('grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5', className)}
      >
        {photos.map((photo, at) => (
          <li key={photo.key}>
            <button
              type="button"
              onClick={() => show(at)}
              aria-label={`Open photo ${at + 1} of ${title}`}
              className="block w-full overflow-hidden rounded-control border border-line transition-colors duration-150 hover:border-brand/60"
            >
              <PrivateImage
                url={photo.url}
                alt={`Photo ${at + 1} of ${title}`}
                width={photo.width}
                height={photo.height}
                className="aspect-square w-full"
              />
            </button>
          </li>
        ))}
      </ul>

      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={`Photo ${index + 1} of ${count}`}
        description={title}
        className="w-[min(56rem,calc(100vw-2rem))]"
        footer={
          <>
            {count > 1 ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => step(-1)}
                  leftIcon={<ChevronLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => step(1)}
                  rightIcon={
                    <ChevronRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
                  }
                >
                  Next
                </Button>
              </>
            ) : null}
            <Button variant="ghost" data-autofocus onClick={() => setViewing(null)}>
              Close
            </Button>
          </>
        }
      >
        <div>
          {viewed ? (
            <PrivateImage
              // A new key for each photo, so the last one does not linger while this loads.
              key={viewed.key}
              url={viewed.url}
              alt={`Photo ${index + 1} of ${title}`}
              width={viewed.width}
              height={viewed.height}
              className="mx-auto max-h-[min(55dvh,30rem)] w-full rounded-control"
              natural
            />
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
