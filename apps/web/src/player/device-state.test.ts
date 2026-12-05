import { describe, expect, it } from 'vitest';
import {
  clearDeviceState,
  DEFAULT_COLUMNS,
  DEVICE_STATE_KEY,
  defaultDeviceName,
  defaultDeviceState,
  loadDeviceState,
  mergeDeviceState,
  type StorageLike,
  saveDeviceState,
} from './device-state.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe('defaultDeviceName', () => {
  it('derives browser and OS from the user agent', () => {
    expect(
      defaultDeviceName({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        platform: 'MacIntel',
      }),
    ).toBe('Chrome on macOS');

    expect(
      defaultDeviceName({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/120.0',
        platform: 'Win32',
      }),
    ).toBe('Firefox on Windows');

    expect(
      defaultDeviceName({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
      }),
    ).toBe('Safari on iOS');

    expect(defaultDeviceName({ userAgent: 'something unknown' })).toBe('Browser on Device');
  });
});

describe('device state', () => {
  it('returns paused defaults when nothing is stored', () => {
    const state = defaultDeviceState({ userAgent: 'Chrome/1', platform: 'Linux' });
    expect(state).toMatchObject({
      version: 1,
      deviceName: 'Chrome on Linux',
      currentItem: null,
      positionMs: 0,
      shuffle: false,
      repeat: 'off',
      volume: 0.8,
      muted: false,
      mode: 'system',
      density: 'comfortable',
    });
    expect(state.columns).toEqual(DEFAULT_COLUMNS);
  });

  it('saves and reloads current item, position, queue and preferences', () => {
    const storage = new MemoryStorage();
    saveDeviceState(
      {
        deviceName: 'Kitchen phone',
        currentItem: { kind: 'track', trackId: 42 },
        positionMs: 151_000,
        queue: { trackIds: [42, 43, 44], shuffledTrackIds: [43, 42, 44], currentTrackId: 42 },
        shuffle: true,
        repeat: 'all',
        volume: 0.35,
        muted: true,
        lastView: '/files/Jazz',
        columns: ['title', 'duration'],
        columnWidths: { title: 320 },
        sortBy: 'artist',
        sortDir: 'desc',
        mode: 'dark',
        density: 'compact',
      },
      storage,
    );

    const loaded = loadDeviceState(storage);
    expect(loaded).toMatchObject({
      deviceName: 'Kitchen phone',
      currentItem: { kind: 'track', trackId: 42 },
      positionMs: 151_000,
      queue: { trackIds: [42, 43, 44], shuffledTrackIds: [43, 42, 44], currentTrackId: 42 },
      shuffle: true,
      repeat: 'all',
      volume: 0.35,
      muted: true,
      lastView: '/files/Jazz',
      sortBy: 'artist',
      sortDir: 'desc',
      mode: 'dark',
      density: 'compact',
    });
    expect(loaded.columns).toEqual(['title', 'duration']);
    expect(loaded.columnWidths).toEqual({ title: 320 });
  });

  it('merges a patch instead of replacing the whole state', () => {
    const storage = new MemoryStorage();
    saveDeviceState({ deviceName: 'Laptop', volume: 0.2 }, storage);
    saveDeviceState({ muted: true }, storage);
    const loaded = loadDeviceState(storage);
    expect(loaded.deviceName).toBe('Laptop');
    expect(loaded.volume).toBe(0.2);
    expect(loaded.muted).toBe(true);
  });

  it('ignores corrupt JSON and keeps the app usable', () => {
    const storage = new MemoryStorage();
    storage.setItem(DEVICE_STATE_KEY, '{not json');
    expect(loadDeviceState(storage).currentItem).toBeNull();
  });

  it('drops values of the wrong type but keeps valid siblings', () => {
    const merged = mergeDeviceState({
      deviceName: '  ',
      positionMs: -5,
      volume: 12,
      repeat: 'sometimes',
      queue: { trackIds: [1, 'two', 3], shuffledTrackIds: null, currentTrackId: 1 },
      mode: 'sepia',
    });
    expect(merged.deviceName).not.toBe('  ');
    expect(merged.positionMs).toBe(0);
    expect(merged.volume).toBe(1);
    expect(merged.repeat).toBe('off');
    expect(merged.queue.trackIds).toEqual([1, 3]);
    expect(merged.mode).toBe('system');
  });

  it('is per device: two storages never share state', () => {
    const one = new MemoryStorage();
    const two = new MemoryStorage();
    saveDeviceState({ deviceName: 'Phone', lastView: '/radio' }, one);

    expect(loadDeviceState(one).deviceName).toBe('Phone');
    expect(loadDeviceState(two).deviceName).not.toBe('Phone');
    expect(loadDeviceState(two).lastView).toBe('files');
  });

  it('clears stored state on request', () => {
    const storage = new MemoryStorage();
    saveDeviceState({ deviceName: 'Phone' }, storage);
    clearDeviceState(storage);
    expect(storage.getItem(DEVICE_STATE_KEY)).toBeNull();
  });

  it('works without storage at all (private mode)', () => {
    const state = saveDeviceState({ deviceName: 'Private' }, null);
    expect(state.deviceName).toBe('Private');
    expect(loadDeviceState(null).deviceName).not.toBe('Private');
  });
});
