import {
  ClipboardCheck,
  FlaskConical,
  GraduationCap,
  Images,
  Layers,
  MessageSquareText,
  Quote,
  Send,
  UserRound,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  Badge,
  ButtonLink,
  Card,
  Container,
  EmptyState,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import { achievements, teacher, values, type Value } from '../../../content/about.ts';
import { useBranches } from '../../../features/branches/branch-queries.ts';
import { BranchesOverview } from '../../../features/branches/branches-overview.tsx';
import { PhotoGallery } from '../../../features/branches/photo-gallery.tsx';
import { cn } from '../../../lib/cn.ts';
import { Parallax } from '../../../motion/parallax.tsx';
import { Reveal } from '../../../motion/reveal.tsx';
import { StatsBand } from '../home/stats-band.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';
import { StoryTimeline } from './story-timeline.tsx';

const gap = 'mt-24 sm:mt-32';

const valueIcons: Record<Value['id'], LucideIcon> = {
  batches: Users,
  basics: Layers,
  practice: ClipboardCheck,
  parents: UsersRound,
  honesty: MessageSquareText,
};

// Where each value sits in the bento grid: the first is wide, the rest share the rows.
const valueSpans: Record<Value['id'], string> = {
  batches: 'md:col-span-2 lg:col-span-2',
  basics: '',
  practice: '',
  parents: '',
  honesty: 'md:col-span-2 lg:col-span-1',
};

function SampleBadge({ className }: { className?: string }) {
  return (
    <Badge tone="warning" icon={FlaskConical} className={className}>
      Sample
    </Badge>
  );
}

function TeacherProfile() {
  return (
    <section aria-labelledby="teacher-title" className={gap}>
      <Container className="grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <Parallax distance={22}>
          <div className="glass-strong relative mx-auto aspect-4/5 w-full max-w-sm overflow-hidden rounded-card shadow-lift">
            {teacher.photo ? (
              <img
                src={teacher.photo}
                alt={`${teacher.name}, ${teacher.role}`}
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
            ) : (
              // PLACEHOLDER: shown until the teacher's photo is added in content/about.ts.
              <div className="grid size-full place-content-center justify-items-center gap-3 bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)] p-6 text-center">
                <span className="glass grid size-24 place-items-center rounded-full text-brand">
                  <UserRound aria-hidden="true" className="size-12" strokeWidth={1.25} />
                </span>
                <p className="text-sm text-ink-muted">The teacher&apos;s photo will go here.</p>
              </div>
            )}
          </div>
        </Parallax>

        <div>
          <SectionHeading
            id="teacher-title"
            eyebrow="The teacher"
            title="The person at the front of the class."
          />
          <Reveal delay={0.1}>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <p className="font-display text-heading font-medium text-ink">{teacher.name}</p>
              <SampleBadge />
            </div>
            <p className="mt-1 text-ink-muted">{teacher.role}</p>
          </Reveal>
          <Reveal delay={0.15}>
            <ul className="mt-5 grid gap-2.5">
              {teacher.qualifications.map((line) => (
                <li key={line} className="flex items-start gap-3 text-ink">
                  <GraduationCap
                    aria-hidden="true"
                    className="mt-1 size-5 shrink-0 text-brand"
                    strokeWidth={1.5}
                  />
                  {line}
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={0.2}>
            <figure className="glass mt-7 rounded-card p-6">
              <Quote aria-hidden="true" className="size-7 text-brand" strokeWidth={1.5} />
              <blockquote className="mt-3 text-lg leading-8 text-ink">{teacher.message}</blockquote>
              <figcaption className="mt-3 text-sm text-ink-muted">
                A message from the teacher
              </figcaption>
            </figure>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}

function ValuesBento() {
  return (
    <section aria-labelledby="values-title" className={gap}>
      <Container>
        <SectionHeading
          id="values-title"
          eyebrow="How we teach"
          title="Five habits behind every class."
        />
        <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {values.map((value, index) => {
            const Icon = valueIcons[value.id];
            return (
              <li key={value.id} className={valueSpans[value.id]}>
                <Reveal delay={index * 0.06} className="h-full">
                  <Card spotlight className="h-full">
                    <span className="glass grid size-12 place-items-center rounded-full text-brand">
                      <Icon aria-hidden="true" className="size-6" strokeWidth={1.5} />
                    </span>
                    <h3 className="mt-5 font-display text-heading font-medium text-ink">
                      {value.title}
                    </h3>
                    <p className="mt-2 max-w-xl leading-7 text-ink-muted">{value.text}</p>
                  </Card>
                </Reveal>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}

function Results() {
  return (
    <section aria-labelledby="results-title" className={gap}>
      <Container>
        <SectionHeading
          id="results-title"
          eyebrow="Results"
          title="The numbers so far."
          lead="The counts below are live, straight from our records."
        />
      </Container>
      <StatsBand className="mt-10" />
      {achievements.length > 0 ? (
        <Container className="mt-5">
          <ul className="grid gap-5 md:grid-cols-3">
            {achievements.map((item, index) => (
              <li key={item.id}>
                <Reveal delay={index * 0.06} className="h-full">
                  <Card className="h-full">
                    <SampleBadge />
                    <p className="mt-4 font-display text-title font-semibold text-ink">
                      {item.figure}
                    </p>
                    <p className="mt-2 leading-7 text-ink-muted">{item.text}</p>
                  </Card>
                </Reveal>
              </li>
            ))}
          </ul>
        </Container>
      ) : null}
    </section>
  );
}

// Every branch photo, gathered into one gallery.
function Gallery() {
  const branches = useBranches();
  const photos = (branches.data ?? []).flatMap((branch) =>
    branch.photos.map((photo, index) => ({
      ...photo,
      caption: `The Study Shack, ${branch.name}, ${branch.address.city}: photo ${index + 1}`,
    })),
  );

  return (
    <section aria-labelledby="gallery-title" className={gap}>
      <Container>
        <SectionHeading
          id="gallery-title"
          eyebrow="Gallery"
          title="A look inside."
          lead="Photos from our branches. Choose one to see it larger."
        />
        <div className="mt-10">
          {branches.isPending ? (
            <SkeletonGroup
              label="Loading the photos"
              className="grid grid-cols-2 gap-3 sm:grid-cols-3"
            >
              <Skeleton className="aspect-4/3 rounded-control" />
              <Skeleton className="aspect-4/3 rounded-control" />
              <Skeleton className="aspect-4/3 rounded-control max-sm:hidden" />
            </SkeletonGroup>
          ) : photos.length > 0 ? (
            <Reveal>
              <PhotoGallery photos={photos.slice(0, 12)} />
            </Reveal>
          ) : (
            // Also covers a failed load: the branch list above already reports that.
            <div className="glass rounded-card">
              <EmptyState
                icon={Images}
                title="Photos are coming soon"
                description="We are photographing our classrooms. Until then, the best way to see one is to visit."
                action={
                  <ButtonLink to="/centers" variant="secondary">
                    Find a center
                  </ButtonLink>
                }
              />
            </div>
          )}
        </div>
      </Container>
    </section>
  );
}

// Everything on About us below the heading. The heading itself is in about-page.tsx,
// which comes with the first download.
export function AboutBody() {
  return (
    <>
      <section aria-labelledby="story-title" className="mt-10 sm:mt-16">
        <StoryTimeline
          heading={
            <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <SectionHeading id="story-title" eyebrow="Our story" title="How we got here." />
              <SampleBadge />
            </div>
          }
        />
      </section>

      <TeacherProfile />
      <ValuesBento />
      <Results />

      <section aria-labelledby="about-branches-title" className={gap}>
        <Container>
          <SectionHeading
            id="about-branches-title"
            eyebrow="Our branches"
            title="Where to find us."
            lead="Choose a city to see its branches on the map."
          />
          <Reveal className="mt-10">
            <BranchesOverview />
          </Reveal>
        </Container>
      </section>

      <Gallery />

      <Container className={cn(gap, 'text-center')}>
        <Reveal>
          <h2 className="font-display text-title font-semibold text-ink">
            Questions about joining?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-lg leading-8 text-ink-muted">
            Tell us the student&apos;s class and where you live, and we will suggest a branch and a
            batch.
          </p>
          <ButtonLink
            to="/contact"
            size="lg"
            magnetic
            className="mt-7"
            leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Contact us
          </ButtonLink>
        </Reveal>
      </Container>
    </>
  );
}
