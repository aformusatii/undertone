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

/**
 * Secrets must never reach a log line (constitution "Secrets", FR-101). Errors
 * from `fetch` and JSON bodies can carry an Authorization header or a settings
 * payload verbatim, so anything that looks like a credential is masked before
 * it is printed. The patterns are deliberately broad: a false positive only
 * hides a value in a developer log, a miss would leak a key.
 */
const SECRET_PATTERNS: readonly [RegExp, string][] = [
  [/\bBearer\s+[^\s,;"'}\]]+/gi, 'Bearer [redacted]'],
  [
    /\b(api[_-]?key|apikey|token|secret|password|passwd|credentials|authorization)(["']?\s*[:=]\s*["']?)[^\s,;"'}\]]+/gi,
    '$1$2[redacted]',
  ],
  [/("credentials"\s*:\s*)"[^"]*"/gi, '$1"[redacted]"'],
];

export function redactSecrets(text: string): string {
  let redacted = text;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, replacement);
  }
  return redacted;
}

/** Logs a server-side error through the redaction filter. Never sends it out. */
export function logServerError(context: string | null, error: unknown): void {
  const raw = error instanceof Error ? (error.stack ?? error.message) : String(error);
  const message = redactSecrets(raw);
  if (context === null) console.error(message);
  else console.error(`[${context}] ${message}`);
}
