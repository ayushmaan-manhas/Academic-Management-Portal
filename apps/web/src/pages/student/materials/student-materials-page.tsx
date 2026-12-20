import { ArrowLeft, BookOpen, BookX, ChevronRight, FolderOpen, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { MyCourse } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Pagination,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import { MaterialView } from '../../../features/courses/material-view.tsx';
import {
  MY_MATERIAL_PAGE_SIZE,
  useMyCourses,
  useMyMaterials,
} from '../../../features/students/my-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';

function itemsLabel(count: number): string {
  if (count === 0) return 'Nothing posted yet';
  return count === 1 ? '1 item' : `${count} items`;
}

function CourseCard({ course }: { course: MyCourse }) {
  return (
    // The whole card is the link.
    <Link to={`/student/materials/${course.id}`} className="block rounded-card">
      <Card interactive>
        <span className="flex items-center gap-4">
          <span className="glass grid size-12 shrink-0 place-items-center rounded-full text-brand">
            <BookOpen aria-hidden="true" className="size-6" strokeWidth={1.5} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-lg font-medium break-words text-ink">
              {course.subject}
            </span>
            <span className="block text-sm text-ink-muted">
              {course.board}, class {course.classLevel} · {itemsLabel(course.materialCount)}
            </span>
            {course.latestMaterialAt ? (
              <span className="mt-1 block text-sm text-ink-muted">
                Newest: {formatDateTime(course.latestMaterialAt)}
              </span>
            ) : null}
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
        </span>
      </Card>
    </Link>
  );
}

// "Study material" (/student/materials): the student's courses. Each one opens its
// notes, links and photos.
export function StudentMaterialsPage() {
  const courses = useMyCourses();

  return (
    <div className="grid gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Study material</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          Notes, links and photos your teacher has posted for your courses.
        </p>
      </header>

      {courses.isPending ? (
        <SkeletonGroup label="Loading your courses" className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
        </SkeletonGroup>
      ) : courses.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="Your courses could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void courses.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : courses.data.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={FolderOpen}
            title="No courses yet"
            description="Once your teacher gives you your courses, their study material shows here."
          />
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {courses.data.map((course) => (
            <li key={course.id}>
              <CourseCard course={course} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const backLink = (
  <Link
    to="/student/materials"
    className="inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink"
  >
    <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
    All my courses
  </Link>
);

// One course's study material (/student/materials/:courseId). The API answers "not
// found" for a course the student is not in, exactly as for one that does not exist.
export function StudentCourseMaterialsPage() {
  const { courseId } = useParams();
  const [page, setPage] = useState(1);
  const courses = useMyCourses();
  const materials = useMyMaterials(courseId, page);
  const course = courses.data?.find((entry) => entry.id === courseId);
  const total = materials.data?.meta.total ?? 0;

  if (materials.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        {backLink}
        <SkeletonGroup label="Loading the study material" className="grid gap-4">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-48 rounded-card" />
          <Skeleton className="h-48 rounded-card" />
        </SkeletonGroup>
      </div>
    );
  }

  if (materials.isError) {
    const missing = materials.error instanceof ApiError && materials.error.status === 404;
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        {backLink}
        <Card padded={false}>
          <EmptyState
            tone={missing ? 'neutral' : 'danger'}
            icon={missing ? BookX : WifiOff}
            title={
              missing ? 'This is not one of your courses' : 'The study material could not load'
            }
            description={
              missing
                ? 'You can read the material of the courses you are enrolled in. If one is missing, ask your teacher.'
                : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/student/materials">All my courses</ButtonLink>
              ) : (
                <Button variant="secondary" onClick={() => void materials.refetch()}>
                  Try again
                </Button>
              )
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      {backLink}
      <header>
        <h2 className="font-display text-title font-semibold break-words text-ink">
          {course?.name ?? 'Study material'}
        </h2>
        {total > 0 ? (
          <p className="mt-1 text-ink-muted">
            {itemsLabel(total)}, newest first. Pinned items stay at the top.
          </p>
        ) : null}
      </header>

      {materials.data.items.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={FolderOpen}
            title="Nothing posted yet"
            description="When your teacher posts notes for this course, they show here."
          />
        </Card>
      ) : (
        <ul className="grid gap-4">
          {materials.data.items.map((material) => (
            <li key={material.id}>
              <MaterialView material={material} />
            </li>
          ))}
        </ul>
      )}

      {total > MY_MATERIAL_PAGE_SIZE ? (
        <Pagination
          page={page}
          limit={MY_MATERIAL_PAGE_SIZE}
          total={total}
          onPageChange={setPage}
        />
      ) : null}
    </div>
  );
}
