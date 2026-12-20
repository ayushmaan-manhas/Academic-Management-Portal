import { Bell, CalendarCheck, IndianRupee, Smartphone, WifiOff } from 'lucide-react';
import { Badge, Container, LogoMark } from '../../../components/ui/index.ts';
import { InstallApp, InstallFromMenuHint } from '../../../pwa/install-app.tsx';
import { Parallax } from '../../../motion/parallax.tsx';
import { Reveal } from '../../../motion/reveal.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';

const points = [
  { icon: Bell, text: 'Fee reminders and news as notifications on your phone' },
  { icon: CalendarCheck, text: 'Attendance, study material and fees one tap away' },
  { icon: WifiOff, text: 'Opens at once, even with no connection' },
] as const;

// A drawing of a phone showing the student portal's first screen. It is decoration, so
// it is hidden from screen readers.
function PhoneMockup() {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-64 rounded-[2.75rem] border border-line bg-surface-sunken p-3 shadow-lift"
    >
      <span className="absolute top-5 left-1/2 h-5 w-20 -translate-x-1/2 rounded-full bg-surface-base" />
      <div className="grid gap-3 rounded-[2.1rem] bg-surface-base px-4 pt-12 pb-6">
        <div className="flex items-center gap-2">
          <LogoMark className="size-7" />
          <span className="font-display text-sm font-medium text-ink">Good evening</span>
        </div>
        <div className="glass rounded-control p-3">
          <p className="text-xs text-ink-muted">Attendance this month</p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink">92%</p>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line">
            <span className="block h-full w-[92%] rounded-full bg-leaf" />
          </span>
        </div>
        <div className="glass flex items-center gap-3 rounded-control p-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/15 text-brand">
            <IndianRupee className="size-4" strokeWidth={1.5} />
          </span>
          <span>
            <span className="block text-xs font-medium text-ink">Fee for this month</span>
            <span className="block text-xs text-ink-muted">Paid, receipt ready</span>
          </span>
        </div>
        <div className="glass flex items-center gap-3 rounded-control p-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-leaf text-on-leaf">
            <Bell className="size-4" strokeWidth={1.5} />
          </span>
          <span>
            <span className="block text-xs font-medium text-ink">Unit test on Friday</span>
            <span className="block text-xs text-ink-muted">Chapters 4 and 5</span>
          </span>
        </div>
      </div>
    </div>
  );
}

// The invitation to install the website as an app. There is no app store step: the
// button asks the browser to add the site to the home screen.
export function AppTeaser({ className }: { className?: string }) {
  return (
    <section aria-labelledby="app-title" className={className}>
      <Container>
        <div className="glass-strong relative grid items-center gap-10 overflow-hidden rounded-card p-6 shadow-soft sm:p-10 lg:grid-cols-[1.1fr_0.9fr] lg:p-14">
          <span
            aria-hidden="true"
            className="absolute -bottom-1/2 -left-1/4 size-[36rem] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]"
          />
          <div className="relative">
            <Badge tone="info" icon={Smartphone}>
              Free, no app store
            </Badge>
            <SectionHeading
              id="app-title"
              eyebrow="The app"
              title="The Study Shack, in your pocket."
              lead="Add The Study Shack to your home screen. It opens in its own window like any app, on Android, iPhone and computers alike, and it is always up to date."
              className="mt-5"
            />
            <ul className="mt-7 grid gap-3">
              {points.map((point, index) => {
                const Icon = point.icon;
                return (
                  <li key={point.text}>
                    <Reveal delay={index * 0.07} className="flex items-center gap-3 text-ink">
                      <span className="glass grid size-10 shrink-0 place-items-center rounded-full text-brand">
                        <Icon aria-hidden="true" className="size-5" strokeWidth={1.5} />
                      </span>
                      {point.text}
                    </Reveal>
                  </li>
                );
              })}
            </ul>
            <div className="mt-8">
              <InstallApp
                size="lg"
                fallback={
                  <InstallFromMenuHint className="max-w-md text-sm leading-6 text-ink-muted" />
                }
              />
            </div>
          </div>

          <Parallax distance={26} className="relative">
            <PhoneMockup />
          </Parallax>
        </div>
      </Container>
    </section>
  );
}
