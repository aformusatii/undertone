// Shared pagination primitives. Entity-specific query schemas (tracks, history)
// live in their own files and build on these.

export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

/** Generic paginated response envelope. */
export type Paginated<T> = {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};
