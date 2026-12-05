import type { ApiErrorBody, Paginated, User, UserInput } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { type DatabaseConnection, openDatabase } from '../../db/client.ts';
import { runMigrations } from '../../db/migrate.ts';
import { seedUsers } from '../../db/seed.ts';

// Every test gets a fresh in-memory database with the REAL migrations applied,
// so the tests exercise the same schema (constraints included) as production.
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  connection = openDatabase(':memory:');
  runMigrations(connection.db);
  app = createApp({ db: connection.db });
});

afterEach(() => {
  connection.sqlite.close();
});

const newUser: UserInput = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  role: 'admin',
  status: 'active',
};

function sendJson(method: 'POST' | 'PUT', path: string, body: unknown) {
  return app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function createUser(input: Partial<UserInput> = {}): Promise<User> {
  const res = await sendJson('POST', '/api/users', { ...newUser, ...input });
  expect(res.status).toBe(201);
  return (await res.json()) as User;
}

async function listUsers(query: string) {
  const res = await app.request(`/api/users${query}`);
  return { res, body: (await res.json()) as Paginated<User> & ApiErrorBody };
}

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('sets security headers', async () => {
    const res = await app.request('/api/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });
});

describe('CRUD', () => {
  it('creates, reads, updates and deletes a user', async () => {
    // Create
    const created = await createUser();
    expect(created).toMatchObject({ id: 1, ...newUser });
    expect(created.createdAt).toBe(created.updatedAt);

    // Read
    const getRes = await app.request(`/api/users/${created.id}`);
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual(created);

    // Update
    const putRes = await sendJson('PUT', `/api/users/${created.id}`, {
      ...newUser,
      firstName: 'Augusta',
      role: 'viewer',
    });
    expect(putRes.status).toBe(200);
    const updated = (await putRes.json()) as User;
    expect(updated).toMatchObject({ id: created.id, firstName: 'Augusta', role: 'viewer' });
    expect(updated.createdAt).toBe(created.createdAt);

    // Delete
    const delRes = await app.request(`/api/users/${created.id}`, { method: 'DELETE' });
    expect(delRes.status).toBe(204);
    expect(await delRes.text()).toBe('');

    const afterDelete = await app.request(`/api/users/${created.id}`);
    expect(afterDelete.status).toBe(404);
  });

  it('sets a Location header on create', async () => {
    const res = await sendJson('POST', '/api/users', newUser);
    expect(res.headers.get('location')).toBe('/api/users/1');
  });

  it('normalises the email before saving', async () => {
    const user = await createUser({ email: '  Ada@Example.COM ' });
    expect(user.email).toBe('ada@example.com');
  });
});

describe('404 Not Found', () => {
  it.each([
    ['GET', '/api/users/999'],
    ['PUT', '/api/users/999'],
    ['DELETE', '/api/users/999'],
  ] as const)('%s %s', async (method, path) => {
    const res = method === 'PUT' ? await sendJson('PUT', path, newUser) : await app.request(path, { method });
    expect(res.status).toBe(404);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.message).toContain('999');
  });

  it('answers unknown API paths with the JSON error shape', async () => {
    const res = await app.request('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(((await res.json()) as ApiErrorBody).error.code).toBe('NOT_FOUND');
  });
});

describe('400 Validation', () => {
  it('rejects an invalid body and reports every bad field', async () => {
    const res = await sendJson('POST', '/api/users', {
      firstName: '',
      lastName: 'X',
      email: 'nope',
      role: 'owner',
      status: 'active',
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields).toEqual({
      firstName: 'First name is required',
      email: 'Enter a valid email address',
      role: expect.any(String),
    });
  });

  it('rejects a non-numeric id', async () => {
    const res = await app.request('/api/users/abc');
    expect(res.status).toBe(400);
    expect(((await res.json()) as ApiErrorBody).error.fields).toHaveProperty('id');
  });

  it('rejects malformed JSON with the standard error shape', async () => {
    const res = await app.request('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"firstName":',
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as ApiErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects bodies over the size limit with 413', async () => {
    const res = await sendJson('POST', '/api/users', { ...newUser, firstName: 'x'.repeat(200 * 1024) });
    expect(res.status).toBe(413);
    expect(((await res.json()) as ApiErrorBody).error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('409 Duplicate email', () => {
  it('on create', async () => {
    await createUser();
    const res = await sendJson('POST', '/api/users', { ...newUser, firstName: 'Other' });
    expect(res.status).toBe(409);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.code).toBe('EMAIL_TAKEN');
    expect(body.error.fields).toHaveProperty('email');
  });

  it('on create, ignoring case', async () => {
    await createUser();
    const res = await sendJson('POST', '/api/users', { ...newUser, email: 'ADA@example.com' });
    expect(res.status).toBe(409);
  });

  it('on update, when taking another user’s email', async () => {
    await createUser();
    const grace = await createUser({ firstName: 'Grace', email: 'grace@example.com' });
    const res = await sendJson('PUT', `/api/users/${grace.id}`, { ...newUser, firstName: 'Grace' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as ApiErrorBody).error.code).toBe('EMAIL_TAKEN');
  });

  it('allows a user to keep their own email on update', async () => {
    const ada = await createUser();
    const res = await sendJson('PUT', `/api/users/${ada.id}`, { ...newUser, lastName: 'King' });
    expect(res.status).toBe(200);
  });
});

describe('GET /api/users pagination', () => {
  beforeEach(() => {
    seedUsers(connection.db, 23);
  });

  it('uses the defaults (page 1, 10 per page, newest first)', async () => {
    const { res, body } = await listUsers('');
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ page: 1, pageSize: 10, total: 23, totalPages: 3 });
    expect(body.data).toHaveLength(10);
    const createdAts = body.data.map((u) => u.createdAt);
    expect(createdAts).toEqual([...createdAts].sort().reverse());
  });

  it('returns a partial last page', async () => {
    const { body } = await listUsers('?page=3&pageSize=10');
    expect(body.data).toHaveLength(3);
    expect(body).toMatchObject({ page: 3, total: 23, totalPages: 3 });
  });

  it('returns an empty page (not an error) beyond the last page', async () => {
    const { res, body } = await listUsers('?page=99');
    expect(res.status).toBe(200);
    expect(body.data).toEqual([]);
    expect(body).toMatchObject({ page: 99, total: 23, totalPages: 3 });
  });

  it('visits every user exactly once across pages', async () => {
    const ids: number[] = [];
    for (const page of [1, 2, 3]) {
      const { body } = await listUsers(`?page=${page}&sortBy=role&sortDir=asc`);
      ids.push(...body.data.map((u) => u.id));
    }
    expect(new Set(ids).size).toBe(23);
  });

  it('reports totalPages 1 for an empty table', async () => {
    seedUsers(connection.db, 0);
    const { body } = await listUsers('');
    expect(body).toMatchObject({ data: [], total: 0, totalPages: 1 });
  });

  it.each([
    ['?page=0', 'page'],
    ['?page=-1', 'page'],
    ['?page=abc', 'page'],
    ['?pageSize=20', 'pageSize'],
    ['?pageSize=1000', 'pageSize'],
  ])('rejects %s with 400', async (query, field) => {
    const { res, body } = await listUsers(query);
    expect(res.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields).toHaveProperty(field);
  });
});

describe('GET /api/users sorting', () => {
  beforeEach(() => {
    seedUsers(connection.db, 23);
  });

  it.each(['firstName', 'lastName', 'email', 'role', 'status', 'createdAt'] as const)(
    'sorts by %s in both directions',
    async (field) => {
      const { body: ascBody } = await listUsers(`?sortBy=${field}&sortDir=asc&pageSize=50`);
      const { body: descBody } = await listUsers(`?sortBy=${field}&sortDir=desc&pageSize=50`);
      const ascValues = ascBody.data.map((u) => u[field]);
      const descValues = descBody.data.map((u) => u[field]);
      // SQLite compares text by byte value (BINARY collation), like this sort.
      expect(ascValues).toEqual([...ascValues].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
      expect(descValues).toEqual([...ascValues].reverse());
    },
  );

  it.each(['password', 'id; DROP TABLE users', ''])('rejects sortBy=%j (whitelist)', async (sortBy) => {
    const { res, body } = await listUsers(`?sortBy=${encodeURIComponent(sortBy)}`);
    expect(res.status).toBe(400);
    expect(body.error.fields).toHaveProperty('sortBy');
  });

  it('rejects an invalid sortDir', async () => {
    const { res, body } = await listUsers('?sortDir=sideways');
    expect(res.status).toBe(400);
    expect(body.error.fields).toHaveProperty('sortDir');
  });
});
