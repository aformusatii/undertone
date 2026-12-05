import type { ApiErrorBody, ApiErrorCode } from '@app/shared';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/**
 * An error we throw on purpose. `app.onError` turns it into the standard
 * `{ error: { code, message, fields? } }` JSON body with the given status.
 * Anything else that is thrown becomes a generic 500.
 */
export class AppError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ApiErrorCode;
  readonly fields: Record<string, string> | undefined;

  constructor(
    status: ContentfulStatusCode,
    code: ApiErrorCode,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
      },
    };
  }
}

export function validationError(fields: Record<string, string>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid values.', fields);
}

export function userNotFound(id: number): AppError {
  return new AppError(404, 'NOT_FOUND', `User ${id} was not found.`);
}

export function emailTaken(): AppError {
  return new AppError(409, 'EMAIL_TAKEN', 'A user with this email already exists.', {
    email: 'This email is already in use.',
  });
}

/**
 * True when SQLite rejected a write because of a UNIQUE constraint.
 * Drizzle wraps driver errors in DrizzleQueryError, so we look at `cause` too.
 */
export function isUniqueConstraintError(error: unknown): boolean {
  const driverError = error instanceof DrizzleQueryError ? error.cause : error;
  return (
    typeof driverError === 'object' &&
    driverError !== null &&
    'code' in driverError &&
    driverError.code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}
