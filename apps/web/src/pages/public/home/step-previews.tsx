import { BadgeCheck, CalendarCheck, Check, FileText, MapPin, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HowStep } from '../../../content/home.ts';
import { cn } from '../../../lib/cn.ts';

// Small pictures for the four "How it works" steps. Like the portal previews they are
// decoration, hidden from screen readers; the step's own text carries the meaning.

function FindPreview() {
  return (
    <svg viewBox="0 0 240 150" className="size-full">
      {/* A few "streets". */}
      <g className="stroke-line" strokeWidth="2" fill="none">
        <path d="M0 40 H240 M0 105 H240 M60 0 V150 M150 0 V150 M0 150 L240 20" />
      </g>
      {/* The search radius and the visitor. */}
      <circle cx="120" cy="78" r="52" className="fill-brand/10 stroke-brand" strokeWidth="1.5" />
      <circle cx="120" cy="78" r="6" className="fill-leaf-ink" />
      {/* Branches: two inside the radius, one outside. */}
      {[
        [92, 52, true],
        [150, 100, true],
        [212, 38, false],
      ].map(([x, y, near]) => (
        <circle
          key={`${String(x)}-${String(y)}`}
          cx={Number(x)}
          cy={Number(y)}
          r="7"
          className={near ? 'fill-brand' : 'fill-ink-muted/40'}
        />
      ))}
    </svg>
  );
}

function VisitPreview() {
  const slots = ['4:00 pm', '4:30 pm', '5:00 pm', '5:30 pm'];
  return (
    <div className="grid w-full gap-3">
      <p className="text-xs font-medium tracking-wider text-ink-muted uppercase">Saturday</p>
      <div className="grid grid-cols-2 gap-2">
        {slots.map((slot, index) => (
          <span
            key={slot}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-sm',
              index === 1
                ? 'border-transparent bg-leaf font-medium text-on-leaf'
                : 'border-line text-ink-muted',
            )}
          >
            {index === 1 ? <Check className="size-4" strokeWidth={2} /> : null}
            {slot}
          </span>
        ))}
      </div>
    </div>
  );
}

function EnrolPreview() {
  return (
    <div className="grid w-full gap-3">
      <span className="h-3 w-3/4 rounded-full bg-line" />
      <span className="h-3 w-1/2 rounded-full bg-line" />
      <span className="h-3 w-2/3 rounded-full bg-line" />
      <span className="mt-1 flex w-fit items-center gap-2 rounded-full border border-success/40 bg-success/10 px-3 py-1.5 text-sm font-medium text-success">
        <BadgeCheck className="size-4" strokeWidth={1.5} />
        Approved by the teacher
      </span>
    </div>
  );
}

function LearnPreview() {
  return (
    <div className="grid w-full gap-3">
      <div>
        <div className="flex justify-between text-xs text-ink-muted">
          <span>Attendance this month</span>
          <span className="font-medium text-ink">92%</span>
        </div>
        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-line">
          <span className="block h-full w-[92%] rounded-full bg-leaf" />
        </span>
      </div>
      <span className="glass flex items-center gap-3 rounded-control px-3 py-2.5 text-sm text-ink">
        <FileText className="size-4 shrink-0 text-brand" strokeWidth={1.5} />
        New worksheet added today
      </span>
    </div>
  );
}

export const stepIcons: Record<HowStep['id'], LucideIcon> = {
  find: MapPin,
  visit: CalendarCheck,
  enrol: BadgeCheck,
  learn: FileText,
};

const pictures: Record<HowStep['id'], ReactNode> = {
  find: <FindPreview />,
  visit: <VisitPreview />,
  enrol: <EnrolPreview />,
  learn: <LearnPreview />,
};

export function StepPreview({ step, className }: { step: HowStep['id']; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'glass flex aspect-8/5 w-full items-center overflow-hidden rounded-control p-5',
        className,
      )}
    >
      {pictures[step]}
    </div>
  );
}
