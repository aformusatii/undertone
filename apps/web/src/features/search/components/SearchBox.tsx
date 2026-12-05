import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { searchQueryOptions } from '@/features/library/api/tracks.queries.ts';
import { requestAddToPlaylist } from '@/features/playlists/add-to-playlist.ts';
import { addTracksToQueue, usePlayTrack } from '@/player/use-play-track.ts';

/**
 * Global search (FR-052, US5 acceptance 4). It lives in the app shell's top
 * bar, so it is available from every screen; results update as the owner types
 * and can be played, queued, or added to a playlist. The panel
 * is capped in height so it stops above the player bar (constitution VIII).
 */
export function SearchBox({ autoFocus = false, onClose }: { autoFocus?: boolean; onClose?: () => void }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const playTrack = usePlayTrack();

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setOpen(debounced.length > 0);
  }, [debounced]);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const results = useQuery(searchQueryOptions(debounced));
  const tracks = results.data?.data ?? [];

  function close() {
    setOpen(false);
  }

  return (
    <div ref={container} className="relative min-w-0 flex-1 md:max-w-md">
      <div className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5">
        <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
        <input
          ref={input}
          data-testid="search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => {
            if (debounced.length > 0) setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
              setQuery('');
              setDebounced('');
            }
          }}
          placeholder="Search everything…"
          aria-label="Search everything"
          className="h-9 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-muted"
        />
        {query !== '' ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              setDebounced('');
              close();
              input.current?.focus();
            }}
            className="rounded p-1 text-text-muted hover:bg-selection hover:text-text"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
        {onClose ? (
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="rounded p-1 text-text-muted hover:bg-selection hover:text-text"
          >
            Close
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          data-testid="search-results"
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-[60dvh] overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-lg"
        >
          {results.isPending ? (
            <p className="px-3 py-2 text-[13px] text-text-muted">Searching…</p>
          ) : tracks.length === 0 ? (
            <p data-testid="search-empty" className="px-3 py-2 text-[13px] text-text-muted">
              No tracks match “{debounced}”.
            </p>
          ) : (
            <>
              {tracks.map((track, index) => (
                <div
                  key={track.id}
                  data-testid="search-result"
                  className="flex min-h-11 items-center gap-1 px-1"
                >
                  <button
                    type="button"
                    aria-label={`Play ${track.title}`}
                    onClick={() => {
                      playTrack(tracks, index);
                      close();
                    }}
                    className="min-w-0 flex-1 rounded px-2 py-1 text-left hover:bg-selection"
                  >
                    <span className="block truncate text-[13px] font-medium">{track.title}</span>
                    <span className="block truncate text-xs text-text-muted">
                      {[track.artist, track.album].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Queue ${track.title}`}
                    onClick={() => addTracksToQueue([track])}
                    className="h-8 shrink-0 rounded border border-border px-2 text-xs hover:bg-selection"
                  >
                    Queue
                  </button>
                  <button
                    type="button"
                    aria-label="Add to playlist"
                    onClick={() =>
                      requestAddToPlaylist({ trackIds: [track.id], label: 'the search results' })
                    }
                    className="h-8 shrink-0 rounded border border-border px-2 text-xs hover:bg-selection"
                  >
                    Add to playlist
                  </button>
                </div>
              ))}
              <p className="px-3 py-1 text-xs text-text-muted">
                {results.data?.total ?? tracks.length} matching track
                {(results.data?.total ?? tracks.length) === 1 ? '' : 's'}
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Opens the search field on phones, where the top bar starts collapsed. */
export function SearchToggle({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label="Search"
      onClick={onOpen}
      className="inline-flex size-9 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
    >
      <Search className="size-4" aria-hidden="true" />
    </button>
  );
}
