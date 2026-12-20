import { BookOpen, Clock, GraduationCap, Images, Mail } from 'lucide-react';
import type { BranchDetail } from '@study-shack/shared';
import { Badge, ButtonLink, Card, EmptyState } from '../../../components/ui/index.ts';
import { openStreetMapHref } from '../../../features/branches/branch-links.ts';
import { LazyBranchMap } from '../../../features/branches/map/lazy-map.tsx';
import { PhotoGallery } from '../../../features/branches/photo-gallery.tsx';
import { Reveal } from '../../../motion/reveal.tsx';

// Everything on a branch page below its header: what the branch is like, its courses,
// its photos and the map. The header itself is in branch-page.tsx, which comes with the
// first download.
export function BranchDetails({ branch }: { branch: BranchDetail }) {
  const photos = branch.photos.map((photo, index) => ({
    ...photo,
    caption: `The Study Shack, ${branch.name}: photo ${index + 1}`,
  }));

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
      <div className="grid gap-6">
        <Reveal>
          <Card>
            <h2 className="font-display text-heading font-medium text-ink">About this branch</h2>
            {branch.description ? (
              <p className="mt-3 leading-7 whitespace-pre-line text-ink-muted">
                {branch.description}
              </p>
            ) : null}
            <dl className="mt-5 grid gap-4 text-sm">
              {branch.timingsText ? (
                <div className="flex gap-3">
                  <dt className="flex w-32 shrink-0 items-center gap-2 text-ink-muted">
                    <Clock aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
                    Timings
                  </dt>
                  <dd className="text-ink">{branch.timingsText}</dd>
                </div>
              ) : null}
              {branch.headTeacherName ? (
                <div className="flex gap-3">
                  <dt className="flex w-32 shrink-0 items-center gap-2 text-ink-muted">
                    <GraduationCap
                      aria-hidden="true"
                      className="size-4 text-brand"
                      strokeWidth={1.5}
                    />
                    Head teacher
                  </dt>
                  <dd className="text-ink">{branch.headTeacherName}</dd>
                </div>
              ) : null}
              {branch.email ? (
                <div className="flex gap-3">
                  <dt className="flex w-32 shrink-0 items-center gap-2 text-ink-muted">
                    <Mail aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
                    Email
                  </dt>
                  <dd className="min-w-0">
                    <a
                      href={`mailto:${branch.email}`}
                      className="rounded-sm break-all text-ink underline-offset-4 hover:underline"
                    >
                      {branch.email}
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>
        </Reveal>

        <Reveal>
          <Card>
            <h2 className="font-display text-heading font-medium text-ink">Courses here</h2>
            {branch.courses.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {branch.courses.map((course) => (
                  <li key={course.id}>
                    <Badge tone="brand" icon={BookOpen}>
                      {course.name}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={BookOpen}
                title="The course list is on its way"
                description="Ask the branch which boards, classes and subjects it teaches this term."
                action={
                  <ButtonLink to={`/contact?branch=${branch.id}`} variant="secondary">
                    Ask this branch
                  </ButtonLink>
                }
                className="py-8"
              />
            )}
          </Card>
        </Reveal>

        <Reveal>
          <Card>
            <h2 className="font-display text-heading font-medium text-ink">Photos</h2>
            {photos.length > 0 ? (
              <PhotoGallery photos={photos} className="mt-4" />
            ) : (
              <EmptyState
                icon={Images}
                title="Photos are coming soon"
                description="Visit the branch to see the classrooms for yourself."
                className="py-8"
              />
            )}
          </Card>
        </Reveal>
      </div>

      <div className="grid gap-4 lg:sticky lg:top-28">
        <LazyBranchMap
          branches={[{ id: branch.id, name: branch.name, location: branch.location }]}
          selectedId={branch.id}
          label={`Map showing The Study Shack, ${branch.name}`}
          className="h-80 shadow-soft sm:h-[28rem]"
        />
        <a
          href={openStreetMapHref(branch)}
          target="_blank"
          rel="noreferrer"
          className="justify-self-start rounded-sm text-sm font-medium text-brand underline-offset-4 hover:underline"
        >
          Open this place in OpenStreetMap
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}
