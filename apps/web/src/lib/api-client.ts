import type { PageMeta } from '@study-shack/shared';

// Calls the API under /api/v1 and unwraps the response envelope.
// Success: { data, meta? } returns data. Error: { error: { code, message, fields? } } throws ApiError.
// Some routes (health) send data with a non-200 status, so data is read before the status is checked.

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string[]> | undefined;

  constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// The sign-in state lives in features/auth. It plugs itself in here, so this file
// does not import it (the two would otherwise import each other).
interface AuthHooks {
  // The current access token, or null when signed out.
  getAccessToken: () => string | null;
  // Gets a new access token with the refresh cookie. Resolves to the new token, or null.
  refresh: () => Promise<string | null>;
}

let authHooks: AuthHooks = { getAccessToken: () => null, refresh: () => Promise.resolve(null) };

export function setAuthHooks(hooks: AuthHooks): void {
  authHooks = hooks;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal | undefined;
  // Set to false for calls that must not carry or renew the access token (sign in, refresh).
  auth?: boolean;
}

interface Envelope<T> {
  data: T;
  meta?: PageMeta;
}

async function send(
  method: Method,
  path: string,
  options: RequestOptions,
  token: string | null,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  // A FormData body (file uploads) sets its own Content-Type, with the boundary between parts.
  const isForm = options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    return await fetch(`/api/v1${path}`, {
      method,
      headers,
      // The refresh cookie only goes to /api/v1/auth, and only on same-site requests.
      credentials: 'same-origin',
      ...(options.body instanceof FormData
        ? { body: options.body }
        : options.body !== undefined
          ? { body: JSON.stringify(options.body) }
          : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server. Check your connection and try again.',
    );
  }
}

async function read<T>(response: Response): Promise<Envelope<T>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(response.status, 'BAD_RESPONSE', 'The server sent an unexpected reply.');
  }

  if (typeof body === 'object' && body !== null) {
    if ('data' in body) return body as Envelope<T>;
    if ('error' in body) {
      const error = (
        body as { error: { code: string; message: string; fields?: Record<string, string[]> } }
      ).error;
      throw new ApiError(response.status, error.code, error.message, error.fields);
    }
  }
  throw new ApiError(response.status, 'BAD_RESPONSE', 'The server sent an unexpected reply.');
}

async function request<T>(
  method: Method,
  path: string,
  options: RequestOptions = {},
): Promise<Envelope<T>> {
  const useAuth = options.auth !== false;
  const token = useAuth ? authHooks.getAccessToken() : null;
  const response = await send(method, path, options, token);

  // The access token lasts 15 minutes. When it has run out the API answers 401; get a new
  // one quietly with the refresh cookie and send the request once more. The person never notices.
  if (response.status === 401 && useAuth && token) {
    const fresh = await authHooks.refresh();
    if (fresh) return read<T>(await send(method, path, options, fresh));
  }
  return read<T>(response);
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request<T>('GET', path, { signal })).data;
}

// For paginated lists: returns the rows together with { page, limit, total }.
export async function apiGetList<T>(
  path: string,
  signal?: AbortSignal,
): Promise<{ items: T[]; meta: PageMeta }> {
  const envelope = await request<T[]>('GET', path, { signal });
  return {
    items: envelope.data,
    meta: envelope.meta ?? { page: 1, limit: envelope.data.length, total: envelope.data.length },
  };
}

export async function apiPost<T>(
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<T> {
  return (await request<T>('POST', path, { ...options, body: body ?? {} })).data;
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return (await request<T>('PATCH', path, { body })).data;
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  return (await request<T>('PUT', path, { body })).data;
}

// Sends files. `form` is a FormData with the files appended under the field the route expects.
// POST adds files; PUT replaces the one there is (a profile photo).
export async function apiUpload<T>(
  path: string,
  form: FormData,
  method: 'POST' | 'PUT' = 'POST',
): Promise<T> {
  return (await request<T>(method, path, { body: form })).data;
}

export async function apiDelete<T>(path: string, body?: unknown): Promise<T> {
  return (await request<T>('DELETE', path, body === undefined ? {} : { body })).data;
}

// Fetches a private file (a study material photo) as raw bytes.
//
// An <img src> cannot do this: the browser would ask for the picture without the
// "Authorization" header that carries the login, and the API would refuse. So the file
// is fetched here, with the login, and the page shows it from memory (see PrivateImage).
export async function apiGetBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const token = authHooks.getAccessToken();
  let response = await send('GET', path, { signal }, token);
  if (response.status === 401 && token) {
    const fresh = await authHooks.refresh();
    if (fresh) response = await send('GET', path, { signal }, fresh);
  }
  if (response.ok) return response.blob();
  // A refusal comes in the usual error envelope; read() turns it into an ApiError.
  await read<never>(response);
  throw new ApiError(response.status, 'BAD_RESPONSE', 'The server sent an unexpected reply.');
}

// Copies the server's field errors onto a React Hook Form form, and returns the
// message to show for the form as a whole (or null when every error has a field).
export function applyFieldErrors<Field extends string>(
  error: unknown,
  fields: ReadonlyArray<Field>,
  setError: (field: Field, error: { message: string }) => void,
): string | null {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  let placed = false;
  for (const field of fields) {
    const message = error.fields?.[field]?.[0];
    if (message) {
      setError(field, { message });
      placed = true;
    }
  }
  return placed ? null : error.message;
}
