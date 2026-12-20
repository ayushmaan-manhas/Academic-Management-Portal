import { Compass } from 'lucide-react';
import { ButtonLink, Card, EmptyState } from '../../components/ui/index.ts';
import { useAuth } from '../../features/auth/auth-store.ts';
import { portalHome } from '../../features/auth/guards.tsx';

// An address inside a portal that has no page (yet).
export function PortalNotFoundPage() {
  const { user } = useAuth();

  return (
    <Card padded={false} className="mx-auto max-w-xl">
      <EmptyState
        icon={Compass}
        title="There is no page here"
        description="The address may be mistyped, or this part of the portal has not been built yet."
        action={
          <ButtonLink to={user ? portalHome(user.role) : '/'}>Go to the dashboard</ButtonLink>
        }
      />
    </Card>
  );
}
