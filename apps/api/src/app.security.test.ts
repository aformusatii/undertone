import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import type { DatabaseConnection } from './db/client.ts';
import { createTestDatabase, createTestSettings } from './test-support/db.ts';

/**
 * Security headers and error shape at the HTTP boundary (T148). The app has no
 * login, so the reverse proxy and these headers are the only perimeter.
 */
describe('security headers', () => {
  let connection: DatabaseConnection;

  afterEach(() => {
    connection.sqlite.close();
  });

  function app() {
    connection = createTestDatabase();
    createTestSettings(connection.db, '/music');
    return createApp({ db: connection.db, musicDir: '/music' });
  }

  it('allows same-origin audio but no objects, framing or foreign scripts', async () => {
    const response = await app().request('/api/health');
    const csp = response.headers.get('content-security-policy') ?? '';

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("media-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("img-src 'self' data:");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('answers an unknown API path with a JSON 404, never the SPA shell', async () => {
    const response = await app().request('/api/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.message).not.toContain('at ');
  });
});
