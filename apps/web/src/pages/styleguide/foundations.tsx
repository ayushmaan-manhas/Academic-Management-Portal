import { cn } from '../../lib/cn.ts';
import { formatInr } from '../../lib/format.ts';
import { Example, Section } from './section.tsx';

// Class names are written out in full here, because Tailwind only generates
// classes it can find as complete strings in the source.
const swatches: ReadonlyArray<{ token: string; use: string; className: string }> = [
  { token: 'surface-base', use: 'Page background', className: 'bg-surface-base' },
  { token: 'surface-raised', use: 'Raised panels', className: 'bg-surface-raised' },
  { token: 'surface-sunken', use: 'Field wells', className: 'bg-surface-sunken' },
  { token: 'ink', use: 'Text', className: 'bg-ink' },
  { token: 'ink-muted', use: 'Secondary text', className: 'bg-ink-muted' },
  { token: 'brand', use: 'Links, focus, active', className: 'bg-brand' },
  { token: 'aurora', use: 'Brand gradient', className: 'bg-aurora' },
  { token: 'leaf', use: 'Call to action', className: 'bg-leaf' },
  { token: 'sand', use: 'Warm accent', className: 'bg-sand' },
  { token: 'chart-leaf', use: 'A chart’s second series', className: 'bg-chart-leaf' },
  { token: 'success', use: 'Status: good', className: 'bg-success' },
  { token: 'warning', use: 'Status: attention', className: 'bg-warning' },
  { token: 'danger', use: 'Status: problem', className: 'bg-danger' },
  { token: 'info', use: 'Status: note', className: 'bg-info' },
];

export function Foundations() {
  return (
    <>
      <Section
        id="colours"
        title="Colours"
        description="Taken from the academy's logo: plum and lavender from the flowers and the wash, lime from the leaves, sand from the books. Switch theme with the toggle in the header."
      >
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {swatches.map((swatch) => (
            <li key={swatch.token} className="glass overflow-hidden rounded-control">
              <div className={cn('h-20 border-b border-line', swatch.className)} />
              <div className="p-3">
                <p className="text-sm font-medium text-ink">{swatch.token}</p>
                <p className="text-xs text-ink-muted">{swatch.use}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="type"
        title="Type"
        description="Unbounded for display, Inter for everything else. Sizes are fluid: they grow with the screen."
      >
        <div className="grid gap-6">
          <div>
            <p className="text-xs tracking-wider text-ink-muted uppercase">Display</p>
            <p className="font-display text-display font-semibold text-ink">Learn brighter</p>
          </div>
          <div>
            <p className="text-xs tracking-wider text-ink-muted uppercase">Title</p>
            <p className="font-display text-title font-medium text-ink">Section title</p>
          </div>
          <div>
            <p className="text-xs tracking-wider text-ink-muted uppercase">Heading</p>
            <p className="font-display text-heading font-medium text-ink">Card heading</p>
          </div>
          <div>
            <p className="text-xs tracking-wider text-ink-muted uppercase">Gradient text</p>
            <p className="text-aurora w-fit font-display text-title font-semibold">
              Aurora headline
            </p>
          </div>
          <div className="max-w-2xl">
            <p className="text-xs tracking-wider text-ink-muted uppercase">Body</p>
            <p className="leading-7 text-ink">
              Body text is Inter at 16 px with generous line height, so long passages stay easy to
              read on a phone.
            </p>
            <p className="mt-2 text-sm leading-6 text-ink-muted">
              Secondary text is smaller and muted, for hints and captions.
            </p>
          </div>
        </div>
        <Example title="Tabular numbers, for money and stats">
          <dl className="glass grid w-full max-w-xs gap-2 rounded-control p-4 text-sm tabular-nums">
            {[150000, 1275050, 98000].map((paise) => (
              <div key={paise} className="flex justify-between">
                <dt className="text-ink-muted">Fee</dt>
                <dd className="text-ink">{formatInr(paise)}</dd>
              </div>
            ))}
          </dl>
        </Example>
      </Section>
    </>
  );
}
