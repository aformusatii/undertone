import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  getEngineSnapshot,
  loadTrack,
  mountAudioEngine,
  play,
  seek,
  setEndedHandler,
  setMuted,
  setVolume,
  subscribeEngine,
  unloadAudio,
} from './audio-engine.ts';
import { loadDeviceState, saveDeviceState } from './device-state.ts';
import { persistedQueueOf, restoreQueue } from './hydrate.ts';
import { queueStore } from './queue.ts';

/**
 * Connects the pure queue to the one audio element and to localStorage
 * (FR-042/046). Mounted once by the app shell:
 *
 * - restore the device's queue, position, shuffle/repeat and volume, paused;
 * - load whatever entry the queue makes current (play-from-list, next, queue
 *   panel) exactly once per entry, so navigation never reloads audio;
 * - advance on "ended", honouring repeat off/all/one;
 * - skip an unplayable file instead of stopping the queue;
 * - write the state back, throttled, plus on pagehide/visibility hidden so the
 *   restored position stays within the ±2 s of SC-006.
 */
export function usePlayerSync(): void {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const currentUid = queue.current?.uid ?? null;
  const currentTrackId = queue.current?.track.id ?? null;
  const [ready, setReady] = useState(false);
  const initialised = useRef(false);
  const restoredPosition = useRef(0);
  const restoredUid = useRef<string | null>(null);
  const loadedUid = useRef<string | null>(null);

  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;

    mountAudioEngine();
    const state = loadDeviceState();
    setVolume(state.volume);
    setMuted(state.muted);

    const restored = restoreQueue(state.queue);
    if (restored) {
      restoredPosition.current = state.positionMs;
      queueStore.restore({
        tracks: restored.tracks,
        currentIndex: restored.currentIndex,
        shuffledTrackIds: state.queue.shuffledTrackIds,
        shuffle: state.shuffle,
        repeat: state.repeat,
      });
      restoredUid.current = queueStore.getSnapshot().current?.uid ?? null;
    } else {
      queueStore.setRepeat(state.repeat);
      if (state.shuffle) queueStore.setShuffle(true);
    }

    setReady(true);
  }, []);

  // Load the entry that the queue made current. A restore loads paused at the
  // saved position; every other change starts playback.
  useEffect(() => {
    if (!ready) return;

    if (currentUid === null) {
      if (loadedUid.current !== null) {
        loadedUid.current = null;
        unloadAudio();
      }
      return;
    }
    if (loadedUid.current === currentUid) return;
    if (currentTrackId === null) return;

    const isRestore = restoredUid.current === currentUid;
    if (isRestore) restoredUid.current = null;
    loadedUid.current = currentUid;

    loadTrack(currentTrackId, {
      autoplay: !isRestore,
      startAtMs: isRestore ? restoredPosition.current : 0,
    });
  }, [ready, currentUid, currentTrackId]);

  // End of a track: advance through the queue, repeating one track if asked.
  useEffect(() => {
    if (!ready) return;
    setEndedHandler(() => {
      const before = queueStore.getSnapshot().current?.uid ?? null;
      const next = queueStore.advanceOnEnded();
      if (next && next.uid === before) {
        seek(0);
        void play();
      }
      // Any other change is loaded by the effect above.
    });
    return () => setEndedHandler(null);
  }, [ready]);

  // An unplayable file reports an error; move on instead of stopping (edge case).
  useEffect(() => {
    if (!ready) return;
    let skippedFor: string | null = null;
    return subscribeEngine(() => {
      const snapshot = getEngineSnapshot();
      if (snapshot.status !== 'error') {
        skippedFor = null;
        return;
      }
      const uid = queueStore.getSnapshot().current?.uid ?? null;
      if (uid === null || skippedFor === uid) return;
      skippedFor = uid;
      queueStore.next();
    });
  }, [ready]);

  // Persist this device's state (never the server's, FR-046).
  useEffect(() => {
    if (!ready) return;

    let lastPositionWrite = 0;
    let lastVolume = getEngineSnapshot().volume;
    let lastMuted = getEngineSnapshot().muted;

    const save = () => {
      const snapshot = queueStore.getSnapshot();
      const engine = getEngineSnapshot();
      saveDeviceState({
        currentItem: snapshot.current ? { kind: 'track', trackId: snapshot.current.track.id } : null,
        positionMs: Math.round(engine.positionMs),
        queue: persistedQueueOf(snapshot),
        shuffle: snapshot.shuffle,
        repeat: snapshot.repeat,
        volume: engine.volume,
        muted: engine.muted,
      });
    };

    const unsubscribeQueue = queueStore.subscribe(save);
    const unsubscribeEngine = subscribeEngine(() => {
      const snapshot = getEngineSnapshot();
      if (snapshot.volume !== lastVolume || snapshot.muted !== lastMuted) {
        lastVolume = snapshot.volume;
        lastMuted = snapshot.muted;
        save();
        return;
      }
      const now = Date.now();
      if (snapshot.status === 'playing' && now - lastPositionWrite >= 1_000) {
        lastPositionWrite = now;
        save();
      }
    });

    const onHide = () => save();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') save();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      unsubscribeQueue();
      unsubscribeEngine();
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [ready]);
}
