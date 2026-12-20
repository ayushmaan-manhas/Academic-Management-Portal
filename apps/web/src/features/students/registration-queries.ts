import { useMutation, useQuery } from '@tanstack/react-query';
import type { RegistrationInput, UsernameAvailable } from '@study-shack/shared';
import { apiGet, apiPost } from '../../lib/api-client.ts';

// Registration from the website.

// Asks whether a username is free. `username` is null while what is typed is not yet a
// valid username, and then nothing is asked. An answer is reused for half a minute, so
// typing a name, changing it and coming back does not ask again.
export function useUsernameCheck(username: string | null) {
  return useQuery({
    queryKey: ['registrations', 'username-available', username],
    queryFn: ({ signal }) =>
      apiGet<UsernameAvailable>(
        `/registrations/username-available?username=${encodeURIComponent(username ?? '')}`,
        signal,
      ),
    enabled: username !== null,
    staleTime: 30_000,
    retry: false,
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegistrationInput) =>
      apiPost<{ received: boolean }>('/registrations', input),
  });
}
