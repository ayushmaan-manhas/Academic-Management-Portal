import { Archive, CircleCheck } from 'lucide-react';
import type { CourseStatus } from '@study-shack/shared';
import { Badge } from '../../components/ui/index.ts';

// The icon and the word carry the status, not the colour alone.
export function CourseStatusBadge({ status }: { status: CourseStatus }) {
  return status === 'active' ? (
    <Badge tone="success" icon={CircleCheck}>
      Active
    </Badge>
  ) : (
    <Badge tone="neutral" icon={Archive}>
      Archived
    </Badge>
  );
}
