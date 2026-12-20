import { useQuery } from '@tanstack/react-query';
import type { HealthReport } from '@study-shack/shared';
import { apiGet } from '../../lib/api-client.ts';

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiGet<HealthReport>('/health', signal),
    refetchInterval: 30_000,
  });
}
