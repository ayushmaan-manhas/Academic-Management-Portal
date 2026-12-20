import { BookOpen, Building2, GraduationCap, MapPin, type LucideIcon } from 'lucide-react';
import { Container, Skeleton, SkeletonGroup } from '../../../components/ui/index.ts';
import { usePublicStats } from '../../../features/branches/branch-queries.ts';
import { cn } from '../../../lib/cn.ts';
import { formatNumber } from '../../../lib/format.ts';
import { Counter } from '../../../motion/counter.tsx';
import { Reveal } from '../../../motion/reveal.tsx';

interface Stat {
  id: string;
  value: number;
  // The word after the number, for one and for many: "branch" / "branches".
  one: string;
  many: string;
  icon: LucideIcon;
}

// The academy's real numbers, counted up as they scroll into view.
//
// Only numbers above zero are shown: a brand-new site with "0 students" would look
// broken, and a made-up number would be a lie. If the numbers cannot load, the band is
// left out, since the page reads fine without it.
export function StatsBand({ className }: { className?: string }) {
  const stats = usePublicStats();

  if (stats.isError) return null;

  if (stats.isPending) {
    return (
      <Container className={className}>
        <SkeletonGroup label="Loading the academy's numbers" className="grid grid-cols-2 gap-4">
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
        </SkeletonGroup>
      </Container>
    );
  }

  const all: Stat[] = [
    {
      id: 'branches',
      value: stats.data.branches,
      one: 'branch',
      many: 'branches',
      icon: Building2,
    },
    { id: 'cities', value: stats.data.cities, one: 'city', many: 'cities', icon: MapPin },
    {
      id: 'students',
      value: stats.data.students,
      one: 'student',
      many: 'students',
      icon: GraduationCap,
    },
    { id: 'courses', value: stats.data.courses, one: 'course', many: 'courses', icon: BookOpen },
  ];
  const shown = all.filter((stat) => stat.value > 0);
  if (shown.length === 0) return null;

  return (
    <Container className={className}>
      <Reveal>
        <dl
          className={cn(
            'glass grid gap-px overflow-hidden rounded-card shadow-soft',
            shown.length >= 4 ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2',
            shown.length === 3 && 'sm:grid-cols-3',
            shown.length === 1 && 'grid-cols-1',
          )}
        >
          {shown.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.id} className="flex flex-col-reverse items-center gap-1 px-4 py-8">
                <dt className="flex items-center gap-2 text-sm text-ink-muted">
                  <Icon aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
                  {stat.value === 1 ? stat.one : stat.many}
                </dt>
                <dd className="font-display text-display font-semibold text-ink">
                  <Counter to={stat.value} format={formatNumber} />
                </dd>
              </div>
            );
          })}
        </dl>
      </Reveal>
    </Container>
  );
}
