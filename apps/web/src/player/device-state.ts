import type { RadioStation } from '@app/shared';
import type { RepeatMode } from './queue-store.ts';

/**
 * Per-device state (FR-046/047, research.md §11). Stored in localStorage only:
 * nothing here is synchronised between devices, and nothing is sent to the
 * server except the device name attached to a recorded play.
 *
 * Hydration is paused by contract: loading this state never starts audio. The
 * player restores the track, position and queue, then waits for a gesture.
 */

export const DEVICE_STATE_KEY = 'undertone.device.v1';

export type ThemeMode = 'system' | 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

export type CurrentItem = { kind: 'track'; trackId: number } | { kind: 'radio'; stationId: number };

/**
 * Enough of a track to rebuild the queue (and its titles) after a reload.
 * Only local device state: the server is never told about it (FR-046).
 */
export type PersistedTrack = {
  id: number;
  path: string;
  title: string;
  artist?: string | null;
  album?: string | null;
  durationMs: number;
};

export type PersistedQueue = {
  /** Original insertion order. */
  trackIds: number[];
  /** Shuffled order, or null when shuffle is off. */
  shuffledTrackIds: number[] | null;
  currentTrackId: number | null;
  /** Position of the current entry in `trackIds` (survives duplicate tracks). */
  currentIndex?: number | null;
  /** Snapshot of the entries, so the bar can show titles before any request. */
  tracks?: PersistedTrack[];
};

