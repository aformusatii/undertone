import type { Paginated, User, UserInput, UserSortField, UsersListQuery } from '@app/shared';
import { asc, count, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type UserRow, users } from '../../db/schema.ts';

// The repository is the only place that talks to the database for users.
// It knows nothing about HTTP: routes decide status codes and error bodies.

/**
 * Maps the public sort names (validated by the shared whitelist) to columns.
 * Because this is a fixed object, a user-supplied string can never reach SQL.
 */
const SORT_COLUMNS = {
  firstName: users.firstName,
  lastName: users.lastName,
  email: users.email,
  role: users.role,
  status: users.status,
  createdAt: users.createdAt,
} as const satisfies Record<UserSortField, unknown>;

function toUser(row: UserRow): User {
  // Columns and API fields have the same names today; keeping an explicit
  // mapping means a future internal column will not leak into the API.
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listUsers(db: Db, query: UsersListQuery): Paginated<User> {
  const direction = query.sortDir === 'asc' ? asc : desc;

  const rows = db
    .select()
    .from(users)
    // `id` is the tie-breaker: many users share a role or status, and without
    // a unique second key SQLite may return them in a different order on each
    // page, so a row could appear twice or be skipped while paging.
    .orderBy(direction(SORT_COLUMNS[query.sortBy]), direction(users.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize)
    .all();

  const total = db.select({ value: count() }).from(users).get()?.value ?? 0;

  return {
    data: rows.map(toUser),
    page: query.page,
    pageSize: query.pageSize,
    total,
    // Never 0, so the UI can always say "page 1 of 1" for an empty table.
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export function findUserById(db: Db, id: number): User | undefined {
  const row = db.select().from(users).where(eq(users.id, id)).get();
  return row ? toUser(row) : undefined;
}

export function findUserByEmail(db: Db, email: string): User | undefined {
  const row = db.select().from(users).where(eq(users.email, email)).get();
  return row ? toUser(row) : undefined;
}

export function insertUser(db: Db, input: UserInput, now = new Date()): User {
  const timestamp = now.toISOString();
  const row = db
    .insert(users)
    .values({ ...input, createdAt: timestamp, updatedAt: timestamp })
    .returning()
    .get();
  return toUser(row);
}

/** Returns the updated user, or undefined if no user has this id. */
export function updateUser(db: Db, id: number, input: UserInput, now = new Date()): User | undefined {
  const row = db
    .update(users)
    .set({ ...input, updatedAt: now.toISOString() })
    .where(eq(users.id, id))
    .returning()
    .get();
  return row ? toUser(row) : undefined;
}

/** Returns true if a user was deleted. */
export function deleteUser(db: Db, id: number): boolean {
  const result = db.delete(users).where(eq(users.id, id)).run();
  return result.changes > 0;
}
