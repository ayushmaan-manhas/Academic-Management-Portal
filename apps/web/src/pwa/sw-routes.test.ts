import { describe, expect, it } from 'vitest';
import { appLinkOf, INBOX_LINK, isWorthSaving, pushMessageOf, routeOf } from './sw-routes.ts';

const ORIGIN = 'https://studyshack.example';
const precached = new Set(['/index.html', '/favicon.svg', '/icons/icon-192.png']);

const route = (path: string, options: { method?: string; mode?: string } = {}) =>
  routeOf(
    {
      method: options.method ?? 'GET',
      mode: options.mode ?? 'cors',
      url: path.startsWith('http') ? path : ORIGIN + path,
    },
    ORIGIN,
    precached,
  );

describe('what the service worker saves', () => {
  const answer = (contentType: string, status = 200, type: ResponseType = 'basic') => ({
    status,
    type,
    headers: new Headers({ 'content-type': contentType }),
  });

  it('keeps a built file', () => {
    expect(isWorthSaving(answer('text/javascript'))).toBe(true);
    expect(isWorthSaving(answer('font/woff2'))).toBe(true);
  });

  it('never keeps a web page in place of a file that is gone', () => {
    expect(isWorthSaving(answer('text/html; charset=utf-8'))).toBe(false);
  });

  it('keeps no failed, partial or outside answer', () => {
    expect(isWorthSaving(answer('text/javascript', 404))).toBe(false);
    expect(isWorthSaving(answer('text/javascript', 206))).toBe(false);
    expect(isWorthSaving(answer('text/javascript', 200, 'cors'))).toBe(false);
  });
});

describe('which requests the service worker answers', () => {
  it('answers a page visit with the saved shell, whatever the address', () => {
    expect(route('/', { mode: 'navigate' })).toBe('shell');
    expect(route('/student/fees/abc?tab=pay', { mode: 'navigate' })).toBe('shell');
    expect(route('/start?to=notifications', { mode: 'navigate' })).toBe('shell');
  });

  it('never touches the API, the live connection or uploads', () => {
    expect(route('/api/v1/me/fees')).toBe('pass');
    expect(route('/api/v1/files/receipts/abc', { mode: 'navigate' })).toBe('pass');
    expect(route('/socket.io/?EIO=4&transport=polling')).toBe('pass');
    expect(route('/uploads/branches/photo.webp')).toBe('pass');
  });

  it('leaves anything that is not a plain read alone', () => {
    expect(route('/api/v1/auth/login', { method: 'POST' })).toBe('pass');
    expect(route('/assets/index-abc.js', { method: 'HEAD' })).toBe('pass');
  });

  it('keeps built files, and serves the files saved at install', () => {
    expect(route('/assets/index-abc123.js')).toBe('asset');
    expect(route('/assets/inter-latin-wght-normal-abc.woff2')).toBe('asset');
    expect(route('/favicon.svg')).toBe('precached');
    expect(route('/icons/icon-192.png')).toBe('precached');
  });

  it('passes on files it was not told about, and its own script', () => {
    expect(route('/manifest.webmanifest')).toBe('pass');
    expect(route('/sw.js')).toBe('pass');
    expect(route('/sw.js', { mode: 'navigate' })).toBe('pass');
  });

  it('leaves other sites alone, such as the map tiles', () => {
    expect(route('https://tiles.openfreemap.org/planet/14/1/2.pbf')).toBe('pass');
    expect(route('https://evil.example/assets/index-abc.js')).toBe('pass');
  });
});

describe('what a push turns into', () => {
  it('uses the message as sent', () => {
    expect(
      pushMessageOf({
        title: 'Fee reminder',
        body: 'Your fee for December is due.',
        link: '/student/fees/abc',
        tag: 'inbox-1',
      }),
    ).toEqual({
      title: 'Fee reminder',
      body: 'Your fee for December is due.',
      link: '/student/fees/abc',
      tag: 'inbox-1',
    });
  });

  it('still shows something sensible when the data is missing or broken', () => {
    const fallback = {
      title: 'The Study Shack',
      body: 'You have a new notification.',
      link: INBOX_LINK,
      tag: 'study-shack',
    };
    expect(pushMessageOf(null)).toEqual(fallback);
    expect(pushMessageOf('hello')).toEqual(fallback);
    expect(pushMessageOf({ title: '   ', body: 42, link: 7 })).toEqual(fallback);
  });

  it('opens only pages of this app', () => {
    expect(appLinkOf('/admin/registrations')).toBe('/admin/registrations');
    expect(appLinkOf('https://example.com/phish')).toBe(INBOX_LINK);
    expect(appLinkOf('//example.com/phish')).toBe(INBOX_LINK);
    expect(appLinkOf('javascript:alert(1)')).toBe(INBOX_LINK);
    expect(appLinkOf(undefined)).toBe(INBOX_LINK);
  });
});
