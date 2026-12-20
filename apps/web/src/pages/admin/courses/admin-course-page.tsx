import { ArrowLeft, BookX, EyeOff, FileText, MapPin, Pencil, Plus, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { AdminCourse, Material } from '@study-shack/shared';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Notice,
  Pagination,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import {
  MATERIAL_PAGE_SIZE,
  useAdminCourse,
  useMaterials,
} from '../../../features/courses/course-queries.ts';
import { CourseStatusBadge } from '../../../features/courses/course-status.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { MaterialCard } from './material-card.tsx';
import { MaterialFormDialog } from './material-form-dialog.tsx';

const backLinkClasses =
  'inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink';

function BackLink() {
  return (
    <Link to="/admin/courses" className={backLinkClasses}>
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
      All courses
    </Link>
  );
}

// Why the course is, or is not, on the website. Visitors see a course only while it is
// active and taught at a branch that is itself showing.
function WebsiteNote({ course }: { course: AdminCourse }) {
  const edit = (
    <ButtonLink to={`/admin/courses/${course.id}/edit`} variant="secondary" size="sm">
      Edit the course
    </ButtonLink>
  );
  if (course.status === 'archived') {
    return (
      <Notice tone="info" title="This course is archived" action={edit}>
        It is off the website. Its study material is kept, and you can restore the course at any
        time.
      </Notice>
    );
  }
  if (course.branches.length === 0) {
    return (
      <Notice tone="warning" title="Not on the website yet" action={edit}>
        This course has no branch. Choose where it is taught, and it will show on the website.
      </Notice>
    );
  }
  if (!course.branches.some((branch) => branch.isActive)) {
    return (
      <Notice tone="warning" title="Not on the website" action={edit}>
        Every branch that teaches this course is hidden from the website.
      </Notice>
    );
  }
  return null;
}

function Materials({ course }: { course: AdminCourse }) {
  const [page, setPage] = useState(1);
  const materials = useMaterials(course.id, page);
  const [dialog, setDialog] = useState<{ open: boolean; material: Material | null }>({
    open: false,
    material: null,
  });
  const total = materials.data?.meta.total ?? 0;

  const add = (): void => setDialog({ open: true, material: null });

  return (
    <section aria-labelledby="materials-title" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 id="materials-title" className="font-display text-heading font-medium text-ink">
            Study material
          </h3>
          <p className="mt-1 text-sm leading-6 text-ink-muted">
            Notes, links and photos for the students of this course. Pinned items come first, then
            the newest.
          </p>
        </div>
        <Button
          onClick={add}
          leftIcon={<Plus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Add material
        </Button>
      </div>

      {materials.isPending ? (
        <SkeletonGroup label="Loading the study material" className="grid gap-4">
          <Skeleton className="h-44 rounded-card" />
          <Skeleton className="h-44 rounded-card" />
        </SkeletonGroup>
      ) : materials.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The study material could not load"
            description={
              materials.error instanceof ApiError
                ? materials.error.message
                : 'Check your connection and try again.'
            }
            action={
              <Button variant="secondary" onClick={() => void materials.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : materials.data.items.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={FileText}
            title="No study material yet"
            description="Post the first item: a title, some text, and any links or photos of your notes."
            action={<Button onClick={add}>Add material</Button>}
          />
        </Card>
      ) : (
        <ul className="grid gap-4">
          {materials.data.items.map((material) => (
            <li key={material.id}>
              <MaterialCard
                material={material}
                courseId={course.id}
                onEdit={(item) => setDialog({ open: true, material: item })}
              />
            </li>
          ))}
        </ul>
      )}

      {total > MATERIAL_PAGE_SIZE ? (
        <Pagination page={page} limit={MATERIAL_PAGE_SIZE} total={total} onPageChange={setPage} />
      ) : null}

      <MaterialFormDialog
        open={dialog.open}
        // Closing keeps the item, so the dialog's title does not change as it leaves.
        onClose={() => setDialog((current) => ({ ...current, open: false }))}
        courseId={course.id}
        courseName={course.name}
        material={dialog.material}
      />
    </section>
  );
}

// One course (/admin/courses/:id): what it is, where it is taught, and its study material.
export function AdminCoursePage() {
  const { id } = useParams();
  const query = useAdminCourse(id);

  if (query.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <SkeletonGroup label="Loading the course" className="grid gap-6">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-44 rounded-card" />
        </SkeletonGroup>
      </div>
    );
  }

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <BackLink />
        <Card padded={false}>
          <EmptyState
            tone={missing ? 'neutral' : 'danger'}
            icon={missing ? BookX : WifiOff}
            title={missing ? 'This course was not found' : 'This course could not load'}
            description={
              missing ? 'It may have been deleted.' : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/admin/courses">All courses</ButtonLink>
              ) : (
                <Button variant="secondary" onClick={() => void query.refetch()}>
                  Try again
                </Button>
              )
            }
          />
        </Card>
      </div>
    );
  }

  const course = query.data;
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <BackLink />
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-title font-semibold break-words text-ink">
              {course.name}
            </h2>
            <CourseStatusBadge status={course.status} />
          </div>
          <p className="mt-1 text-ink-muted">
            {course.board} board, class {course.classLevel}, {course.subject}
          </p>
        </div>
        <ButtonLink
          to={`/admin/courses/${course.id}/edit`}
          variant="secondary"
          leftIcon={<Pencil aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Edit course
        </ButtonLink>
      </header>

      <WebsiteNote course={course} />

      <Card>
        <div className="grid gap-4">
          {course.description ? (
            <p className="leading-7 break-words whitespace-pre-wrap text-ink">
              {course.description}
            </p>
          ) : null}
          <div>
            <h3 className="text-sm font-medium text-ink-muted">Taught at</h3>
            {course.branches.length === 0 ? (
              <p className="mt-2 text-ink">No branch yet.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {course.branches.map((branch) => (
                  <li key={branch.id}>
                    {/* A hidden branch gets its own icon and words, not only a duller colour. */}
                    <Badge
                      tone={branch.isActive ? 'brand' : 'neutral'}
                      icon={branch.isActive ? MapPin : EyeOff}
                    >
                      {branch.name}, {branch.city}
                      {branch.isActive ? null : ' (hidden)'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>

      {/* The key starts the list again at page 1 when a different course is opened. */}
      <Materials key={course.id} course={course} />
    </div>
  );
}
