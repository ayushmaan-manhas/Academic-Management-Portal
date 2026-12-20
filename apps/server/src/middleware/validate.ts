import type { Request, RequestHandler } from 'express';
import type { z } from 'zod';

interface Schemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

// Checks the request against Zod schemas before the controller runs.
// A failure throws a ZodError, which the error handler turns into a 400 with the field messages.
// The checked (and cleaned-up) values are kept on `req.valid`; read them with the helpers below.
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    req.valid = {
      ...(schemas.body ? { body: schemas.body.parse(req.body ?? {}) } : {}),
      ...(schemas.query ? { query: schemas.query.parse(req.query) } : {}),
      ...(schemas.params ? { params: schemas.params.parse(req.params) } : {}),
    };
    next();
  };
}

function read<T>(req: Request, part: 'body' | 'query' | 'params'): T {
  const value = req.valid?.[part];
  if (value === undefined) {
    throw new Error(`This route reads the validated ${part}, but has no validate() schema for it.`);
  }
  // The route's validate() call checked this value against the schema that T comes from.
  return value as T;
}

export const validBody = <T>(req: Request): T => read<T>(req, 'body');
export const validQuery = <T>(req: Request): T => read<T>(req, 'query');
export const validParams = <T>(req: Request): T => read<T>(req, 'params');
