import { BookOpen, GraduationCap, MapPin, RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, Card, ReduceMotionSwitch } from '../../components/ui/index.ts';
import { Counter } from '../../motion/counter.tsx';
import { Magnetic } from '../../motion/magnetic.tsx';
import { Parallax } from '../../motion/parallax.tsx';
import { Reveal } from '../../motion/reveal.tsx';
import { SplitHeadline } from '../../motion/split-headline.tsx';
import { Stagger, StaggerItem } from '../../motion/stagger.tsx';
import { Tilt } from '../../motion/tilt.tsx';
import { Example, Section } from './section.tsx';

const features = [
  { icon: MapPin, title: 'Find a center', text: 'Branches near you, on a map.' },
  { icon: BookOpen, title: 'Study material', text: 'Notes, links and photos for your courses.' },
  { icon: GraduationCap, title: 'Track progress', text: 'Attendance and fees in one place.' },
];

export function MotionSection() {
  // Changing the key remounts the examples, which replays their entrance animations.
  const [replay, setReplay] = useState(0);

  return (
    <>
      <Section
        id="cards"
        title="Cards"
        description="Glass panels. With a mouse, the spotlight follows the pointer and the tilt card leans towards it. Touch screens skip both."
      >
        <div className="grid gap-5 md:grid-cols-3">
          <Card>
            <h3 className="font-display text-heading font-medium text-ink">Glass</h3>
            <p className="mt-2 text-sm leading-6 text-ink-muted">
              The base panel for most content.
            </p>
          </Card>
          <Card spotlight interactive>
            <h3 className="font-display text-heading font-medium text-ink">
              Spotlight, interactive
            </h3>
            <p className="mt-2 text-sm leading-6 text-ink-muted">
              Glows under the pointer, and lifts on hover.
            </p>
          </Card>
          <Tilt>
            <Card spotlight className="h-full">
              <h3 className="font-display text-heading font-medium text-ink">Tilt</h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Leans in 3D towards the pointer, for branch and course cards.
              </p>
            </Card>
          </Tilt>
        </div>
      </Section>

      <Section
        id="motion"
        title="Motion"
        description="The building blocks for the public pages. All of them switch off under reduced motion, leaving simple fades."
      >
        <div className="flex flex-wrap items-center gap-6">
          <ReduceMotionSwitch />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setReplay((value) => value + 1)}
            leftIcon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Replay the animations
          </Button>
        </div>

        <div key={replay} className="grid gap-8">
          <Example title="Split headline: words slide up from behind a mask" className="block">
            <SplitHeadline
              as="p"
              text="Every lesson, one step closer."
              className="font-display text-title font-semibold text-ink"
            />
          </Example>

          <Example title="Reveal: fades and lifts into place" className="block">
            <Reveal>
              <Card className="max-w-md">
                <p className="text-sm leading-6 text-ink-muted">
                  This card revealed itself when it scrolled into view.
                </p>
              </Card>
            </Reveal>
          </Example>

          <Example title="Stagger: children arrive one after another" className="block">
            <Stagger className="grid gap-5 md:grid-cols-3">
              {features.map((feature) => (
                <StaggerItem key={feature.title}>
                  <Card className="h-full">
                    <feature.icon
                      aria-hidden="true"
                      className="size-6 text-brand"
                      strokeWidth={1.5}
                    />
                    <h3 className="mt-4 font-medium text-ink">{feature.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-ink-muted">{feature.text}</p>
                  </Card>
                </StaggerItem>
              ))}
            </Stagger>
          </Example>

          <Example title="Counter: counts up when it comes into view" className="block">
            <dl className="grid max-w-2xl grid-cols-1 gap-4 min-[30rem]:grid-cols-3 min-[30rem]:gap-5">
              <Stat label="Students" value={<Counter to={1240} />} />
              <Stat label="Branches" value={<Counter to={6} />} />
              <Stat
                label="Attendance"
                value={<Counter to={94} format={(value) => `${value}%`} />}
              />
            </dl>
          </Example>

          <Example
            title="Parallax: layers move at different speeds as you scroll"
            className="block"
          >
            <div className="glass relative h-56 overflow-hidden rounded-card">
              <Parallax distance={70} className="absolute top-6 left-[12%]">
                <div className="bg-aurora size-24 rounded-full opacity-80" />
              </Parallax>
              <Parallax distance={25} className="absolute top-16 right-[16%]">
                <div className="size-32 rounded-card bg-leaf opacity-70" />
              </Parallax>
              <Parallax distance={-30} className="absolute bottom-4 left-[42%]">
                <div className="size-16 rounded-full bg-sand opacity-80" />
              </Parallax>
            </div>
          </Example>

          <Example title="Magnetic: pulls towards the pointer (mouse only)">
            <Magnetic strength={0.4}>
              <span className="glass grid size-24 place-items-center rounded-full text-sm text-ink">
                Hover me
              </span>
            </Magnetic>
            <Button magnetic size="lg">
              Magnetic button
            </Button>
          </Example>
        </div>
      </Section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="glass rounded-control p-4">
      <dt className="text-xs tracking-wider text-ink-muted uppercase">{label}</dt>
      <dd className="mt-1 font-display text-title font-semibold text-ink">{value}</dd>
    </div>
  );
}
