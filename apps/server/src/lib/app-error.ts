// An error we expect and can explain to the client, e.g. "not found" or "conflict".
// Anything that is not an AppError becomes a generic 500 and is logged.
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string[]> | undefined;

  constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
