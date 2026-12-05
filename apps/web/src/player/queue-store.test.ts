import { describe, expect, it } from 'vitest';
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

describe('queue basics', () => {
  it('starts empty', () => {
    const queue = createQueueStore();
    expect(queue.getSnapshot()).toMatchObject({ length: 0, current: null, currentIndex: -1 });
  });

  it('plays from a list and queues the rest in displayed order', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(12), 4);
    const snapshot = queue.getSnapshot();
    expect(snapshot.current?.track.id).toBe(5);
    expect(snapshot.currentIndex).toBe(4);
    expect(snapshot.order.map((entry) => entry.track.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('advances to the next track and stops at the end when repeat is off', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 1);
    expect(queue.next()?.track.id).toBe(3);
    expect(queue.next()).toBeNull();
    expect(queue.getSnapshot().current?.track.id).toBe(3);
  });

  it('returns null at the start when repeat is off', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 0);
    expect(queue.previous()).toBeNull();
  });
});

describe('repeat', () => {
  it('cycles off -> all -> one -> off', () => {
    const queue = createQueueStore();
    expect(queue.cycleRepeat()).toBe('all');
    expect(queue.cycleRepeat()).toBe('one');
    expect(queue.cycleRepeat()).toBe('off');
  });

  it('repeat all wraps next/previous and end-of-track', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(2), 1);
    queue.setRepeat('all');
    expect(queue.next()?.track.id).toBe(1);
    expect(queue.previous()?.track.id).toBe(2);
    expect(queue.advanceOnEnded()?.track.id).toBe(1);
  });

  it('repeat one keeps the same track on end-of-track but manual next advances', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(2), 0);
    queue.setRepeat('one');
    expect(queue.advanceOnEnded()?.track.id).toBe(1);
    expect(queue.getSnapshot().current?.track.id).toBe(1);
    expect(queue.next()?.track.id).toBe(2);
  });

  it('stops at the end with repeat off, keeping the last track as current', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(2), 1);
    expect(queue.advanceOnEnded()).toBeNull();
    expect(queue.getSnapshot().current?.track.id).toBe(2);
  });
});

describe('shuffle', () => {
  it('keeps the current track first and contains every track once', () => {
    const queue = createQueueStore({ random: () => 0 });
    queue.setQueue(tracks(5), 2);
    queue.setShuffle(true);
    const snapshot = queue.getSnapshot();

    expect(snapshot.shuffle).toBe(true);
    expect(snapshot.current?.track.id).toBe(3);
    expect(snapshot.order).toHaveLength(5);
    expect(new Set(snapshot.order.map((entry) => entry.track.id)).size).toBe(5);
    expect(snapshot.order[0]?.track.id).toBe(3);
  });

  it('restores the original order when turned off, keeping the same track', () => {
    const queue = createQueueStore({ random: () => 0 });
    queue.setQueue(tracks(5), 2);
    queue.setShuffle(true);
    const currentId = queue.getSnapshot().current?.track.id;
    queue.setShuffle(false);

    const snapshot = queue.getSnapshot();
    expect(snapshot.shuffle).toBe(false);
    expect(snapshot.current?.track.id).toBe(currentId);
    expect(snapshot.order.map((entry) => entry.track.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('advances through the shuffled order, not the original one', () => {
    const queue = createQueueStore({ random: () => 0 });
    queue.setQueue(tracks(4), 0);
    queue.setShuffle(true);
    const order = queue.getSnapshot().order.map((entry) => entry.track.id);
    expect(queue.next()?.track.id).toBe(order[1]);
  });
});

describe('queue edits', () => {
  it('inserts "play next" directly after the current track', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 0);
    queue.addNext([track(99)]);
    expect(queue.getSnapshot().order.map((entry) => entry.track.id)).toEqual([1, 99, 2, 3]);
    expect(queue.next()?.track.id).toBe(99);
  });

  it('appends "add to queue" at the end', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(2), 0);
    queue.addToQueue([track(99)]);
    expect(queue.getSnapshot().order.map((entry) => entry.track.id)).toEqual([1, 2, 99]);
  });

  it('removes an entry and moves on when the current one is removed', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 1);
    const middle = queue.getSnapshot().current;
    queue.remove(middle?.uid as string);

    expect(queue.getSnapshot().current?.track.id).toBe(3);
    expect(queue.getSnapshot().length).toBe(2);
  });

  it('clears the queue but keeps shuffle/repeat preferences', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(3), 0);
    queue.setRepeat('all');
    queue.clear();
    expect(queue.getSnapshot()).toMatchObject({ length: 0, current: null, repeat: 'all' });
  });

  it('reorders the visible order', () => {
    const queue = createQueueStore();
    queue.setQueue(tracks(4), 0);
    const last = queue.getSnapshot().order[3];
    queue.move(last?.uid as string, 0);
    expect(queue.getSnapshot().order.map((entry) => entry.track.id)).toEqual([4, 1, 2, 3]);
    // Original order is the new order while shuffle is off.
    expect(queue.getSnapshot().entries.map((entry) => entry.track.id)).toEqual([4, 1, 2, 3]);
  });

  it('allows duplicate tracks with distinct queue entries', () => {
    const queue = createQueueStore();
    queue.setQueue([track(1), track(1)], 0);
    const snapshot = queue.getSnapshot();
    expect(snapshot.length).toBe(2);
    expect(snapshot.order[0]?.uid).not.toBe(snapshot.order[1]?.uid);
    expect(snapshot.order[0]?.track.id).toBe(snapshot.order[1]?.track.id);
  });

  it('notifies subscribers on change', () => {
    const queue = createQueueStore();
    let calls = 0;
    const unsubscribe = queue.subscribe(() => {
      calls++;
    });
    queue.setQueue(tracks(2), 0);
    expect(calls).toBe(1);
    unsubscribe();
    queue.next();
    expect(calls).toBe(1);
  });
});
