import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { getEngineSnapshot, seekBy, setVolume, toggleMute, togglePlayback } from './audio-engine.ts';
import { queueStore } from './queue.ts';
import { isNativeActivationTarget, isTextEntryTarget, shortcutAction } from './shortcuts.ts';
import { nextTrack, previousTrack, stopPlayback } from './transport.ts';

const SEEK_STEP_MS = 10_000;
const VOLUME_STEP = 0.05;

/** The top-bar search input (US5) — absent until then, so this is a no-op. */
const SEARCH_SELECTOR = '[data-testid="search-input"]';

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Desktop keyboard shortcuts from ux.md §4 (T053). Mounted once in the app
 * shell, so it works on every screen and never depends on a routed page.
 * Keys whose action needs a file selection (F2, Delete, Alt+Enter, Ctrl+X/V)
 * are added with the selection model in US3.
 */
export function useKeyboardShortcuts(handlers: { onOpenQueue: () => void; onOpenHelp: () => void }): void {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { onOpenQueue, onOpenHelp } = handlers;

  useEffect(() => {
    // Strip Vite's base path so '/absproxy/5173/files/Rock' still reads as
    // '/files/Rock' in development behind code-server.
    const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
    const routePath =
      basePath !== '' && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || '/' : pathname;

    const goToParent = (): void => {
      const match = /^\/files\/(.+)$/.exec(routePath);
      if (match === null || match[1] === undefined) return;
      const parent = match[1]
        .split('/')
        .filter((segment) => segment !== '')
        .slice(0, -1)
        .join('/');
      if (parent === '') void navigate({ to: '/files' });
      else void navigate({ to: '/files/$', params: { _splat: safeDecode(parent) } });
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      const action = shortcutAction(event);
      if (action === null) return;

      const mediaKey = event.key.startsWith('Media');
      if (!mediaKey) {
        const target = event.target instanceof Element ? event.target : null;
        // Typing wins: a focused field or slider consumes its own keys.
        if (isTextEntryTarget(target)) return;
        // Space/Enter on a focused button/link already acts natively.
        if (isNativeActivationTarget(target) && (event.key === ' ' || event.key === 'Enter')) return;
      }

      switch (action) {
        case 'toggle-playback':
          event.preventDefault();
          togglePlayback();
          return;
        case 'seek-backward':
          event.preventDefault();
          seekBy(-SEEK_STEP_MS);
          return;
        case 'seek-forward':
          event.preventDefault();
          seekBy(SEEK_STEP_MS);
          return;
        case 'previous':
          event.preventDefault();
          previousTrack();
          return;
        case 'next':
          event.preventDefault();
          nextTrack();
          return;
        case 'stop':
          event.preventDefault();
          stopPlayback();
          return;
        case 'volume-up':
          event.preventDefault();
          setVolume(getEngineSnapshot().volume + VOLUME_STEP);
          return;
        case 'volume-down':
          event.preventDefault();
          setVolume(getEngineSnapshot().volume - VOLUME_STEP);
          return;
        case 'mute':
          event.preventDefault();
          toggleMute();
          return;
        case 'shuffle':
          event.preventDefault();
          queueStore.toggleShuffle();
          return;
        case 'repeat':
          event.preventDefault();
          queueStore.cycleRepeat();
          return;
        case 'focus-search':
          event.preventDefault();
          document.querySelector<HTMLInputElement>(SEARCH_SELECTOR)?.focus();
          return;
        case 'go-parent':
          event.preventDefault();
          goToParent();
          return;
        case 'queue':
          event.preventDefault();
          onOpenQueue();
          return;
        case 'help':
          event.preventDefault();
          onOpenHelp();
          return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, pathname, onOpenQueue, onOpenHelp]);
}
