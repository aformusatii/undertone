import { describe, expect, it } from 'vitest';
import { type DeviceState, loadDeviceState, type StorageLike, saveDeviceState } from './device-state.ts';
import { persistedQueueOf, restoreQueue } from './hydrate.ts';
import { createQueueStore, type QueueTrack } from './queue-store.ts';

const track = (id: number): QueueTrack => ({
  id,
  path: `Folder/Song ${id}.mp3`,
  title: `Song ${id}`,
  artist: 'Artist',
  album: 'Album',
  durationMs: 200_000,
});

const tracks = (count: number) => Array.from({ length: count }, (_, index) => track(index + 1));

/** A localStorage stand-in: each call is one independent device. */
function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('persisted queue round trip', () => {
  it('keeps the original order, the shuffled order and the current entry', () => {
    const queue = createQueueStore({ random: () => 0 });
    queue.setQueue(tracks(12), 4);
    queue.setShuffle(true);
    queue.setRepeat('all');

    const snapshot = queue.getSnapshot();
    const persisted = persistedQueueOf(snapshot);

    expect(persisted.trackIds).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(persisted.currentTrackId).toBe(5);
    expect(persisted.currentIndex).toBe(4);
    expect(persisted.tracks?.map((entry) => entry.title)).toHaveLength(12);
    expect(persisted.shuffledTrackIds).toEqual(snapshot.order.map((entry) => entry.track.id));

    const restored = restoreQueue(persisted);
    expect(restored).not.toBeNull();
    if (!restored) return;

    const reopened = createQueueStore();
    reopened.restore({
      tracks: restored.tracks,
      currentIndex: restored.currentIndex,
      shuffledTrackIds: persisted.shuffledTrackIds,
      shuffle: true,
      repeat: 'all',
    });

    const after = reopened.getSnapshot();
    expect(after.current?.track.id).toBe(5);
    expect(after.order.map((entry) => entry.track.id)).toEqual(persisted.shuffledTrackIds);
    expect(after.entries.map((entry) => entry.track.id)).toEqual(persisted.trackIds);
    expect(after.repeat).toBe('all');
    expect(after.shuffle).toBe(true);
  });

  it('returns null for an older blob that stored ids but no track details', () => {
    expect(restoreQueue({ trackIds: [1, 2], shuffledTrackIds: null, currentTrackId: 1 })).toBeNull();
  });

  it('clamps a corrupt current index into the queue', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 0);
    const persisted = { ...persistedQueueOf(queue.getSnapshot()), currentIndex: 99 };

    expect(restoreQueue(persisted)?.currentIndex).toBe(2);
  });
});

describe('device state persistence', () => {
  it('restores the saved position exactly on the same device', () => {
    const device = memoryStorage();
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 1);

    saveDeviceState(
      {
        positionMs: 151_000,
        queue: persistedQueueOf(queue.getSnapshot()),
        shuffle: false,
        repeat: 'one',
        volume: 0.42,
      },
      device,
    );

    const restored = loadDeviceState(device);
    expect(restored.positionMs).toBe(151_000);
    expect(restored.repeat).toBe('one');
    expect(restored.volume).toBe(0.42);
    expect(restored.queue.tracks?.map((entry) => entry.id)).toEqual([1, 2, 3]);
  });

  it('never shares state between two devices', () => {
    const desktop = memoryStorage();
    const phone = memoryStorage();
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 2);

    saveDeviceState({ positionMs: 60_000, queue: persistedQueueOf(queue.getSnapshot()) }, desktop);

    const phoneState = loadDeviceState(phone) as DeviceState;
    expect(phoneState.currentItem).toBeNull();
    expect(phoneState.positionMs).toBe(0);
    expect(phoneState.queue.tracks ?? []).toHaveLength(0);
  });
});
