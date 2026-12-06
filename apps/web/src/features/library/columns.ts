import type { Track, TrackSortField } from '@app/shared';
import { formatTime } from '@/player/audio-engine.ts';

/**
 * The library column catalogue (US5, acceptance 1). One definition is shared by
 * the Library table and the folder view (T087), so browsing a folder shows the
 * same metadata and the same per-device column choices. Text only: no artwork
 * or thumbnails ever appear in a column (constitution II).
 */

export const LIBRARY_COLUMN_IDS = [
  'title',
  'artist',
  'album',
  'year',
  'genre',
  'duration',
  'albumArtist',
  'trackNo',
  'discNo',
  'composer',
  'format',
  'bitrate',
  'sampleRate',
  'fileSize',
  'fileName',
  'folder',
  'dateAdded',
  'dateModified',
  'playCount',
  'lastPlayed',
] as const;

export type LibraryColumnId = (typeof LIBRARY_COLUMN_IDS)[number];

export type QuickFilterField = 'artist' | 'album' | 'genre';

export type LibraryColumn = {
  id: LibraryColumnId;
  label: string;
  sortField: TrackSortField;
  /** Width in pixels before the device resizes it. */
  defaultWidth: number;
  numeric?: boolean;
  /** Values that set a quick filter when clicked (FR-053). */
  quickFilter?: QuickFilterField;
  value: (track: Track) => string;
};

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function formatDate(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
}

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

function folderOf(track: Track): string {
  return track.path.slice(0, Math.max(0, track.path.length - track.name.length - 1));
}

export const LIBRARY_COLUMNS: LibraryColumn[] = [
  {
    id: 'title',
    label: 'Title',
    sortField: 'title',
    defaultWidth: 260,
    value: (track) => track.title,
  },
  {
    id: 'artist',
    label: 'Artist',
    sortField: 'artist',
    defaultWidth: 180,
    quickFilter: 'artist',
    value: (track) => track.artist ?? '',
  },
  {
    id: 'album',
    label: 'Album',
    sortField: 'album',
    defaultWidth: 180,
    quickFilter: 'album',
    value: (track) => track.album ?? '',
  },
  {
    id: 'year',
    label: 'Year',
    sortField: 'year',
    defaultWidth: 70,
    numeric: true,
    value: (track) => (track.year === null || track.year === undefined ? '' : String(track.year)),
  },
  {
    id: 'genre',
    label: 'Genre',
    sortField: 'genre',
    defaultWidth: 120,
    quickFilter: 'genre',
    value: (track) => track.genre ?? '',
  },
  {
    id: 'duration',
    label: 'Duration',
    sortField: 'duration',
    defaultWidth: 90,
    numeric: true,
    value: (track) => formatTime(track.durationMs),
  },
  {
    id: 'albumArtist',
    label: 'Album artist',
    sortField: 'albumArtist',
    defaultWidth: 180,
    value: (track) => track.albumArtist ?? '',
  },
  {
    id: 'trackNo',
    label: 'Track no.',
    sortField: 'trackNo',
    defaultWidth: 80,
    numeric: true,
    value: (track) => (track.trackNo === null || track.trackNo === undefined ? '' : String(track.trackNo)),
  },
  {
    id: 'discNo',
    label: 'Disc no.',
    sortField: 'discNo',
    defaultWidth: 80,
    numeric: true,
    value: (track) => (track.discNo === null || track.discNo === undefined ? '' : String(track.discNo)),
  },
  {
    id: 'composer',
    label: 'Composer',
    sortField: 'composer',
    defaultWidth: 160,
    value: (track) => track.composer ?? '',
  },
  {
    id: 'format',
    label: 'Format',
    sortField: 'format',
    defaultWidth: 80,
    value: (track) => track.format.toUpperCase(),
  },
  {
    id: 'bitrate',
    label: 'Bitrate',
    sortField: 'bitrate',
    defaultWidth: 90,
    numeric: true,
    value: (track) => (track.bitrateKbps ? `${track.bitrateKbps} kbps` : ''),
  },
  {
    id: 'sampleRate',
    label: 'Sample rate',
    sortField: 'sampleRate',
    defaultWidth: 100,
    numeric: true,
    value: (track) => (track.sampleRate ? `${track.sampleRate.toLocaleString()} Hz` : ''),
  },
  {
    id: 'fileSize',
    label: 'File size',
    sortField: 'fileSize',
    defaultWidth: 90,
    numeric: true,
    value: (track) => formatBytes(track.size),
  },
  {
    id: 'fileName',
    label: 'File name',
    sortField: 'fileName',
    defaultWidth: 200,
    value: (track) => track.name,
  },
  {
    id: 'folder',
    label: 'Folder',
    sortField: 'folder',
    defaultWidth: 180,
    value: folderOf,
  },
  {
    id: 'dateAdded',
    label: 'Date added',
    sortField: 'dateAdded',
    defaultWidth: 120,
    value: (track) => formatDate(track.addedAt),
  },
  {
    id: 'dateModified',
    label: 'Date modified',
    sortField: 'dateModified',
    defaultWidth: 120,
    value: (track) => formatDate(track.modifiedAt),
  },
  {
    id: 'playCount',
    label: 'Play count',
    sortField: 'playCount',
    defaultWidth: 90,
    numeric: true,
    value: (track) => String(track.playCount ?? 0),
  },
  {
    id: 'lastPlayed',
    label: 'Last played',
    sortField: 'lastPlayed',
    defaultWidth: 120,
    value: (track) => formatDate(track.lastPlayedAt),
  },
];

export const DEFAULT_LIBRARY_COLUMNS: LibraryColumnId[] = [
  'title',
  'artist',
  'album',
  'year',
  'genre',
  'duration',
];

const BY_ID = new Map(LIBRARY_COLUMNS.map((column) => [column.id, column]));

export function libraryColumn(id: LibraryColumnId): LibraryColumn {
  const column = BY_ID.get(id);
  if (!column) throw new Error(`Unknown column ${id}`);
  return column;
}

export function isLibraryColumnId(value: string): value is LibraryColumnId {
  return BY_ID.has(value as LibraryColumnId);
}

/** Stored ids → a valid, duplicate-free, non-empty column list. */
export function resolveColumnIds(stored: readonly string[] | undefined): LibraryColumnId[] {
  const seen = new Set<LibraryColumnId>();
  const ids: LibraryColumnId[] = [];
  for (const value of stored ?? []) {
    if (isLibraryColumnId(value) && !seen.has(value)) {
      seen.add(value);
      ids.push(value);
    }
  }
  return ids.length > 0 ? ids : [...DEFAULT_LIBRARY_COLUMNS];
}

/** Keeps a stored width usable, so a broken blob never breaks the table. */
export function resolveWidth(id: LibraryColumnId, widths: Record<string, number>): number {
  const stored = widths[id];
  if (typeof stored !== 'number' || !Number.isFinite(stored)) return libraryColumn(id).defaultWidth;
  return Math.min(640, Math.max(64, Math.round(stored)));
}
