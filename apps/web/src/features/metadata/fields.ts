import type { FieldSource, MetadataField } from '@app/shared';

/** The editable metadata fields in the order ux.md §5 shows them. */
export const EDITABLE_FIELDS: { id: MetadataField; label: string; numeric?: boolean }[] = [
  { id: 'title', label: 'Title' },
  { id: 'artist', label: 'Artist' },
  { id: 'album', label: 'Album' },
  { id: 'albumArtist', label: 'Album artist' },
  { id: 'trackNo', label: 'Track no.', numeric: true },
  { id: 'discNo', label: 'Disc no.', numeric: true },
  { id: 'year', label: 'Year', numeric: true },
  { id: 'genre', label: 'Genre' },
  { id: 'composer', label: 'Composer' },
  { id: 'comment', label: 'Comment' },
];

export const SOURCE_LABEL: Record<FieldSource, string> = {
  tag: 'Tag',
  auto: 'Auto',
  lookup: 'Lookup',
  ai: 'AI',
  manual: 'Manual',
};

/** Source badge colours: subtle, text only (no artwork anywhere). */
export function sourceClass(source: FieldSource): string {
  switch (source) {
    case 'manual':
      return 'border-brand/40 bg-brand/10 text-brand';
    case 'lookup':
      return 'border-border bg-selection text-text';
    case 'ai':
      return 'border-border bg-selection text-text';
    case 'auto':
      return 'border-border bg-surface text-text-muted';
    default:
      return 'border-transparent bg-transparent text-text-muted';
  }
}
