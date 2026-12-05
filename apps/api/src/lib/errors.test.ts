import { afterEach, describe, expect, it, vi } from 'vitest';
import { logServerError, redactSecrets } from './errors.ts';

/**
 * Constitution "Secrets": API keys are stored server-side, never returned in
 * full and never logged (FR-101). Every log path goes through redaction.
 */
describe('redactSecrets', () => {
  it.each([
    'Authorization: Bearer sk-live-abcdef123456',
    'https://api.example.com/v1?api_key=sk-live-abcdef123456&model=x',
    '{"apiKey":"sk-live-abcdef123456","model":"gpt"}',
    'credentials=provider-secret-value',
    '{"credentials":"provider-secret-value"}',
    "token: 'abc123def456'",
    'password=hunter2',
  ])('masks the credential in %j', (input) => {
    const output = redactSecrets(input);
    expect(output).not.toMatch(/sk-live|provider-secret-value|abc123def456|hunter2/);
    expect(output).toMatch(/redacted/i);
  });

  it('leaves ordinary messages readable', () => {
    const message = 'ENOENT: no such file or directory, open /music/Rock/Song.mp3';
    expect(redactSecrets(message)).toBe(message);
  });

  it('does not hide the word token when it carries no value', () => {
    expect(redactSecrets('The token expired.')).toBe('The token expired.');
  });
});

describe('logServerError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs the stack with an Authorization header redacted', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('upstream said: Authorization: Bearer sk-live-abcdef123456');
    logServerError('metadata', error);

    expect(spy).toHaveBeenCalledOnce();
    const line = String(spy.mock.calls[0]?.[0] ?? '');
    expect(line).toContain('[metadata]');
    expect(line).not.toContain('sk-live-abcdef123456');
  });
});
