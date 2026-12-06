import { describe, expect, it, vi } from 'vitest';
import {
  MEDIA_ACTION_HANDLERS,
  metadataFields,
  playbackState,
  registerMediaSessionHandlers,
  syncMediaSession,
  tabTitle,
} from './media-session.ts';

type ActionDetails = { seekTime?: number };
type ActionHandler = (details?: ActionDetails) => void;

function fakeSession() {
  const handlers = new Map<string, ActionHandler | null>();
  const session = {
    metadata: null as unknown,
    playbackState: 'none',
    setActionHandler(action: string, handler: ActionHandler | null) {
      handlers.set(action, handler);
    },
  };
  return { session, handlers };
}

describe('media session metadata', () => {
  it('maps a track to title, artist and album', () => {
    const fields = metadataFields({
      kind: 'track',
      title: 'Song A',
      artist: 'Artist X',
      album: 'Album 1',
    });
    expect(fields).toEqual({ title: 'Song A', artist: 'Artist X', album: 'Album 1' });
  });

  it('fills unknown and missing values without inventing artwork', () => {
    const fields = metadataFields({ kind: 'track', title: 'Loose Song', artist: null, album: null });
    expect(fields).toEqual({ title: 'Loose Song', artist: 'Unknown artist', album: '' });
    // Acceptance 4 (US2): no artwork is ever supplied to the OS.
    expect(Object.keys(fields ?? {})).toEqual(['title', 'artist', 'album']);
    expect(fields).not.toHaveProperty('artwork');
  });

  it('returns null when nothing is current', () => {
    expect(metadataFields(null)).toBeNull();
  });

  it('updates the live radio title as the stream changes song', () => {
    expect(metadataFields({ kind: 'radio', stationName: 'NTS Radio', nowPlaying: 'Song One' })).toEqual({
      title: 'NTS Radio',
      artist: 'Song One',
      album: '',
    });

    expect(metadataFields({ kind: 'radio', stationName: 'NTS Radio', nowPlaying: 'Song Two' })).toEqual({
      title: 'NTS Radio',
      artist: 'Song Two',
      album: '',
    });

    // A station without ICY metadata is simply LIVE.
    expect(metadataFields({ kind: 'radio', stationName: 'NTS Radio', nowPlaying: null })).toEqual({
      title: 'NTS Radio',
      artist: 'LIVE',
      album: '',
    });
  });
});

describe('tab title', () => {
  it('shows the playing track and falls back to the app name while paused', () => {
    const item = { kind: 'track' as const, title: 'Song A', artist: 'Artist X' };
    expect(tabTitle(item, true)).toBe('▶ Song A — Artist X');
    expect(tabTitle(item, false)).toBe('Undertone');
    expect(tabTitle(null, true)).toBe('Undertone');
    expect(tabTitle({ kind: 'radio', stationName: 'NTS Radio' }, true)).toBe('▶ NTS Radio — LIVE');
  });
});

describe('playback state', () => {
  it('maps the engine status to the OS playback state', () => {
    expect(playbackState('idle')).toBe('none');
    expect(playbackState('loading')).toBe('playing');
    expect(playbackState('playing')).toBe('playing');
    expect(playbackState('paused')).toBe('paused');
    expect(playbackState('error')).toBe('paused');
  });
});

describe('syncMediaSession', () => {
  it('publishes metadata without artwork and the playback state', () => {
    const { session } = fakeSession();
    const createMetadata = (fields: unknown) => fields;

    syncMediaSession(session, {
      item: { kind: 'track', title: 'Song A', artist: 'Artist X', album: 'Album 1' },
      status: 'playing',
      createMetadata,
    });
    expect(session.metadata).toEqual({ title: 'Song A', artist: 'Artist X', album: 'Album 1' });
    expect(session.playbackState).toBe('playing');

    syncMediaSession(session, { item: null, status: 'idle', createMetadata });
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
  });
});

describe('media session handlers', () => {
  it('registers play, pause, next, previous, seekto and stop', () => {
    const { session, handlers } = fakeSession();
    const actions = {
      play: vi.fn(),
      pause: vi.fn(),
      stop: vi.fn(),
      next: vi.fn(),
      previous: vi.fn(),
      seekTo: vi.fn(),
    };

    const unregister = registerMediaSessionHandlers(session, actions);

    expect([...handlers.keys()].sort()).toEqual([...MEDIA_ACTION_HANDLERS].sort());
    expect(MEDIA_ACTION_HANDLERS).toEqual(['play', 'pause', 'stop', 'nexttrack', 'previoustrack', 'seekto']);

    handlers.get('play')?.();
    handlers.get('pause')?.();
    handlers.get('nexttrack')?.();
    handlers.get('previoustrack')?.();
    handlers.get('stop')?.();
    handlers.get('seekto')?.({ seekTime: 42 });

    expect(actions.play).toHaveBeenCalledTimes(1);
    expect(actions.pause).toHaveBeenCalledTimes(1);
    expect(actions.next).toHaveBeenCalledTimes(1);
    expect(actions.previous).toHaveBeenCalledTimes(1);
    expect(actions.stop).toHaveBeenCalledTimes(1);
    expect(actions.seekTo).toHaveBeenCalledWith(42);

    unregister();
    for (const action of MEDIA_ACTION_HANDLERS) {
      expect(handlers.get(action)).toBeNull();
    }
  });

  it('ignores a seek without a time', () => {
    const { session, handlers } = fakeSession();
    const seekTo = vi.fn();
    registerMediaSessionHandlers(session, {
      play: vi.fn(),
      pause: vi.fn(),
      stop: vi.fn(),
      next: vi.fn(),
      previous: vi.fn(),
      seekTo,
    });

    handlers.get('seekto')?.({});
    expect(seekTo).not.toHaveBeenCalled();
  });
});
