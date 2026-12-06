/**
 * The playback queue (FR-041/042). Pure state + actions, no React and no
 * audio: the engine and the UI subscribe to it. Keeping it pure means the
 * shuffle/repeat/next semantics are unit-tested without a browser.
 */

export type QueueTrack = {
  id: number;
  path: string;
  title: string;
  artist?: string | null;
  album?: string | null;
  durationMs: number;
};

export type QueueEntry = { uid: string; track: QueueTrack };

export type RepeatMode = 'off' | 'all' | 'one';

export type QueueState = {
  /** Insertion order; this is the order restored when shuffle is turned off. */
  entries: QueueEntry[];
  /** Uids in shuffled order while shuffle is on, null otherwise. */
  shuffleOrder: string[] | null;
  currentUid: string | null;
  shuffle: boolean;
  repeat: RepeatMode;
};

export type QueueSnapshot = {
  entries: QueueEntry[];
  /** The order playback actually follows (shuffled or original). */
  order: QueueEntry[];
  current: QueueEntry | null;
  currentIndex: number;
  length: number;
  shuffle: boolean;
  repeat: RepeatMode;
};

export type QueueStore = {
  getSnapshot(): QueueSnapshot;
  subscribe(listener: () => void): () => void;
  /** Starts a new queue; the entry at `startIndex` becomes current. */
  setQueue(tracks: QueueTrack[], startIndex?: number): void;
  /** Rebuilds a queue saved on this device (FR-046). */
  restore(input: {
    tracks: QueueTrack[];
    currentIndex: number;
    shuffledTrackIds: number[] | null;
    shuffle: boolean;
    repeat: RepeatMode;
  }): void;
  /** Makes an existing entry current (queue panel). */
  play(uid: string): QueueEntry | null;
  /** "Play next": inserted directly after the current entry. */
  addNext(tracks: QueueTrack[]): void;
  /** "Add to queue": appended to the end. */
  addToQueue(tracks: QueueTrack[]): void;
  remove(uid: string): void;
  clear(): void;
  /** Reorders the currently visible (shuffled or original) order. */
  move(uid: string, toIndex: number): void;
  setShuffle(on: boolean): void;
  toggleShuffle(): void;
  cycleRepeat(): RepeatMode;
  setRepeat(mode: RepeatMode): void;
  /** Manual next/previous; null when the queue boundary is reached. */
  next(): QueueEntry | null;
  previous(): QueueEntry | null;
  /** End-of-track advance, applying repeat one/all/off. */
  advanceOnEnded(): QueueEntry | null;
};

const REPEAT_CYCLE: RepeatMode[] = ['off', 'all', 'one'];

function shuffledCopy<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = copy[i] as T;
    const b = copy[j] as T;
    copy[i] = b;
    copy[j] = a;
  }
  return copy;
}

