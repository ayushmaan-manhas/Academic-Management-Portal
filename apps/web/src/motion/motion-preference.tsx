import { LazyMotion, MotionConfig } from 'motion/react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readStored, writeStored } from '../lib/storage.ts';
import { useMediaQuery } from '../lib/use-media-query.ts';

const STORAGE_KEY = 'study-shack:reduce-motion';

interface MotionPreference {
  // True when heavy motion must be off: the device asks for it, or the user switched it on.
  reduced: boolean;
  // The in-app switch on its own.
  userReduced: boolean;
  // True when the device setting asks for reduced motion.
  systemReduced: boolean;
  setUserReduced: (value: boolean) => void;
}

const MotionPreferenceContext = createContext<MotionPreference | null>(null);

// Motion's animation engine is one of the largest things in the app, so it is not in
// the first download. Screens are built from the small `m` components
// (`import * as m from 'motion/react-m'`), and LazyMotion fetches the engine for all of
// them as soon as the app starts. Until it arrives an `m` element simply sits in its
// starting state. Never import the full `motion` component: it would bring the engine
// back into the first download (lint refuses it).
//
// The request goes out as soon as this file runs, ahead of the page's own lazy parts,
// so the engine is not left waiting behind them on a slow connection.
const motionFeatures = import('./motion-features.ts').then((module) => module.default);
const loadMotionFeatures = () => motionFeatures;

// Decides whether motion is reduced, and tells both Motion and the CSS about it:
// - Motion drops transform animations and keeps fades (MotionConfig).
// - CSS reads data-reduce-motion on <html> (see styles/theme.css).
export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const systemReduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [userReduced, setUserReducedState] = useState(() => readStored(STORAGE_KEY) === 'true');
  const reduced = systemReduced || userReduced;

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduced);
  }, [reduced]);

  const value = useMemo<MotionPreference>(
    () => ({
      reduced,
      userReduced,
      systemReduced,
      setUserReduced: (next) => {
        setUserReducedState(next);
        writeStored(STORAGE_KEY, next ? 'true' : null);
      },
    }),
    [reduced, userReduced, systemReduced],
  );

  return (
    <MotionPreferenceContext.Provider value={value}>
      <LazyMotion features={loadMotionFeatures}>
        <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
      </LazyMotion>
    </MotionPreferenceContext.Provider>
  );
}

export function useMotionPreference(): MotionPreference {
  const value = useContext(MotionPreferenceContext);
  if (!value) {
    throw new Error('useMotionPreference must be used inside MotionPreferenceProvider');
  }
  return value;
}

// The hook most components need: should heavy motion be off?
export function useReducedMotion(): boolean {
  return useMotionPreference().reduced;
}
