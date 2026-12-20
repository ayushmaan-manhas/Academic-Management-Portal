import { cn } from '../../lib/cn.ts';

type AvatarSize = 'sm' | 'md' | 'lg';

const sizes: Record<AvatarSize, string> = {
  sm: 'size-8 text-[0.625rem]',
  md: 'size-10 text-sm',
  lg: 'size-16 text-xl',
};

interface AvatarProps {
  // The person's name. It is the image's text for screen readers, and gives the initials.
  name: string;
  src?: string | undefined;
  size?: AvatarSize;
  className?: string;
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

// A round photo with an aurora ring. Without a photo it shows the person's initials.
export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  return (
    <span
      className={cn('inline-flex shrink-0 rounded-full bg-aurora p-0.5', sizes[size], className)}
    >
      {src ? (
        <img src={src} alt={name} className="size-full rounded-full object-cover" />
      ) : (
        <span
          role="img"
          aria-label={name}
          className="grid size-full place-items-center rounded-full bg-surface-raised font-display font-medium text-ink"
        >
          {initialsOf(name)}
        </span>
      )}
    </span>
  );
}
