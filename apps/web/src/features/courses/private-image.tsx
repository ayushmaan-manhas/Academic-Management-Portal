import { useQuery } from '@tanstack/react-query';
import { ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Skeleton } from '../../components/ui/index.ts';
import { apiGetBlob } from '../../lib/api-client.ts';
import { cn } from '../../lib/cn.ts';

// The bytes of a private file. They stay in memory for five minutes after the last
// picture using them leaves the screen, so going back to a course does not download
// its photos again.
export function usePrivateFile(url: string) {
  return useQuery({
    queryKey: ['private-file', url],
    queryFn: ({ signal }) => apiGetBlob(url, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

interface PrivateImageProps {
  // The file's address under /api/v1, as the API gives it ("/files/materials/…").
  url: string;
  alt: string;
  width: number;
  height: number;
  // Sizes and rounds the box. The picture, its loading state and its error state all
  // fill the same box, so nothing moves when the picture arrives.
  className?: string;
  // Set to show the whole picture in its own shape (a viewer). Without it the picture
  // is cropped to fill the box (a thumbnail).
  natural?: boolean;
}

// A picture that only signed-in people may see.
//
// A plain <img src> cannot show it: the browser would request the file without the
// login, and the API would answer "not found". So the file is fetched with the login,
// and the page makes a short-lived address for those bytes (an "object URL", which
// starts with blob:) that an <img> can show. The address is given back when the
// picture leaves the screen, which frees the memory.
export function PrivateImage({
  url,
  alt,
  width,
  height,
  className,
  natural = false,
}: PrivateImageProps) {
  const file = usePrivateFile(url);
  const blob = file.data;
  const [source, setSource] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) return;
    const objectUrl = URL.createObjectURL(blob);
    setSource(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setSource(null);
    };
  }, [blob]);

  if (file.isError) {
    return (
      <span
        role="img"
        aria-label={`${alt} (could not load)`}
        className={cn(
          'grid place-items-center gap-1 bg-surface-sunken p-2 text-center text-xs text-ink-muted',
          className,
        )}
      >
        <ImageOff aria-hidden="true" className="size-5" strokeWidth={1.5} />
        Could not load
      </span>
    );
  }

  return (
    <span
      className={cn('relative block overflow-hidden bg-surface-sunken', className)}
      // The box takes the picture's shape before the picture arrives, so nothing jumps.
      style={natural ? { aspectRatio: `${width} / ${height}` } : undefined}
    >
      {source ? (
        <img
          src={source}
          alt={alt}
          width={width}
          height={height}
          decoding="async"
          className={cn('size-full animate-fade-in', natural ? 'object-contain' : 'object-cover')}
        />
      ) : (
        <span role="status" className="absolute inset-0">
          <Skeleton className="size-full rounded-none" />
          <span className="sr-only">Loading {alt}</span>
        </span>
      )}
    </span>
  );
}
