import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PushConfig } from '@study-shack/shared';
import { apiGet } from '../../lib/api-client.ts';
import { readPushState, turnPushOff, turnPushOn, type PushState } from './push-device.ts';

export const pushKeys = {
  all: ['push'] as const,
  config: ['push', 'config'] as const,
  state: (publicKey: string | null) => ['push', 'state', publicKey] as const,
};

// The server's public key (null when push is off there). It does not change while the
// app is open.
export function usePushConfig() {
  return useQuery({
    queryKey: pushKeys.config,
    queryFn: ({ signal }) => apiGet<PushConfig>('/push/key', signal),
    staleTime: Infinity,
  });
}

// What this browser can do and has chosen. Read fresh each time the card shows: the
// person may have changed the permission in the browser's settings meanwhile.
export function usePushState(publicKey: string | null | undefined) {
  return useQuery({
    queryKey: pushKeys.state(publicKey ?? null),
    queryFn: () => readPushState(publicKey ?? null),
    enabled: publicKey !== undefined,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useSetPush(userId: string, publicKey: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean): Promise<PushState> =>
      on && publicKey ? turnPushOn(userId, publicKey) : turnPushOff(userId),
    onSuccess: (state) => queryClient.setQueryData(pushKeys.state(publicKey), state),
    onError: () => void queryClient.invalidateQueries({ queryKey: pushKeys.state(publicKey) }),
  });
}
