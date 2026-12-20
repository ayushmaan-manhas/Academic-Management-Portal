import { BookOpen, MapPin, SearchX, WifiOff } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ChoiceChips,
  Container,
  EmptyState,
  Skeleton,
  SkeletonGroup,
  type ChipOption,
} from '../../../components/ui/index.ts';
import { useCoursesExplore } from '../../../features/branches/branch-queries.ts';
import { Reveal } from '../../../motion/reveal.tsx';
import { Tilt } from '../../../motion/tilt.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';

const ALL = 'all';

function withAll(values: ReadonlyArray<string>, allLabel: string): ChipOption[] {
  const unique = [...new Set(values)].sort((a, b) =>
    a.localeCompare(b, 'en-IN', { numeric: true }),
  );
  return [{ value: ALL, label: allLabel }, ...unique.map((value) => ({ value, label: value }))];
}

// The courses explorer: every course, filtered by board and class, with the branches
// that teach it. The list comes from the server. Until the academy adds its courses
// (the admin's Courses screen), the section says so and points to the Contact page.
export function CoursesExplorer({ className }: { className?: string }) {
  const courses = useCoursesExplore();
  const [board, setBoard] = useState(ALL);
  const [classLevel, setClassLevel] = useState(ALL);

  const list = courses.data;
  const boards = useMemo(
    () =>
      withAll(
        (list ?? []).map((c) => c.board),
        'All boards',
      ),
    [list],
  );
  const classes = useMemo(
    () =>
      withAll(
        (list ?? []).map((c) => c.classLevel),
        'All classes',
      ),
    [list],
  );
  const shown = (list ?? []).filter(
    (course) =>
      (board === ALL || course.board === board) &&
      (classLevel === ALL || course.classLevel === classLevel),
  );

  return (
    <section aria-labelledby="courses-title" className={className}>
      <Container>
        <SectionHeading
          id="courses-title"
          eyebrow="Courses"
          title="Find your board and class."
          lead="Pick a board and a class to see the courses, and which branches teach each one."
        />

        <div className="mt-10">
          {courses.isPending ? (
            <SkeletonGroup label="Loading the courses" className="grid gap-5 md:grid-cols-3">
              <Skeleton className="h-44 rounded-card" />
              <Skeleton className="h-44 rounded-card" />
              <Skeleton className="h-44 rounded-card" />
            </SkeletonGroup>
          ) : courses.isError ? (
            <div className="glass rounded-card">
              <EmptyState
                tone="danger"
                icon={WifiOff}
                title="The courses could not load"
                description="Check your connection and try again."
                action={
                  <Button variant="secondary" onClick={() => void courses.refetch()}>
                    Try again
                  </Button>
                }
              />
            </div>
          ) : courses.data.length === 0 ? (
            <Reveal>
              <div className="glass rounded-card">
                <EmptyState
                  icon={BookOpen}
                  title="The course list is on its way"
                  description="We are adding our courses to the website. Until then, ask us which boards, classes and subjects your nearest branch teaches."
                  action={<ButtonLink to="/contact">Ask about courses</ButtonLink>}
                />
              </div>
            </Reveal>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-8 gap-y-4">
                <ChoiceChips label="Board" options={boards} value={board} onChange={setBoard} />
                <ChoiceChips
                  label="Class"
                  options={classes}
                  value={classLevel}
                  onChange={setClassLevel}
                />
              </div>

              {shown.length === 0 ? (
                <div className="glass mt-6 rounded-card">
                  <EmptyState
                    icon={SearchX}
                    title="No course matches both choices"
                    description="Try another class, or show every board."
                    action={
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setBoard(ALL);
                          setClassLevel(ALL);
                        }}
                      >
                        Show every course
                      </Button>
                    }
                  />
                </div>
              ) : (
                <ul className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {shown.map((course) => (
                    <li key={course.id}>
                      <Tilt max={5}>
                        <Card spotlight interactive className="h-full">
                          <div className="flex flex-wrap gap-2">
                            <Badge tone="brand">{course.board}</Badge>
                            <Badge>Class {course.classLevel}</Badge>
                          </div>
                          <h3 className="mt-4 font-display text-heading font-medium text-ink">
                            {course.name}
                          </h3>
                          <p className="mt-1 text-sm text-ink-muted">{course.subject}</p>
                          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                            {course.branches.map((branch) => (
                              <li key={branch.id}>
                                <Link
                                  to={`/centers/${branch.slug}`}
                                  className="inline-flex items-center gap-1.5 rounded-sm text-ink underline-offset-4 hover:underline"
                                >
                                  <MapPin
                                    aria-hidden="true"
                                    className="size-4 text-brand"
                                    strokeWidth={1.5}
                                  />
                                  {branch.name}, {branch.city}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </Card>
                      </Tilt>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </Container>
    </section>
  );
}
