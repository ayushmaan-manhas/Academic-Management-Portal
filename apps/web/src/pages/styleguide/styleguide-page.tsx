import { ArrowRight, LayoutDashboard } from 'lucide-react';
import { Badge, ButtonLink, Card, Container } from '../../components/ui/index.ts';
import { Reveal } from '../../motion/reveal.tsx';
import { AppSection } from './app-section.tsx';
import { Controls } from './controls.tsx';
import { Feedback } from './feedback.tsx';
import { Foundations } from './foundations.tsx';
import { MotionSection } from './motion-section.tsx';
import { NavigationAndData } from './navigation-data.tsx';
import { Section } from './section.tsx';

const index = [
  { id: 'colours', label: 'Colours' },
  { id: 'type', label: 'Type' },
  { id: 'buttons', label: 'Buttons' },
  { id: 'forms', label: 'Form controls' },
  { id: 'accordion', label: 'Accordion' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'states', label: 'Loading, empty, error' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'navigation', label: 'Navigation' },
  { id: 'table', label: 'Data table' },
  { id: 'cards', label: 'Cards' },
  { id: 'motion', label: 'Motion' },
  { id: 'app', label: 'The app' },
  { id: 'layouts', label: 'Layouts' },
];

// The styleguide: every token, component and motion primitive on one page.
// Development only (see router.tsx). This page itself sits in the public layout,
// so the header, mobile menu and footer are on show too.
export default function StyleguidePage() {
  return (
    <Container>
      <header className="py-8">
        <Reveal>
          <Badge tone="brand">Development only</Badge>
          <h1 className="mt-5 font-display text-display font-semibold text-ink">Styleguide</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-ink-muted">
            The Study Shack design system: mission control for learning. Try both themes, the
            reduce-motion switch, and widths of 360, 768 and 1280 px.
          </p>
        </Reveal>
        <nav aria-label="On this page" className="mt-8">
          <ul className="flex flex-wrap gap-2">
            {index.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="glass inline-flex h-9 items-center rounded-full px-4 text-sm text-ink-muted transition-colors duration-150 hover:border-brand/60 hover:text-ink"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <Foundations />
      <Controls />
      <Feedback />
      <NavigationAndData />
      <MotionSection />
      <AppSection />

      <Section
        id="layouts"
        title="Layouts"
        description="You are looking at the public layout now: the floating header, the full-screen menu below 1024 px, page transitions and the footer. The portal shell has its own demo."
      >
        <Card spotlight interactive className="max-w-xl">
          <span className="glass grid size-11 place-items-center rounded-full text-brand">
            <LayoutDashboard aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </span>
          <h3 className="mt-4 font-display text-heading font-medium text-ink">Portal shell</h3>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            A glass sidebar that collapses to icons, bottom tabs on phones, a top bar, and a command
            palette on Ctrl+K.
          </p>
          <ButtonLink
            to="/styleguide/portal"
            className="mt-5"
            rightIcon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Open the portal demo
          </ButtonLink>
        </Card>
      </Section>
    </Container>
  );
}
