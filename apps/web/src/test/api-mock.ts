import { vi } from 'vitest';
import type { AuthSession, AuthUser } from '@study-shack/shared';

// A pretend API for tests. Each handler answers one "METHOD /path" with a status and a body
// in the real envelope shape, and every call is remembered so tests can check what was sent.

type Reply = {
  status?: number;
  data?: unknown;
  // For lists: the page numbers that travel beside the rows.
  meta?: { page: number; limit: number; total: number };
  error?: { code: string; message: string; fields?: Record<string, string[]> };
};
type Handler = (request: { body: unknown; headers: Record<string, string> }) => Reply;

export interface ApiMock {
  calls: Array<{
    method: string;
    path: string;
    body: unknown;
    headers: Record<string, string>;
    // The form, when the request carried files.
    form: FormData | undefined;
  }>;
  on(route: string, handler: Handler | Reply): void;
  callsTo(route: string): ApiMock['calls'];
}

export function mockApi(): ApiMock {
  const handlers = new Map<string, Handler>();
  const mock: ApiMock = {
    calls: [],
    on(route, handler) {
      handlers.set(route, typeof handler === 'function' ? handler : () => handler);
    },
    callsTo(route) {
      return mock.calls.filter((call) => `${call.method} ${call.path}` === route);
    },
  };

  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const path = input.replace('/api/v1', '');
      const headers = (init.headers ?? {}) as Record<string, string>;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      const form = init.body instanceof FormData ? init.body : undefined;
      mock.calls.push({ method, path, body, headers, form });

      const handler = handlers.get(`${method} ${path}`);
      const reply: Reply = handler
        ? handler({ body, headers })
        : { status: 404, error: { code: 'NOT_FOUND', message: `No mock for ${method} ${path}` } };
      const status = reply.status ?? (reply.error ? 400 : 200);
      const payload = reply.error
        ? { error: reply.error }
        : { data: reply.data ?? {}, ...(reply.meta ? { meta: reply.meta } : {}) };
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
  return mock;
}

export function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'u1',
    role: 'admin',
    username: 'teacher',
    name: 'Asha Rao',
    email: 'asha@example.com',
    mustChangePassword: false,
    preferences: { theme: 'system', reduceMotion: false },
    ...overrides,
  };
}

export function makeSession(user: AuthUser = makeUser(), accessToken = 'token-1'): AuthSession {
  return { accessToken, expiresIn: 900, user };
}