export type DeviceState = {
  version: 1;
  deviceName: string;
  currentItem: CurrentItem | null;
  /**
   * Snapshot of the current radio station, so a reopened app can show its name
   * before any request. Only local: stations are never queued as tracks.
   */
  radioStation: RadioStation | null;
  positionMs: number;
  queue: PersistedQueue;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
  lastView: string;
  columns: string[];
  columnWidths: Record<string, number>;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  /** Mode and density are per device; the colour theme is shared. */
  mode: ThemeMode;
  density: Density;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const DEFAULT_COLUMNS = ['title', 'artist', 'album', 'year', 'genre', 'duration'];

type NavigatorLike = { userAgent?: string; platform?: string };

/** "Chrome on macOS" — a helpful default the owner can rename (FR-047). */
export function defaultDeviceName(navigatorLike: NavigatorLike = {}): string {
  const userAgent = navigatorLike.userAgent ?? '';
  const platform = navigatorLike.platform ?? '';

  let browser = 'Browser';
  if (/Edg\//.test(userAgent)) browser = 'Edge';
  else if (/OPR\//.test(userAgent)) browser = 'Opera';
  else if (/Chrome\//.test(userAgent)) browser = 'Chrome';
  else if (/Firefox\//.test(userAgent)) browser = 'Firefox';
  else if (/Safari\//.test(userAgent)) browser = 'Safari';

  let os = 'Device';
  if (/Android/i.test(userAgent)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(userAgent)) os = 'iOS';
  else if (/Mac/i.test(platform) || /Mac OS X/i.test(userAgent)) os = 'macOS';
  else if (/Win/i.test(platform) || /Windows/i.test(userAgent)) os = 'Windows';
  else if (/Linux/i.test(platform) || /Linux/i.test(userAgent)) os = 'Linux';

  return `${browser} on ${os}`;
}

function browserNavigator(): NavigatorLike {
  if (typeof navigator === 'undefined') return {};
  return { userAgent: navigator.userAgent, platform: navigator.platform };
}

export function defaultDeviceState(navigatorLike: NavigatorLike = browserNavigator()): DeviceState {
  return {
    version: 1,
    deviceName: defaultDeviceName(navigatorLike),
    currentItem: null,
    radioStation: null,
    positionMs: 0,
    queue: { trackIds: [], shuffledTrackIds: null, currentTrackId: null },
    shuffle: false,
    repeat: 'off',
    volume: 0.8,
    muted: false,
    lastView: 'files',
    columns: [...DEFAULT_COLUMNS],
    columnWidths: {},
    sortBy: 'title',
    sortDir: 'asc',
    mode: 'system',
    density: 'comfortable',
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPersistedTrack(value: unknown): value is PersistedTrack {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.id) &&
    (value.id as number) > 0 &&
    typeof value.path === 'string' &&
    value.path !== '' &&
    typeof value.title === 'string' &&
    typeof value.durationMs === 'number' &&
    Number.isFinite(value.durationMs) &&
    value.durationMs >= 0 &&
    (value.artist === null || value.artist === undefined || typeof value.artist === 'string') &&
    (value.album === null || value.album === undefined || typeof value.album === 'string')
  );
}

function isPersistedRadioStation(value: unknown): value is RadioStation {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.id) &&
    (value.id as number) > 0 &&
    typeof value.name === 'string' &&
    value.name !== '' &&
    typeof value.url === 'string' &&
    value.url !== '' &&
    typeof value.addedAt === 'string' &&
    Number.isInteger(value.position)
  );
}

/**
 * Merges a stored blob onto the defaults, keeping only fields of the expected
 * type. A corrupt or older blob never breaks the app; it falls back field by
 * field.
 */
export function mergeDeviceState(stored: unknown, base = defaultDeviceState()): DeviceState {
  if (!isRecord(stored)) return base;

  const merged: DeviceState = { ...base };

  if (typeof stored.deviceName === 'string' && stored.deviceName.trim() !== '') {
    merged.deviceName = stored.deviceName;
  }
  if (stored.currentItem === null) merged.currentItem = null;
  else if (isRecord(stored.currentItem)) {
    if (stored.currentItem.kind === 'track' && Number.isInteger(stored.currentItem.trackId)) {
      merged.currentItem = { kind: 'track', trackId: stored.currentItem.trackId as number };
    } else if (stored.currentItem.kind === 'radio' && Number.isInteger(stored.currentItem.stationId)) {
      merged.currentItem = { kind: 'radio', stationId: stored.currentItem.stationId as number };
    }
  }
  if (stored.radioStation === null) merged.radioStation = null;
  else if (isPersistedRadioStation(stored.radioStation)) {
    merged.radioStation = stored.radioStation;
  }
  if (typeof stored.positionMs === 'number' && Number.isFinite(stored.positionMs) && stored.positionMs >= 0) {
    merged.positionMs = stored.positionMs;
  }
  if (isRecord(stored.queue)) {
    const ids = Array.isArray(stored.queue.trackIds)
      ? stored.queue.trackIds.filter((id): id is number => Number.isInteger(id))
      : [];
    const shuffled = Array.isArray(stored.queue.shuffledTrackIds)
      ? stored.queue.shuffledTrackIds.filter((id): id is number => Number.isInteger(id))
      : null;
    const tracks = Array.isArray(stored.queue.tracks)
      ? stored.queue.tracks.filter(isPersistedTrack)
      : undefined;
    merged.queue = {
      trackIds: ids,
      shuffledTrackIds: shuffled,
      currentTrackId: Number.isInteger(stored.queue.currentTrackId)
        ? (stored.queue.currentTrackId as number)
        : null,
      currentIndex: Number.isInteger(stored.queue.currentIndex)
        ? (stored.queue.currentIndex as number)
        : null,
      tracks,
    };
  }
  if (typeof stored.shuffle === 'boolean') merged.shuffle = stored.shuffle;
  if (stored.repeat === 'off' || stored.repeat === 'all' || stored.repeat === 'one') {
    merged.repeat = stored.repeat;
  }
  if (typeof stored.volume === 'number' && Number.isFinite(stored.volume)) {
    merged.volume = Math.min(1, Math.max(0, stored.volume));
  }
  if (typeof stored.muted === 'boolean') merged.muted = stored.muted;
  if (typeof stored.lastView === 'string' && stored.lastView !== '') merged.lastView = stored.lastView;
  if (Array.isArray(stored.columns)) {
    merged.columns = stored.columns.filter((column): column is string => typeof column === 'string');
  }
  if (isRecord(stored.columnWidths)) {
    const widths: Record<string, number> = {};
    for (const [key, value] of Object.entries(stored.columnWidths)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) widths[key] = value;
    }
    merged.columnWidths = widths;
  }
  if (typeof stored.sortBy === 'string') merged.sortBy = stored.sortBy;
  if (stored.sortDir === 'asc' || stored.sortDir === 'desc') merged.sortDir = stored.sortDir;
  if (stored.mode === 'system' || stored.mode === 'light' || stored.mode === 'dark')
    merged.mode = stored.mode;
  if (stored.density === 'comfortable' || stored.density === 'compact') merged.density = stored.density;

  return merged;
}

function safeStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null; // private mode or disabled storage: the app still works
  }
}

export function loadDeviceState(storage: StorageLike | null = safeStorage()): DeviceState {
  if (storage === null) return defaultDeviceState();
  try {
    const raw = storage.getItem(DEVICE_STATE_KEY);
    if (raw === null) return defaultDeviceState();
    return mergeDeviceState(JSON.parse(raw));
  } catch {
    return defaultDeviceState();
  }
}

/** Shallow merge of a patch; returns the state that was written. */
export function saveDeviceState(
  patch: Partial<DeviceState>,
  storage: StorageLike | null = safeStorage(),
): DeviceState {
  const current = loadDeviceState(storage);
  const next: DeviceState = { ...current, ...patch, version: 1 };
  if (typeof storage?.setItem === 'function') {
    try {
      storage.setItem(DEVICE_STATE_KEY, JSON.stringify(next));
    } catch {
      // Quota or disabled storage: state simply does not survive a reload.
    }
  }
  return next;
}

export function clearDeviceState(storage: StorageLike | null = safeStorage()): void {
  try {
    storage?.removeItem(DEVICE_STATE_KEY);
  } catch {
    // ignore
  }
}
