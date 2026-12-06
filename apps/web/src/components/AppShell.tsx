import { Link } from '@tanstack/react-router';
import { Folder, History, Library, ListMusic, MoreHorizontal, Radio, Settings } from 'lucide-react';
import {
  type ComponentType,
  Fragment,
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { ConflictDialog } from '@/features/files/components/ConflictDialog.tsx';
import { FolderTree } from '@/features/files/components/FolderTree.tsx';
import { AddToPlaylistDialog } from '@/features/playlists/components/AddToPlaylistDialog.tsx';
import { PlaylistsNav } from '@/features/playlists/components/PlaylistsNav.tsx';
import { SearchBox, SearchToggle } from '@/features/search/components/SearchBox.tsx';
import { UploadButtons } from '@/features/upload/components/UploadButtons.tsx';
import { UploadPanel } from '@/features/upload/components/UploadPanel.tsx';
import { getUploadDestination, subscribeUploadDestination } from '@/features/upload/upload-destination.ts';
import { cn } from '@/lib/utils.ts';
import { mountAudioEngine } from '@/player/audio-engine.ts';
import { PlayerBar } from '@/player/PlayerBar.tsx';
import { useKeyboardShortcuts } from '@/player/use-keyboard-shortcuts.ts';
import { usePlayRecorder } from '@/player/use-play-recorder.ts';
import { usePlayerSync } from '@/player/use-player-sync.ts';
import { ThemeProvider } from '@/theme/ThemeProvider.tsx';
import { OfflineBanner } from './OfflineBanner.tsx';
import { ShortcutHelp } from './ShortcutHelp.tsx';

type NavItem = {
  to: '/files' | '/library' | '/radio' | '/history' | '/settings' | '/playlists';
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
};

const SECTIONS: NavItem[] = [
  { to: '/files', label: 'Files', icon: Folder },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/radio', label: 'Radio', icon: Radio },
  { to: '/history', label: 'History', icon: History },
  { to: '/settings', label: 'Settings', icon: Settings },
];

// Phones show five destinations; History and Settings live behind "More".
const PHONE_SECTIONS: NavItem[] = [
  { to: '/files', label: 'Files', icon: Folder },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/playlists', label: 'Playlists', icon: ListMusic },
  { to: '/radio', label: 'Radio', icon: Radio },
];

const NAV_ITEM =
  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-text-muted no-underline transition-colors hover:bg-selection hover:text-text data-[status=active]:bg-selection data-[status=active]:font-medium data-[status=active]:text-brand';

const PHONE_ITEM =
  'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] text-text-muted no-underline data-[status=active]:text-brand';

/**
 * The top bar swaps between the always-open desktop search field and the
 * phone's icon that expands into one. A single SearchBox instance exists at a
 * time, so the `/` shortcut always has exactly one field to focus.
 */
function useDesktopLayout(): boolean {
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const update = () => setDesktop(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return desktop;
}

function Brand() {
  return (
    <Link
      to="/files"
      className="flex min-h-9 items-center gap-2.5 rounded-md text-text no-underline"
      aria-label="Undertone — Files"
    >
      <span className="flex size-6 items-center justify-center rounded-[5px] bg-brand text-brand-text">
        {/* The app mark (public/logo.svg): a straight line with a tone beneath it. */}
        <svg viewBox="104 156 304 232" className="size-4" fill="none" aria-hidden="true">
          <rect x="128" y="196" width="256" height="40" rx="20" fill="currentColor" />
          <path
            d="M128 316 C170 268 214 268 256 316 S342 364 384 316"
            stroke="currentColor"
            strokeWidth="36"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="text-sm font-semibold tracking-tight">Undertone</span>
    </Link>
  );
}

/**
 * The app frame (constitution VIII): sidebar or bottom navigation, a scrolling
 * content slot, and the player bar outside that slot. The bar and the single
 * <audio> element are never unmounted by navigation, and overlays stop at the
 * bar's top edge (see index.css).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <AppShellFrame>{children}</AppShellFrame>
    </ThemeProvider>
  );
}

function AppShellFrame({ children }: { children: ReactNode }) {
  // The queue, persistence and audio wiring (one instance for the session).
  usePlayerSync();
  // History recording (US9): one recorder per session, never per page.
  usePlayRecorder();

  // Mount the one audio element for the whole session, once, in the shell.
  useEffect(() => {
    mountAudioEngine();
  }, []);

  // The queue panel and shortcut help are shell-level overlays: the "Q" and
  // "?" shortcuts must open them from every screen (ux.md §4).
  const [queueOpen, setQueueOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // The phone top bar uploads into the folder the Files page is showing.
  const uploadDestination = useSyncExternalStore(
    subscribeUploadDestination,
    getUploadDestination,
    getUploadDestination,
  );
  useKeyboardShortcuts({
    onOpenQueue: () => setQueueOpen((open) => !open),
    onOpenHelp: () => setHelpOpen((open) => !open),
  });
  const desktop = useDesktopLayout();
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-text">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>

      <OfflineBanner />

      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Sections"
          className="hidden w-58 shrink-0 flex-col overflow-y-auto border-r border-border bg-surface px-2 py-3 md:flex"
        >
          <div className="px-1 pb-3">
            <Brand />
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="Sections">
            {SECTIONS.map((item) => (
              <Fragment key={item.to}>
                <Link to={item.to} className={NAV_ITEM} activeOptions={{ exact: false }}>
                  <item.icon className="size-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </Link>
                {item.to === '/files' ? <FolderTree /> : null}
              </Fragment>
            ))}
          </nav>

          <PlaylistsNav />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-13 shrink-0 items-center gap-2 border-b border-border bg-surface px-4">
            {desktop ? (
              <>
                <SearchBox />
                <div className="ml-auto">
                  <UploadButtons destination={uploadDestination} compact />
                </div>
              </>
            ) : phoneSearchOpen ? (
              <SearchBox autoFocus onClose={() => setPhoneSearchOpen(false)} />
            ) : (
              <>
                <Brand />
                <div className="ml-auto flex items-center gap-1">
                  <SearchToggle onOpen={() => setPhoneSearchOpen(true)} />
                  <UploadButtons destination={uploadDestination} compact />
                </div>
              </>
            )}
          </header>
          <main id="main" className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</div>
          </main>
        </div>
      </div>

      <PlayerBar queueOpen={queueOpen} onQueueOpenChange={setQueueOpen} />
      <UploadPanel />
      <ShortcutHelp open={helpOpen} onOpenChange={setHelpOpen} />
      <ConflictDialog />
      <AddToPlaylistDialog />

      <nav
        aria-label="Sections"
        className={cn(
          'flex h-[var(--ut-bottom-nav-height)] shrink-0 items-stretch border-t border-border bg-surface md:hidden',
        )}
      >
        {PHONE_SECTIONS.map((item) => (
          <Link key={item.to} to={item.to} className={PHONE_ITEM} activeOptions={{ exact: false }}>
            <item.icon className="size-5" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        ))}
        <Link to="/more" className={PHONE_ITEM}>
          <MoreHorizontal className="size-5" aria-hidden="true" />
          <span>More</span>
        </Link>
      </nav>
    </div>
  );
}
