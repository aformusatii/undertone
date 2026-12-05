import { USER_ROLES, USER_STATUSES } from '@app/shared';
import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    // UNIQUE gives us the index for duplicate checks and is the final guard
    // against two concurrent requests registering the same email.
    email: text('email').notNull().unique(),
    role: text('role', { enum: USER_ROLES }).notNull(),
    status: text('status', { enum: USER_STATUSES }).notNull(),
    // ISO-8601 strings sort correctly as text and need no conversion in JSON.
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    // `text({ enum })` only narrows the TypeScript type; these CHECKs make
    // the database itself reject invalid values too.
    check('users_role_check', sql`${table.role} IN ('admin', 'editor', 'viewer')`),
    check('users_status_check', sql`${table.status} IN ('active', 'inactive')`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
