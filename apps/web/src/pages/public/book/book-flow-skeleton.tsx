import { Skeleton, SkeletonGroup } from '../../../components/ui/index.ts';

// The outline of the booking form while its code or the branches are on their way.
// It is as tall as the form it stands in for, so the footer does not jump when the
// form arrives.
export function BookFlowSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup
      label={label}
      className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start"
    >
      <Skeleton className="h-[72rem] rounded-card lg:h-[64rem]" />
      <Skeleton className="h-64 rounded-card max-lg:hidden" />
    </SkeletonGroup>
  );
}
