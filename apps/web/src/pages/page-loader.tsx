import { Container, Skeleton, SkeletonGroup } from '../components/ui/index.ts';

// Shown while a lazily loaded page is being fetched.
//
// On the public site it fills the screen (`fill`). A short placeholder would leave the
// footer in view, and the footer would then jump down when the page arrives (a "layout
// shift"). The portals have no footer, so there it stays its natural height.
export function PageLoader({ fill = false }: { fill?: boolean }) {
  return (
    <Container className={fill ? 'min-h-svh py-10' : 'py-10'}>
      <SkeletonGroup label="Loading page" className="grid gap-4">
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <Skeleton className="h-4 w-full max-w-xl" />
        <Skeleton className="h-4 w-5/6 max-w-lg" />
        <Skeleton className="mt-6 h-48 w-full rounded-card" />
      </SkeletonGroup>
    </Container>
  );
}
