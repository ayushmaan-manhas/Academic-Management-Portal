import { ExternalLink, Pin } from 'lucide-react';
import type { Material } from '@study-shack/shared';
import { Badge, Card } from '../../components/ui/index.ts';
import { formatDateTime } from '../../lib/dates.ts';
import { LinkedText } from './linked-text.tsx';
import { PhotoGallery } from './photo-gallery.tsx';

// One study material item as a student reads it: the text, the links and the photos.
// Pressing a photo opens it large (see PhotoGallery).
export function MaterialView({ material }: { material: Material }) {
  return (
    <Card>
      <article aria-label={material.title} className="grid gap-4">
        <header>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg font-medium break-words text-ink">
              {material.title}
            </h3>
            {material.pinned ? (
              <Badge tone="brand" icon={Pin}>
                Pinned
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-ink-muted">Posted {formatDateTime(material.createdAt)}</p>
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

        <PhotoGallery photos={material.images} title={material.title} />
      </article>
    </Card>
  );
}
