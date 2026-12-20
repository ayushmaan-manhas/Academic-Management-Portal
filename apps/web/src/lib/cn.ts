import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge resolves clashes between Tailwind classes: when two classes set
// the same thing, the later one wins. Without it, "rounded-lg rounded-full" keeps
// whichever happens to come later in the stylesheet, not the one written last.
// It has to be told about the custom tokens from styles/theme.css, or it can't
// tell, for example, that text-display is a font size and not a colour.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['control', 'card'],
      text: ['display', 'title', 'heading'],
      shadow: ['soft', 'lift', 'glow', 'glow-leaf'],
      ease: ['out-expo', 'spring'],
      animate: [
        'shimmer',
        'float',
        'pulse-ring',
        'drift',
        'shake',
        'fade-in',
        'pop',
        'marquee',
        'rise',
        'settle',
        'orbit',
        'grow',
      ],
    },
  },
});

// Joins class names, skips the falsy ones, and lets later classes override earlier ones:
// cn('rounded-lg p-4', isActive && 'text-ink', className)
export function cn(...parts: Array<string | false | null | undefined>): string {
  return merge(parts.filter(Boolean).join(' '));
}