export function createQueueStore(options: { random?: () => number } = {}): QueueStore {
  const random = options.random ?? Math.random;
  let counter = 0;
  const listeners = new Set<() => void>();

  let state: QueueState = {
    entries: [],
    shuffleOrder: null,
    currentUid: null,
    shuffle: false,
    repeat: 'off',
  };
  let cached: QueueSnapshot | null = null;

  const notify = () => {
    cached = null;
    for (const listener of listeners) listener();
  };

  const toEntry = (track: QueueTrack): QueueEntry => {
    counter++;
    return { uid: `q${counter}`, track };
  };

  function activeOrder(): QueueEntry[] {
    if (!state.shuffle || state.shuffleOrder === null) return state.entries;
    const byUid = new Map(state.entries.map((entry) => [entry.uid, entry]));
    return state.shuffleOrder
      .map((uid) => byUid.get(uid))
      .filter((entry): entry is QueueEntry => entry !== undefined);
  }

  function currentIndexOf(order: QueueEntry[]): number {
    if (state.currentUid === null) return -1;
    return order.findIndex((entry) => entry.uid === state.currentUid);
  }

  function snapshot(): QueueSnapshot {
    if (cached) return cached;
    const order = activeOrder();
    const currentIndex = currentIndexOf(order);
    cached = {
      entries: state.entries,
      order,
      current: currentIndex === -1 ? null : (order[currentIndex] as QueueEntry),
      currentIndex,
      length: order.length,
      shuffle: state.shuffle,
      repeat: state.repeat,
    };
    return cached;
  }

  function setCurrent(uid: string | null) {
    state = { ...state, currentUid: uid };
  }

  function setQueue(tracks: QueueTrack[], startIndex = 0) {
    const entries = tracks.map(toEntry);
    const index = Math.min(Math.max(startIndex, 0), Math.max(entries.length - 1, 0));
    const currentUid = entries.length > 0 ? (entries[index] as QueueEntry).uid : null;

    let shuffleOrder: string[] | null = null;
    if (state.shuffle && entries.length > 0 && currentUid !== null) {
      const others = entries.filter((entry) => entry.uid !== currentUid).map((entry) => entry.uid);
      shuffleOrder = [currentUid, ...shuffledCopy(others, random)];
    }

    state = { ...state, entries, shuffleOrder, currentUid };
    notify();
  }

  function setShuffle(on: boolean) {
    if (on === state.shuffle) return;
    if (on) {
      const current = state.entries.find((entry) => entry.uid === state.currentUid);
      const others = state.entries
        .filter((entry) => entry.uid !== state.currentUid)
        .map((entry) => entry.uid);
      state = {
        ...state,
        shuffle: true,
        shuffleOrder: current ? [current.uid, ...shuffledCopy(others, random)] : shuffledCopy(others, random),
      };
    } else {
      // Shuffle off restores the original order, keeping the same track.
      state = { ...state, shuffle: false, shuffleOrder: null };
    }
    notify();
  }

  function insertAfterCurrent(newEntries: QueueEntry[]) {
    const currentPosition =
      state.currentUid === null ? -1 : state.entries.findIndex((entry) => entry.uid === state.currentUid);
    const insertAt = currentPosition + 1;
    const entries = [...state.entries.slice(0, insertAt), ...newEntries, ...state.entries.slice(insertAt)];

    let shuffleOrder = state.shuffleOrder;
    if (shuffleOrder !== null) {
      const shuffledPosition = state.currentUid === null ? -1 : shuffleOrder.indexOf(state.currentUid);
      const at = shuffledPosition + 1;
      shuffleOrder = [
        ...shuffleOrder.slice(0, at),
        ...newEntries.map((entry) => entry.uid),
        ...shuffleOrder.slice(at),
      ];
    }

    state = { ...state, entries, shuffleOrder };
    notify();
  }

  return {
    getSnapshot: snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    setQueue(tracks, startIndex = 0) {
      setQueue(tracks, startIndex);
    },

    restore({ tracks, currentIndex, shuffledTrackIds, shuffle, repeat }) {
      const entries = tracks.map(toEntry);
      const index = entries.length === 0 ? -1 : Math.min(Math.max(currentIndex, 0), entries.length - 1);
      const currentUid = index === -1 ? null : (entries[index] as QueueEntry).uid;

      let shuffleOrder: string[] | null = null;
      if (shuffle && entries.length > 0) {
        // Rebuild the exact order that was saved, tolerating a queue whose
        // tracks changed while the device was closed.
        const byTrackId = new Map<number, QueueEntry[]>();
        for (const entry of entries) {
          const bucket = byTrackId.get(entry.track.id) ?? [];
          bucket.push(entry);
          byTrackId.set(entry.track.id, bucket);
        }
        const used = new Set<string>();
        const order: string[] = [];
        for (const trackId of shuffledTrackIds ?? []) {
          const next = byTrackId.get(trackId)?.find((entry) => !used.has(entry.uid));
          if (!next) continue;
          used.add(next.uid);
          order.push(next.uid);
        }
        for (const entry of entries) {
          if (!used.has(entry.uid)) order.push(entry.uid);
        }
        shuffleOrder = order;
      }

      state = { entries, shuffleOrder, currentUid, shuffle, repeat };
      notify();
    },

    play(uid) {
      if (!state.entries.some((entry) => entry.uid === uid)) return null;
      setCurrent(uid);
      notify();
      return snapshot().current;
    },

    addNext(tracks) {
      if (tracks.length === 0) return;
      insertAfterCurrent(tracks.map(toEntry));
    },

    addToQueue(tracks) {
      if (tracks.length === 0) return;
      const newEntries = tracks.map(toEntry);
      const shuffleOrder =
        state.shuffleOrder === null ? null : [...state.shuffleOrder, ...newEntries.map((entry) => entry.uid)];
      state = { ...state, entries: [...state.entries, ...newEntries], shuffleOrder };
      notify();
    },

    remove(uid) {
      const before = activeOrder();
      const index = before.findIndex((entry) => entry.uid === uid);
      if (index === -1) return;

      const entries = state.entries.filter((entry) => entry.uid !== uid);
      const shuffleOrder =
        state.shuffleOrder === null ? null : state.shuffleOrder.filter((candidate) => candidate !== uid);

      let currentUid = state.currentUid;
      if (currentUid === uid) {
        const remaining = before.filter((entry) => entry.uid !== uid).map((entry) => entry.uid);
        currentUid =
          remaining.length === 0 ? null : (remaining[Math.min(index, remaining.length - 1)] ?? null);
      }

      state = { ...state, entries, shuffleOrder, currentUid };
      notify();
    },

    clear() {
      state = { ...state, entries: [], shuffleOrder: state.shuffle ? [] : null, currentUid: null };
      notify();
    },

    move(uid, toIndex) {
      const order = activeOrder();
      const from = order.findIndex((entry) => entry.uid === uid);
      if (from === -1) return;
      const to = Math.min(Math.max(toIndex, 0), order.length - 1);
      if (from === to) return;

      const reordered = [...order];
      const [moved] = reordered.splice(from, 1);
      if (moved === undefined) return;
      reordered.splice(to, 0, moved);

      if (state.shuffle && state.shuffleOrder !== null) {
        state = { ...state, shuffleOrder: reordered.map((entry) => entry.uid) };
      } else {
        state = { ...state, entries: reordered };
      }
      notify();
    },

    setShuffle(on) {
      setShuffle(on);
    },

    toggleShuffle() {
      setShuffle(!state.shuffle);
    },

    cycleRepeat() {
      const index = REPEAT_CYCLE.indexOf(state.repeat);
      const repeat = REPEAT_CYCLE[(index + 1) % REPEAT_CYCLE.length] as RepeatMode;
      state = { ...state, repeat };
      notify();
      return repeat;
    },

    setRepeat(mode) {
      state = { ...state, repeat: mode };
      notify();
    },

    next() {
      const order = activeOrder();
      const index = currentIndexOf(order);
      if (index === -1) return null;

      if (index < order.length - 1) {
        setCurrent((order[index + 1] as QueueEntry).uid);
        notify();
        return snapshot().current;
      }
      if (state.repeat === 'all' && order.length > 0) {
        setCurrent((order[0] as QueueEntry).uid);
        notify();
        return snapshot().current;
      }
      return null;
    },

    previous() {
      const order = activeOrder();
      const index = currentIndexOf(order);
      if (index === -1) return null;

      if (index > 0) {
        setCurrent((order[index - 1] as QueueEntry).uid);
        notify();
        return snapshot().current;
      }
      if (state.repeat === 'all' && order.length > 0) {
        setCurrent((order[order.length - 1] as QueueEntry).uid);
        notify();
        return snapshot().current;
      }
      return null;
    },

    advanceOnEnded() {
      const order = activeOrder();
      const index = currentIndexOf(order);
      if (index === -1) return null;

      if (state.repeat === 'one') {
        return snapshot().current;
      }
      if (index < order.length - 1) {
        setCurrent((order[index + 1] as QueueEntry).uid);
        notify();
        return snapshot().current;
      }
      if (state.repeat === 'all' && order.length > 0) {
        setCurrent((order[0] as QueueEntry).uid);
        notify();
        return snapshot().current;
      }
      // End of the queue with repeat off: keep the last track shown, paused.
      return null;
    },
  };
}
