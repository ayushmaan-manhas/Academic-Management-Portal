import type { Request } from 'express';
import type { ClientKind } from '@study-shack/shared';

// Details about who is calling, kept with each login and each audit entry.
export interface RequestInfo {
  client: ClientKind;
  userAgent: string;
  ip: string | null;
}

export function getRequestInfo(req: Request): RequestInfo {
  return {
    client: 'web',
    userAgent: (req.get('user-agent') ?? '').slice(0, 300),
    ip: req.ip ?? null,
  };
}

const BROWSERS: ReadonlyArray<[RegExp, string]> = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: ReadonlyArray<[RegExp, string]> = [
  [/Android/, 'Android'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
];

// Turns a User-Agent header into something a person recognises, e.g. "Chrome on Windows".
// It only has to be a helpful label for the devices list, so a few patterns are enough.
export function describeDevice(userAgent: string): string {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? 'Unknown device';
}
