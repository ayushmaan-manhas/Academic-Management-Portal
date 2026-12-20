import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { AuthUser, Preferences } from '@study-shack/shared';
import { useTheme } from '../../app/theme/theme-provider.tsx';
import { apiPatch } from '../../lib/api-client.ts';
import { useMotionPreference } from '../../motion/motion-preference.tsx';
import { bootSession, setUser, useAuth } from './auth-store.ts';

// Mounted once, near the top of the app. It has no markup of its own. It:
// - signs the person back in when the app starts (silent refresh)
// - empties cached server data when the signed-in user changes, so one person never
//   sees another's data on a shared computer
// - keeps the theme and reduce-motion choices in step with the account, so they
//   follow the person to their other devices
export function AuthBoot() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { choice, setChoice } = useTheme();
  const { userReduced, setUserReduced } = useMotionPreference();

  useEffect(() => {
    void bootSession();
  }, []);

  const userId = user?.id ?? null;
  const previousUserId = useRef<string | null>(null);
  useEffect(() => {
    if (previousUserId.current !== null && previousUserId.current !== userId) {
      queryClient.clear();
    }
    previousUserId.current = userId;
  }, [userId, queryClient]);

  // What the account is known to hold. Null while signed out.
  const synced = useRef<{ userId: string; preferences: Preferences } | null>(null);
  const adopting = useRef(false);

  useEffect(() => {
    if (!user) {
      synced.current = null;
      return;
    }

    // Just signed in: the account's choices win over this browser's.
    if (synced.current?.userId !== user.id) {
      synced.current = { userId: user.id, preferences: { ...user.preferences } };
      adopting.current = true;
      // Outside the effect, because changing the theme re-renders at once (flushSync).
      queueMicrotask(() => {
        setUserReduced(user.preferences.reduceMotion);
        setChoice(user.preferences.theme);
        adopting.current = false;
      });
      return;
    }
    if (adopting.current) return;

    // Signed in and something was changed here: save it to the account.
    const local: Preferences = { theme: choice, reduceMotion: userReduced };
    const saved = synced.current.preferences;
    if (local.theme === saved.theme && local.reduceMotion === saved.reduceMotion) return;
    synced.current = { userId: user.id, preferences: local };
    apiPatch<AuthUser>('/me/preferences', local)
      .then(setUser)
      .catch(() => {
        // The choice still applies on this device; it will be sent again on the next change.
      });
  }, [user, choice, userReduced, setChoice, setUserReduced]);

  return null;
}
