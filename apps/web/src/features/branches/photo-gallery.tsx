import { ChevronLeft, ChevronRight, Expand } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog } from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';

export interface GalleryPhoto {
  key: string;
  url: string;
  width: number;
  height: number;
  // What the photo shows, for screen readers and for the lightbox title.
  caption: string;
}

interface PhotoGalleryProps {
  photos: ReadonlyArray<GalleryPhoto>;
  className?: string;
}

// A grid of photos. Choosing one opens it large in a "lightbox": a dialog that shows
// one photo at a time, with Previous and Next (the arrow keys work too).
export function PhotoGallery({ photos, className }: PhotoGalleryProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const current = openIndex === null ? undefined : photos[openIndex];
  const count = photos.length;

  const step = (by: number): void => {
    setOpenIndex((index) => (index === null ? null : (index + by + count) % count));
  };

  useEffect(() => {
    if (openIndex === null || count < 2) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowLeft')
        setOpenIndex((index) => (index === null ? null : (index - 1 + count) % count));
      if (event.key === 'ArrowRight')
        setOpenIndex((index) => (index === null ? null : (index + 1) % count));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openIndex, count]);

  return (
    <>
      <ul className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3', className)}>
        {photos.map((photo, index) => (
          <li key={photo.key} className={cn(index === 0 && count > 2 && 'col-span-2 row-span-2')}>
            <button
              type="button"
              onClick={() => setOpenIndex(index)}
              className="group relative block size-full overflow-hidden rounded-control border border-line"
            >
              <img
                src={photo.url}
                alt={photo.caption}
                width={photo.width}
                height={photo.height}
                loading="lazy"
                decoding="async"
                className="aspect-4/3 size-full object-cover transition-[scale] duration-300 ease-out-expo group-hover:scale-105 group-focus-visible:scale-105"
              />
              <span
                aria-hidden="true"
                className="glass-strong absolute right-2 bottom-2 grid size-9 place-items-center rounded-full text-ink opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                <Expand className="size-4" strokeWidth={1.5} />
              </span>
              <span className="sr-only">Open this photo larger</span>
            </button>
          </li>
        ))}
      </ul>

      <Dialog
        open={current !== undefined}
        onClose={() => setOpenIndex(null)}
        title={current?.caption ?? 'Photo'}
        description={count > 1 && openIndex !== null ? `Photo ${openIndex + 1} of ${count}` : ''}
        className="w-[min(56rem,calc(100vw-2rem))]"
        footer={
          count > 1 ? (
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
                rightIcon={<ChevronRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Next
              </Button>
            </>
          ) : undefined
        }
      >
        {current ? (
          <img
            key={current.key}
            src={current.url}
            alt={current.caption}
            width={current.width}
            height={current.height}
            className="max-h-[65dvh] w-full animate-fade-in rounded-control object-contain"
          />
        ) : null}
      </Dialog>
    </>
  );
}
