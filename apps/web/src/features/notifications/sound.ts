import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../lib/storage.ts';

// An optional soft sound when a notification arrives. It is off until the person
// switches it on, and the choice is kept on this device.

const SOUND_KEY = 'study-shack:notification-sound';
const listeners = new Set<() => void>();

export function isSoundOn(): boolean {
  return readStored(SOUND_KEY) === '1';
}

export function setSoundOn(on: boolean): void {
  writeStored(SOUND_KEY, on ? '1' : null);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSoundSetting(): boolean {
  return useSyncExternalStore(subscribe, isSoundOn);
}

let context: AudioContext | undefined;

// Two short, quiet notes made by the browser itself, so there is no sound file to
// download. Browsers stay silent until the person has clicked something on the page;
// a sound that cannot play is simply skipped.
export function playChime(): void {
  if (!isSoundOn() || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    const audio = context;
    void audio.resume().catch(() => undefined);
    const start = audio.currentTime;
    for (const [index, frequency] of [659.25, 880].entries()) {
      const at = start + index * 0.14;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      // Fade each note in and out, so there is no click at either end.
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.06, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.32);
    }
  } catch {
    // No sound on this device.
  }
}
