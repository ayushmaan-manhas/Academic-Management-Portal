import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { AuthBoot } from '../features/auth/auth-boot.tsx';
import { branchDetailKey } from '../features/branches/branch-queries.ts';
import { readEarlyBranch } from '../features/branches/early-branch.ts';
import { MotionPreferenceProvider } from '../motion/motion-preference.tsx';
import { ThemeProvider } from './theme/theme-provider.tsx';

// A toast shows only after someone has done something, so the toast code is not in the
// first download. It is asked for as soon as the app starts and arrives a moment later.
const Toaster = lazy(async () => ({
  default: (await import('../components/ui/toaster.tsx')).Toaster,
}));

// Everything the whole app needs, in one wrapper:
// - TanStack Query for server state (one client for the app)
// - the theme (dark or light)
// - the motion preference (reduced motion)
// - the sign-in state (AuthBoot signs the person back in when the app starts)
// - the toast messages
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
      },
    });
    // A branch page opened directly: index.html asked for the branch while this code was
    // downloading. If the answer is already here, the page can show it in its first frame.
    const branch = readEarlyBranch();
    if (branch) client.setQueryData(branchDetailKey(branch.slug), branch);
    return client;
  });

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MotionPreferenceProvider>
          <AuthBoot />
          {children}
          <Suspense fallback={null}>
            <Toaster />
          </Suspense>
        </MotionPreferenceProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
