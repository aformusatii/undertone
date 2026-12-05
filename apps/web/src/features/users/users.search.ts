import { USERS_LIST_DEFAULTS, type UsersListQuery, usersListSearchSchema } from '@app/shared';

// The /users URL search params ARE the list state (page, pageSize, sortBy,
// sortDir). They are validated with the forgiving shared schema: a broken
// link falls back to defaults instead of showing an error page.
export const usersSearchSchema = usersListSearchSchema;
export const USERS_SEARCH_DEFAULTS: UsersListQuery = USERS_LIST_DEFAULTS;
export type UsersSearch = UsersListQuery;
