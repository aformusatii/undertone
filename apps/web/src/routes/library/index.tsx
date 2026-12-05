import { TRACK_LIST_DEFAULTS, trackListSearchSchema } from '@app/shared';
import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { LibraryPage } from '@/features/library/pages/LibraryPage.tsx';

// The URL is the list state: page, page size, sort, search and quick filters.
// Defaults are stripped so /library stays short; a hand-edited value falls back
// instead of erroring (shared forgiving schema).
export const Route = createFileRoute('/library/')({
  validateSearch: trackListSearchSchema,
  search: {
    middlewares: [stripSearchParams(TRACK_LIST_DEFAULTS)],
  },
  component: LibraryPage,
});
