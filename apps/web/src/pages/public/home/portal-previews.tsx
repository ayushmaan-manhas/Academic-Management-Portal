import { Bell, Check, Clock, FileText, IndianRupee } from 'lucide-react';
import { AnimatePresence, useInView } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../../lib/cn.ts';
import { formatInr } from '../../../lib/format.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { duration, ease } from '../../../motion/tokens.ts';

// Small, made-up previews of the student portal for the Home page. They are pictures of
// the product, not live data, so each one is hidden from screen readers: the text beside
// it says what the feature does.
//
// They move only `opacity` and `transform`, which the browser can animate without
// redoing the page's layout.

// Marks for a month of classes: true is present. 22 of 24.
const ATTENDANCE: ReadonlyArray<boolean> = [
  true,
  true,
  true,
  true,
  true,
  false,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  false,
  true,
  true,
  true,
  true,
  true,
];

// An attendance ring that fills one class at a time. It is drawn as separate segments,
// so "filling" is each segment fading in, with no change to the shape itself.
export function AttendancePreview() {
  const present = ATTENDANCE.filter(Boolean).length;
  const percent = Math.round((present / ATTENDANCE.length) * 100);
  const step = 360 / ATTENDANCE.length;

  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-64">
      <m.svg
        viewBox="-60 -60 120 120"
        className="size-full"
        initial="hidden"
        whileInView="shown"
        viewport={{ once: true, margin: '0px 0px -15% 0px' }}
        transition={{ staggerChildren: 0.045, delayChildren: 0.15 }}
      >
        {ATTENDANCE.map((wasPresent, index) => (
          <g key={index} transform={`rotate(${index * step})`}>
            {/* The track, always there. */}
            <rect x="-3" y="-54" width="6" height="13" rx="3" className="fill-line" />
            <m.rect
              x="-3"
              y="-54"
              width="6"
              height="13"
              rx="3"
              className={wasPresent ? 'fill-leaf-ink' : 'fill-danger'}
              variants={{ hidden: { opacity: 0 }, shown: { opacity: wasPresent ? 1 : 0.85 } }}
              transition={{ duration: duration.base }}
            />
          </g>
        ))}
      </m.svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="font-display text-title font-semibold text-ink">{percent}%</span>
        <span className="text-xs text-ink-muted">
          {present} of {ATTENDANCE.length} classes
        </span>
      </div>
    </div>
  );
}

// A fee that flips from "Due" to "Paid", again and again while it is on screen.
export function FeePreview() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '0px 0px -15% 0px' });
  const reduced = useReducedMotion();
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    if (reduced || !inView) return;
    const timer = setInterval(() => setPaid((value) => !value), 2600);
    return () => clearInterval(timer);
  }, [reduced, inView]);

  // Without motion, show the happy ending.
  const isPaid = reduced || paid;

  return (
    <div ref={ref} aria-hidden="true" className="glass rounded-control p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm text-ink-muted">
          <IndianRupee className="size-4 text-brand" strokeWidth={1.5} />
          Monthly fee
        </span>
        <span className="relative block h-7 w-20 [perspective:400px]">
          <AnimatePresence initial={false} mode="wait">
            <m.span
              key={isPaid ? 'paid' : 'due'}
              initial={{ rotateX: -90, opacity: 0 }}
              animate={{ rotateX: 0, opacity: 1 }}
              exit={{ rotateX: 90, opacity: 0 }}
              transition={{ duration: duration.base, ease: ease.outExpo }}
              className={cn(
                'absolute inset-0 flex items-center justify-center gap-1 rounded-full border text-xs font-medium',
                isPaid
                  ? 'border-success/40 bg-success/10 text-success'
                  : 'border-warning/40 bg-warning/10 text-warning',
              )}
            >
              {isPaid ? (
                <Check className="size-3.5" strokeWidth={2} />
              ) : (
                <Clock className="size-3.5" strokeWidth={2} />
              )}
              {isPaid ? 'Paid' : 'Due'}
            </m.span>
          </AnimatePresence>
        </span>
      </div>
      <p className="mt-3 font-display text-title font-semibold text-ink">{formatInr(250000)}</p>
      <p className="mt-1 text-xs text-ink-muted">
        {isPaid ? 'Receipt ready to download' : 'Pay by UPI, then send the transaction ID'}
      </p>
    </div>
  );
}

const FILES = [
  { name: 'Quadratic equations: notes', detail: 'PDF, 12 pages' },
  { name: 'Worksheet 7: practice set', detail: 'PDF, 3 pages' },
  { name: 'Last year’s paper, solved', detail: 'PDF, 18 pages' },
] as const;

// Study material arriving, one file after another.
export function MaterialPreview() {
  return (
    <m.ul
      aria-hidden="true"
      className="grid gap-2.5"
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -15% 0px' }}
      transition={{ staggerChildren: 0.14, delayChildren: 0.1 }}
    >
      {FILES.map((file) => (
        <m.li
          key={file.name}
          variants={{ hidden: { opacity: 0, x: -18 }, shown: { opacity: 1, x: 0 } }}
          transition={{ duration: duration.slow, ease: ease.outExpo }}
          className="glass flex items-center gap-3 rounded-control px-3 py-2.5"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/15 text-brand">
            <FileText className="size-4" strokeWidth={1.5} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink">{file.name}</span>
            <span className="block text-xs text-ink-muted">{file.detail}</span>
          </span>
        </m.li>
      ))}
    </m.ul>
  );
}

const NOTES = [
  { title: 'Unit test on Friday', text: 'Chapters 4 and 5. Bring your geometry box.' },
  { title: 'Holiday on 26 January', text: 'No classes on Republic Day.' },
] as const;

// Notifications sliding in from the side.
export function NotificationPreview() {
  return (
    <m.ul
      aria-hidden="true"
      className="grid gap-2.5 sm:grid-cols-2"
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -15% 0px' }}
      transition={{ staggerChildren: 0.22, delayChildren: 0.15 }}
    >
      {NOTES.map((note) => (
        <m.li
          key={note.title}
          variants={{ hidden: { opacity: 0, x: 36 }, shown: { opacity: 1, x: 0 } }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="glass flex items-start gap-3 rounded-control px-3 py-3"
        >
          <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-leaf text-on-leaf">
            <Bell className="size-4" strokeWidth={1.5} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">{note.title}</span>
            <span className="block text-xs leading-5 text-ink-muted">{note.text}</span>
          </span>
        </m.li>
      ))}
    </m.ul>
  );
}
