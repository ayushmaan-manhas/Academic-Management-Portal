import type { UserRole } from '@study-shack/shared';

// Extra fields this app puts on Express's request object.
declare global {
  namespace Express {
    interface Request {
      // Set by requireAuth. A student's identity always comes from here, never from the body or URL.
      user?: {
        id: string;
        role: UserRole;
        // The login (token family) the access token belongs to.
        familyId: string;
      };
      // Set by validate(): the request's body, query and params after the Zod check.
      valid?: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}

export {};
