import { z } from 'zod';

// ---------------------------------------------------------------------------
// The pagination + sorting contract for GET /api/users.
// The SAME schema validates the API query string and the web URL (/users?...),
// so a link copied from the browser is always a valid API request.
// ---------------------------------------------------------------------------

export const PAGE_SIZES = [10, 25, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

/** Whitelist of sortable columns. Anything else is rejected (never passed to SQL). */
export const USER_SORT_FIELDS = ['firstName', 'lastName', 'email', 'role', 'status', 'createdAt'] as const;
export type UserSortField = (typeof USER_SORT_FIELDS)[number];

export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export const USERS_LIST_DEFAULTS = {
  page: 1,
  pageSize: 10,
  sortBy: 'createdAt',
  sortDir: 'desc',
} as const satisfies UsersListQuery;

// Query-string values are always strings on the server, while TanStack Router
// gives us numbers, so we coerce. `z.coerce.number<unknown>` keeps the input
// type loose for both callers.
const pageSchema = z.coerce
  .number<unknown>()
  .int('Page must be a whole number')
  .min(1, 'Page must be 1 or greater');

const pageSizeSchema = z.coerce
  .number<unknown>()
  .pipe(z.literal(PAGE_SIZES, { error: `Page size must be one of ${PAGE_SIZES.join(', ')}` }));

/**
 * Strict version: used by the API. Invalid values produce a 400 error.
 * Missing values fall back to the defaults.
 */
export const usersListQuerySchema = z.object({
  page: pageSchema.default(USERS_LIST_DEFAULTS.page),
  pageSize: pageSizeSchema.default(USERS_LIST_DEFAULTS.pageSize),
  sortBy: z.enum(USER_SORT_FIELDS).default(USERS_LIST_DEFAULTS.sortBy),
  sortDir: z.enum(SORT_DIRECTIONS).default(USERS_LIST_DEFAULTS.sortDir),
});

export type UsersListQuery = {
  page: number;
  pageSize: PageSize;
  sortBy: UserSortField;
  sortDir: SortDirection;
};

/**
 * Forgiving version: used by the web router's `validateSearch`.
 * A hand-edited or outdated link (e.g. ?pageSize=999) silently falls back to
 * the default instead of crashing the page.
 */
export const usersListSearchSchema = z.object({
  page: pageSchema.catch(USERS_LIST_DEFAULTS.page).default(USERS_LIST_DEFAULTS.page),
  pageSize: pageSizeSchema.catch(USERS_LIST_DEFAULTS.pageSize).default(USERS_LIST_DEFAULTS.pageSize),
  sortBy: z.enum(USER_SORT_FIELDS).catch(USERS_LIST_DEFAULTS.sortBy).default(USERS_LIST_DEFAULTS.sortBy),
  sortDir: z.enum(SORT_DIRECTIONS).catch(USERS_LIST_DEFAULTS.sortDir).default(USERS_LIST_DEFAULTS.sortDir),
});

/** Generic paginated response envelope. */
export type Paginated<T> = {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};
