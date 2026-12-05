import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import {
  USERS_LIST_DEFAULTS,
  type UsersListQuery,
  usersListQuerySchema,
  usersListSearchSchema,
} from './pagination.schema.ts';

describe('usersListQuerySchema (strict, API)', () => {
  it('applies defaults when nothing is given', () => {
    expect(usersListQuerySchema.parse({})).toEqual(USERS_LIST_DEFAULTS);
  });

  it('coerces query-string values', () => {
    expect(
      usersListQuerySchema.parse({ page: '3', pageSize: '25', sortBy: 'email', sortDir: 'asc' }),
    ).toEqual({ page: 3, pageSize: 25, sortBy: 'email', sortDir: 'asc' });
  });

  it.each([
    ['page', '0'],
    ['page', 'abc'],
    ['page', '1.5'],
    ['pageSize', '20'],
    ['sortBy', 'password'],
    ['sortDir', 'up'],
  ])('rejects %s=%s', (key, value) => {
    const result = usersListQuerySchema.safeParse({ [key]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([key]);
  });

  it('infers the documented UsersListQuery type', () => {
    expectTypeOf<z.output<typeof usersListQuerySchema>>().toEqualTypeOf<UsersListQuery>();
  });
});

describe('usersListSearchSchema (forgiving, web URL)', () => {
  it('falls back to defaults for invalid values instead of failing', () => {
    expect(
      usersListSearchSchema.parse({ page: -4, pageSize: 999, sortBy: 'password', sortDir: 'x' }),
    ).toEqual(USERS_LIST_DEFAULTS);
  });

  it('keeps valid values', () => {
    expect(usersListSearchSchema.parse({ page: 2, pageSize: 50, sortBy: 'role', sortDir: 'asc' })).toEqual({
      page: 2,
      pageSize: 50,
      sortBy: 'role',
      sortDir: 'asc',
    });
  });
});
