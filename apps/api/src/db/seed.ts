import type { UserInput, UserRole, UserStatus } from '@app/shared';
import { sql } from 'drizzle-orm';
import { env } from '../env.ts';
import { type Db, openDatabase } from './client.ts';
import { runMigrations } from './migrate.ts';
import { type NewUserRow, users } from './schema.ts';

// Hand-written name lists, combined deterministically: the same seed always
// produces the same 50 users, which keeps screenshots and manual tests stable.
const FIRST_NAMES = [
  'Ada',
  'Alan',
  'Grace',
  'Linus',
  'Margaret',
  'Dennis',
  'Barbara',
  'Ken',
  'Frances',
  'Edsger',
  'Radia',
  'Tim',
  'Katherine',
  'Donald',
  'Hedy',
  'John',
  'Shafi',
  'Guido',
  'Sophie',
  'Bjarne',
  'Anita',
  'James',
  'Mary',
  'Niklaus',
  'Joan',
  'Brendan',
  'Evelyn',
  'Larry',
  'Lynn',
  'Rasmus',
];

const LAST_NAMES = [
  'Lovelace',
  'Turing',
  'Hopper',
  'Torvalds',
  'Hamilton',
  'Ritchie',
  'Liskov',
  'Thompson',
  'Allen',
  'Dijkstra',
  'Perlman',
  'Berners',
  'Johnson',
  'Knuth',
  'Lamarr',
  'McCarthy',
  'Goldwasser',
  'Rossum',
  'Wilson',
  'Stroustrup',
  'Borg',
  'Gosling',
  'Keller',
  'Wirth',
  'Clarke',
  'Eich',
  'Boyd',
  'Page',
  'Conway',
  'Lerdorf',
  'Nygaard',
];

const ROLES: UserRole[] = ['admin', 'editor', 'editor', 'viewer', 'viewer', 'viewer'];
const STATUSES: UserStatus[] = ['active', 'active', 'active', 'inactive'];

export const SEED_USER_COUNT = 50;

// Names in a fixed, reproducible order. Stepping through the last-name list
// with a stride of 7 (coprime with 31) mixes the pairs so neighbouring users
// do not share a surname.
export function buildSeedUsers(count = SEED_USER_COUNT): UserInput[] {
  const result: UserInput[] = [];
  for (let i = 0; i < count; i++) {
    const firstName = FIRST_NAMES[i % FIRST_NAMES.length] as string;
    const lastName = LAST_NAMES[(i * 7) % LAST_NAMES.length] as string;
    result.push({
      firstName,
      lastName,
      // The index keeps emails unique even if a name pair repeats.
      email: `${firstName}.${lastName}.${i + 1}@example.com`.toLowerCase(),
      role: ROLES[i % ROLES.length] as UserRole,
      status: STATUSES[i % STATUSES.length] as UserStatus,
    });
  }
  return result;
}

/** Replaces ALL users with the seed data. Intended for development only. */
export function seedUsers(db: Db, count = SEED_USER_COUNT): number {
  // Spread createdAt over the past months so "sort by created" is meaningful.
  const start = Date.UTC(2026, 0, 5, 9, 0, 0);
  const rows: NewUserRow[] = buildSeedUsers(count).map((user, i) => {
    const timestamp = new Date(start + i * 3 * 24 * 60 * 60 * 1000 + i * 37 * 60 * 1000).toISOString();
    return { ...user, createdAt: timestamp, updatedAt: timestamp };
  });

  db.transaction((tx) => {
    tx.delete(users).run();
    // Reset AUTOINCREMENT so seeded ids always start at 1.
    tx.run(sql`DELETE FROM sqlite_sequence WHERE name = 'users'`);
    // Drizzle refuses an empty values() list, so skip the insert for count 0.
    if (rows.length > 0) tx.insert(users).values(rows).run();
  });
  return rows.length;
}

// `npm run db:seed` runs this file directly.
if (import.meta.main) {
  const { db, sqlite } = openDatabase(env.DATABASE_PATH);
  runMigrations(db);
  const inserted = seedUsers(db);
  sqlite.close();
  console.log(`Seeded ${inserted} users into ${env.DATABASE_PATH}`);
}
