import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/app-error.js';
import { logger } from '../lib/logger.js';

// Turns every error into the error envelope: { error: { code, message, fields? } }.
// Express needs all four parameters to recognise this as an error handler.
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const fields: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || 'body';
      (fields[key] ??= []).push(issue.message);
    }
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid.', fields },
    });
    return;
  }

  // Express's JSON parser throws this when the request body is not valid JSON.
  if (isJsonParseError(err)) {
    res.status(400).json({
      error: { code: 'BAD_JSON', message: 'The request body is not valid JSON.' },
    });
    return;
  }

  logger.error({ err, method: req.method, url: req.originalUrl }, 'Unhandled error');
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
  });
};

function isJsonParseError(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed'
  );
}
