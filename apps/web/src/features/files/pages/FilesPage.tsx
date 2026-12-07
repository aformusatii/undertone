import type { FolderEntry, Track } from '@app/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Folder, MoreHorizontal, Music2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { Fragment, type MouseEvent, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import type { LibraryColumnId } from '@/features/library/columns.ts';
import { useTablePrefs } from '@/features/library/use-table-prefs.ts';
import { PropertiesDialog } from '@/features/metadata/components/PropertiesDialog.tsx';
import { requestAddToPlaylist } from '@/features/playlists/add-to-playlist.ts';
import { CreateFromFolderDialog } from '@/features/playlists/components/CreateFromFolderDialog.tsx';
import { tracksUnderFolders } from '@/features/playlists/expand-folders.ts';
import {
  DropZone,
  isOsFileDrop,
  uploadDroppedFiles,
  useOsFileDrop,
} from '@/features/upload/components/DropZone.tsx';
import { UploadButtons } from '@/features/upload/components/UploadButtons.tsx';
import { setUploadDestination } from '@/features/upload/upload-destination.ts';
import { cn } from '@/lib/utils.ts';
import { formatTime } from '@/player/audio-engine.ts';
import { saveDeviceState } from '@/player/device-state.ts';
import { queueStore } from '@/player/queue.ts';
import { addTracksToQueue, playNextTracks, usePlayTrack } from '@/player/use-play-track.ts';
import { folderQueryOptions } from '../api/files.queries.ts';
import { BulkResultBanner } from '../components/BulkResultBanner.tsx';
import { ContextMenu, type ContextMenuItem, type MenuPosition } from '../components/ContextMenu.tsx';
import { DeleteDialog } from '../components/DeleteDialog.tsx';
import { MoveToPicker } from '../components/MoveToPicker.tsx';
import { NewFolderDialog } from '../components/NewFolderDialog.tsx';
import { RenameDialog, type RenameTarget } from '../components/RenameDialog.tsx';
import { SelectionBar } from '../components/SelectionBar.tsx';
import { TrackColumnCells, TrackColumnHeaders } from '../components/TrackColumns.tsx';
import { canDropInto, readDraggedPaths, writeDraggedPaths } from '../drag.ts';
import { moveWithFeedback, parentFolder } from '../file-operations.ts';
import { type Point, useLongPress } from '../use-long-press.ts';
import { type SelectionApi, useSelection } from '../use-selection.ts';

/** "" is the music root; route splats never keep leading/trailing slashes. */
export function normalizeFolderPath(value: string | undefined): string {
  return (value ?? '').replace(/^\/+|\/+$/g, '');
}

/**
 * The checkbox (or its label hit area) owns its click. Without this guard the
 * native `change` and the bubbled row click both toggle, cancelling each other
 * out — the "clicking the checkbox does nothing" bug (FR-022).
 */
function onSelectionControl(event: MouseEvent): boolean {
  const target = event.target as HTMLElement | null;
  return target !== null && target.closest('[data-selection-control]') !== null;
}

type MenuTarget = { kind: 'track'; track: Track; index: number } | { kind: 'folder'; folder: FolderEntry };

export type FileActions = {
  selection: SelectionApi;
  /** Same columns and device preferences as the Library table (US5). */
  columns: LibraryColumnId[];
  items: string[];
  /** Track ids of the current selection, for dragging rows onto a playlist. */
  selectedTrackIds: number[];
  onMenu: (point: Point, target: MenuTarget) => void;
  onPlay: (tracks: Track[], index: number) => void;
  onMove: (paths: string[], destination: string) => void;
};

function FolderCrumb({ path, label }: { path: string; label: string }) {
  if (path === '') {
    return (
      <Link to="/files" className="text-text-muted no-underline hover:text-text">
        {label}
      </Link>
    );
  }
  return (
    <Link to="/files/$" params={{ _splat: path }} className="text-text-muted no-underline hover:text-text">
      {label}
    </Link>
  );
}

function TrackActions({ track, onPlay }: { track: Track; onPlay: () => void }) {
  const itemClass =
    'cursor-pointer rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-selection';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${track.title}`}
          className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-44 rounded-md border border-border bg-surface p-1 text-text shadow-lg"
        >
          <DropdownMenu.Item className={itemClass} onSelect={onPlay}>
            Play
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => playNextTracks([track])}>
            Play next
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => addTracksToQueue([track])}>
            Add to queue
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---------------------------------------------------------------------------
// Rows. Long-press/right-click need a hook per row, so each row is a component
// (a hook inside a map would break the rules of hooks).
// ---------------------------------------------------------------------------

export function FolderTableRow({
  folder,
  actions,
  dropTarget,
  onDropTarget,
  onDropInto,
  onDropOs,
}: {
  folder: FolderEntry;
  actions: FileActions;
  dropTarget: string | null;
  onDropTarget: (path: string | null) => void;
  onDropInto: (path: string, paths: string[]) => void;
  onDropOs: (destination: string, dataTransfer: DataTransfer) => void;
}) {
  const { selection } = actions;
  const longPress = useLongPress((point) => actions.onMenu(point, { kind: 'folder', folder }));
  const selected = selection.isSelected(folder.path);
  const selecting = selection.selecting;

  return (
    <tr
      data-testid="folder-row"
      aria-selected={selected}
      draggable={!selecting}
      onDragStart={(event) => writeDraggedPaths(event, selected ? selection.selectedPaths : [folder.path])}
      onDragOver={(event) => {
        event.preventDefault();
        onDropTarget(folder.path);
      }}
      onDragLeave={() => onDropTarget(null)}
      onDrop={(event) => {
        event.preventDefault();
        onDropTarget(null);
        if (isOsFileDrop(event)) {
          // Stop the window-level drop target from also claiming the upload.
          event.stopPropagation();
          if (event.dataTransfer) onDropOs(folder.path, event.dataTransfer);
          return;
        }
        const paths = readDraggedPaths(event);
        if (paths.length > 0 && canDropInto(folder.path, paths)) onDropInto(folder.path, paths);
      }}
      onClick={(event) => {
        if (longPress.consumeLongPress()) return;
        if (onSelectionControl(event)) return;
        if (selecting) selection.toggle(folder.path);
        else if (event.shiftKey) selection.selectRange(actions.items, folder.path);
        else if (event.ctrlKey || event.metaKey) selection.toggle(folder.path);
      }}
      onContextMenu={longPress.onContextMenu}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerMove={longPress.onPointerMove}
      onPointerCancel={longPress.onPointerCancel}
      className={cn(
        'border-b border-border last:border-0 hover:bg-selection/60',
        selected && 'bg-selection',
        dropTarget === folder.path && 'ring-2 ring-brand ring-inset',
      )}
    >
      <td className="px-3 py-2 text-text-muted">
        {selecting ? (
          <label
            data-selection-control
            className="inline-flex size-6 cursor-pointer items-center justify-center"
          >
            <input
              type="checkbox"
              aria-label={`Select ${folder.name}`}
              checked={selected}
              onChange={() => selection.toggle(folder.path)}
              className="size-4 accent-(--ut-accent)"
            />
          </label>
        ) : (
          <Folder className="size-4" aria-hidden="true" />
        )}
      </td>
      <td colSpan={actions.columns.length} className="px-3 py-2">
        {selecting ? (
          <button type="button" className="font-medium text-text hover:underline">
            {folder.name}
          </button>
        ) : (
          <Link
            to="/files/$"
            params={{ _splat: folder.path }}
            onClick={(event) => {
              if (longPress.consumeLongPress()) event.preventDefault();
            }}
            className="font-medium text-text no-underline hover:underline"
          >
            {folder.name}
          </Link>
        )}
        <span className="ml-2 text-xs text-text-muted">{folder.trackCount ?? 0} tracks</span>
      </td>
      <td />
    </tr>
  );
}

export function TrackTableRow({
  track,
  index,
  tracks,
  actions,
  currentId,
}: {
  track: Track;
  index: number;
  tracks: Track[];
  actions: FileActions;
  currentId: number | null;
}) {
  const { selection } = actions;
  const longPress = useLongPress((point) => actions.onMenu(point, { kind: 'track', track, index }));
  const selected = selection.isSelected(track.path);
  const selecting = selection.selecting;
  const isCurrent = currentId === track.id;

  return (
    <tr
      data-testid="track-row"
      aria-selected={selected}
      data-selected={selected}
      aria-current={isCurrent ? 'true' : undefined}
      data-playing={isCurrent}
      tabIndex={0}
      draggable={!selecting}
      onDragStart={(event) =>
        writeDraggedPaths(
          event,
          selected ? selection.selectedPaths : [track.path],
          selected ? actions.selectedTrackIds : [track.id],
        )
      }
      onClick={(event) => {
        if (longPress.consumeLongPress()) return;
        if (onSelectionControl(event)) return;
        if (selecting) selection.toggle(track.path);
        else if (event.shiftKey) selection.selectRange(actions.items, track.path);
        else if (event.ctrlKey || event.metaKey) selection.toggle(track.path);
        else selection.selectOnly(track.path);
      }}
      onDoubleClick={() => actions.onPlay(tracks, index)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (selecting) selection.toggle(track.path);
        else actions.onPlay(tracks, index);
      }}
      onContextMenu={longPress.onContextMenu}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerMove={longPress.onPointerMove}
      onPointerCancel={longPress.onPointerCancel}
      className={cn(
        'border-b border-border last:border-0 hover:bg-selection/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand',
        selected && 'bg-selection',
      )}
    >
      <td className="px-3 py-1.5 text-text-muted">
        {selecting ? (
          <label
            data-selection-control
            className="inline-flex size-6 cursor-pointer items-center justify-center"
          >
            <input
              type="checkbox"
              aria-label={`Select ${track.title}`}
              checked={selected}
              onChange={() => selection.toggle(track.path)}
              className="size-4 accent-(--ut-accent)"
            />
          </label>
        ) : (
          <Music2
            className={cn('size-3.5', isCurrent ? 'text-brand' : 'text-text-muted')}
            aria-hidden="true"
          />
        )}
      </td>
      <TrackColumnCells track={track} columns={actions.columns} current={isCurrent} />
      <td className="px-1">
        <TrackActions track={track} onPlay={() => actions.onPlay(tracks, index)} />
      </td>
    </tr>
  );
}

export function FolderListItem({
  folder,
  actions,
  dropTarget,
  onDropTarget,
  onDropInto,
  onDropOs,
}: {
  folder: FolderEntry;
  actions: FileActions;
  dropTarget: string | null;
  onDropTarget: (path: string | null) => void;
  onDropInto: (path: string, paths: string[]) => void;
  onDropOs: (destination: string, dataTransfer: DataTransfer) => void;
}) {
  const { selection } = actions;
  const longPress = useLongPress((point) => actions.onMenu(point, { kind: 'folder', folder }));
  const selected = selection.isSelected(folder.path);

  return (
    <li
      data-testid="folder-row"
      className={cn(
        'flex min-h-14 items-center gap-2 px-2',
        selected && 'bg-selection',
        dropTarget === folder.path && 'ring-2 ring-brand ring-inset',
      )}
      onDragOver={(event) => {
        event.preventDefault();
        onDropTarget(folder.path);
      }}
      onDragLeave={() => onDropTarget(null)}
      onDrop={(event) => {
        event.preventDefault();
        onDropTarget(null);
        if (isOsFileDrop(event)) {
          // Stop the window-level drop target from also claiming the upload.
          event.stopPropagation();
          if (event.dataTransfer) onDropOs(folder.path, event.dataTransfer);
          return;
        }
        const paths = readDraggedPaths(event);
        if (paths.length > 0 && canDropInto(folder.path, paths)) onDropInto(folder.path, paths);
      }}
      onContextMenu={longPress.onContextMenu}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerMove={longPress.onPointerMove}
      onPointerCancel={longPress.onPointerCancel}
    >
      {selection.selecting ? (
        <label className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2">
          <input
            type="checkbox"
            aria-label={`Select ${folder.name}`}
            checked={selected}
            onChange={() => selection.toggle(folder.path)}
            className="size-5 shrink-0 accent-(--ut-accent)"
          />
          <Folder className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{folder.name}</span>
          <span className="text-[13px] text-text-muted">{folder.trackCount ?? 0} tracks</span>
        </label>
      ) : (
        <Link
          to="/files/$"
          params={{ _splat: folder.path }}
          onClick={(event) => {
            if (longPress.consumeLongPress()) event.preventDefault();
          }}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 no-underline"
        >
          <Folder className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{folder.name}</span>
          <span className="text-[13px] text-text-muted">{folder.trackCount ?? 0} tracks</span>
        </Link>
      )}
    </li>
  );
}

export function TrackListItem({
  track,
  index,
  tracks,
  actions,
  currentId,
}: {
  track: Track;
  index: number;
  tracks: Track[];
  actions: FileActions;
  currentId: number | null;
}) {
  const { selection } = actions;
  const longPress = useLongPress((point) => actions.onMenu(point, { kind: 'track', track, index }));
  const selected = selection.isSelected(track.path);
  const isCurrent = currentId === track.id;

  return (
    <li
      data-testid="track-row"
      data-selected={selected}
      aria-current={isCurrent ? 'true' : undefined}
      data-playing={isCurrent}
      className={cn('flex min-h-14 items-center gap-1 px-2', selected && 'bg-selection')}
      onContextMenu={longPress.onContextMenu}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerMove={longPress.onPointerMove}
      onPointerCancel={longPress.onPointerCancel}
    >
      {selection.selecting ? (
        // The whole row button toggles, and the readOnly box is a visual only:
        // clicking it bubbles to the button exactly once (unlike the desktop
        // table, which needs its own click guard — see onSelectionControl).
        <button
          type="button"
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
          onClick={() => {
            if (longPress.consumeLongPress()) return;
            selection.toggle(track.path);
          }}
        >
          <input
            type="checkbox"
            aria-label={`Select ${track.title}`}
            checked={selected}
            readOnly
            className="size-5 shrink-0 accent-(--ut-accent)"
          />
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                'block truncate text-[15px] font-medium',
                isCurrent && 'font-semibold text-brand',
              )}
            >
              {track.title}
            </span>
            <span className="block truncate text-[13px] text-text-muted">
              {[track.artist ?? 'Unknown artist', track.album].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="text-[13px] tabular-nums text-text-muted">{formatTime(track.durationMs)}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (longPress.consumeLongPress()) return;
            actions.onPlay(tracks, index);
          }}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
        >
          <Music2
            className={cn('size-4 shrink-0', isCurrent ? 'text-brand' : 'text-text-muted')}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                'block truncate text-[15px] font-medium',
                isCurrent && 'font-semibold text-brand',
              )}
            >
              {track.title}
            </span>
            <span className="block truncate text-[13px] text-text-muted">
              {[track.artist ?? 'Unknown artist', track.album].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="text-[13px] tabular-nums text-text-muted">{formatTime(track.durationMs)}</span>
        </button>
      )}
      {!selection.selecting ? (
        <TrackActions track={track} onPlay={() => actions.onPlay(tracks, index)} />
      ) : null}
    </li>
  );
}

/**
 * The folder view (US1 browsing + US3 organisation): breadcrumb, folders before
 * files, rich columns on desktop, two-line rows on phones. Starting a track
 * queues the rest of the displayed list. Selection, context menus, drag and
 * drop, dialogs and the undo toast are all US3.
 */
export function FilesPage({ path }: { path: string }) {
  const folderPath = normalizeFolderPath(path);
  const { data, isPending, isError, refetch } = useQuery(folderQueryOptions(folderPath));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const playTrack = usePlayTrack();
  const tablePrefs = useTablePrefs();
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const currentId = queue.current?.track.id ?? null;

  const selection = useSelection(folderPath);
  const osDragActive = useOsFileDrop(folderPath);
  const [menu, setMenu] = useState<{ position: MenuPosition; target: MenuTarget } | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [movePaths, setMovePaths] = useState<string[] | null>(null);
  const [deletePaths, setDeletePaths] = useState<string[] | null>(null);
  const [propertiesIds, setPropertiesIds] = useState<number[] | null>(null);
  const [bulkResult, setBulkResult] = useState<Awaited<ReturnType<typeof moveWithFeedback>> | null>(null);
  const [cutPaths, setCutPaths] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [createFromFolder, setCreateFromFolder] = useState<{
    folder: string;
    name: string;
    count: number;
  } | null>(null);

  // FR-046: the device remembers the last folder it was in.
  useEffect(() => {
    saveDeviceState({ lastView: folderPath === '' ? 'files' : `files/${folderPath}` });
  }, [folderPath]);

  // The phone top bar's upload buttons target the folder being viewed (US4).
  useEffect(() => {
    setUploadDestination(folderPath);
    return () => setUploadDestination('');
  }, [folderPath]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new folder clears the previous operation's banner.
  useEffect(() => {
    setBulkResult(null);
  }, [folderPath]);

  const folders = data?.folders ?? [];
  const files = data?.files ?? [];
  const items = useMemo(
    () => [...folders.map((folder) => folder.path), ...files.map((track) => track.path)],
    [folders, files],
  );
  const selectedTrackIds = useMemo(
    () => files.filter((track) => selection.isSelected(track.path)).map((track) => track.id),
    [files, selection],
  );
  const selectedEntries = useMemo(
    () =>
      items
        .filter((item) => selection.isSelected(item))
        .map((item) => {
          const folder = folders.find((entry) => entry.path === item);
          if (folder) return { path: item, name: folder.name, isFolder: true };
          const track = files.find((entry) => entry.path === item);
          return { path: item, name: track?.name ?? item, isFolder: false };
        }),
    [items, selection, folders, files],
  );

  const actions: FileActions = {
    selection,
    columns: tablePrefs.columns,
    items,
    selectedTrackIds,
    onMenu: (point, target) => setMenu({ position: { x: point.x, y: point.y }, target }),
    onPlay: playTrack,
    onMove: (paths, destination) => void performMove(paths, destination),
  };

  async function performMove(paths: string[], destination: string): Promise<void> {
    const result = await moveWithFeedback(paths, destination);
    setBulkResult(result);
    selection.clear();
  }

  function uploadInto(destination: string, dataTransfer: DataTransfer): void {
    void uploadDroppedFiles(dataTransfer, destination);
  }

  function requestDelete(paths: string[]): void {
    if (paths.length > 0) setDeletePaths(paths);
  }

  function requestMove(paths: string[]): void {
    if (paths.length > 0) setMovePaths(paths);
  }

  async function playFolder(folder: FolderEntry, shuffle = false): Promise<void> {
    const list = await queryClient.fetchQuery(folderQueryOptions(folder.path));
    if (list.files.length === 0) return;
    if (shuffle) queueStore.setShuffle(true);
    playTrack(list.files, 0);
  }

  async function addFolderToQueue(folder: FolderEntry): Promise<void> {
    const list = await queryClient.fetchQuery(folderQueryOptions(folder.path));
    addTracksToQueue(list.files);
  }

  /** "Add to playlist" on a folder adds every track below it (US6 acceptance 3). */
  async function addFolderToPlaylist(folder: FolderEntry): Promise<void> {
    const tracks = await tracksUnderFolders(queryClient, [folder.path]);
    if (tracks.length === 0) {
      toast('This folder has no tracks.');
      return;
    }
    requestAddToPlaylist({
      trackIds: tracks.map((track) => track.id),
      label: `folder “${folder.name}”`,
    });
  }

  /** The selection toolbar's "Add to playlist": tracks plus expanded folders. */
  async function addSelectionToPlaylist(): Promise<void> {
    const folders = selectedEntries.filter((entry) => entry.isFolder).map((entry) => entry.path);
    const expanded = folders.length === 0 ? [] : await tracksUnderFolders(queryClient, folders);
    const trackIds = [...new Set([...selectedTrackIds, ...expanded.map((track) => track.id)])];
    if (trackIds.length === 0) {
      toast('Select tracks or folders first.');
      return;
    }
    requestAddToPlaylist({ trackIds, label: 'Files' });
  }

  async function openCreateFromFolder(folder: FolderEntry): Promise<void> {
    const tracks = await tracksUnderFolders(queryClient, [folder.path]);
    setCreateFromFolder({ folder: folder.path, name: folder.name, count: tracks.length });
  }

  function openProperties(trackId: number): void {
    const ids =
      selectedTrackIds.length > 1 && selectedTrackIds.includes(trackId) ? selectedTrackIds : [trackId];
    setPropertiesIds(ids);
  }

  function menuItems(target: MenuTarget): ContextMenuItem[] {
    if (target.kind === 'track') {
      return [
        { label: 'Select', onSelect: () => selectFromMenu(target.track.path) },
        { label: 'Play', onSelect: () => playTrack(files, target.index), separatorBefore: true },
        { label: 'Play next', onSelect: () => playNextTracks([target.track]) },
        { label: 'Add to queue', onSelect: () => addTracksToQueue([target.track]) },
        {
          label: 'Add to playlist',
          onSelect: () => requestAddToPlaylist({ trackIds: [target.track.id], label: 'Files' }),
        },
        { label: 'Properties', onSelect: () => openProperties(target.track.id), separatorBefore: true },
        {
          label: 'Rename',
          onSelect: () =>
            setRenameTarget({ path: target.track.path, name: target.track.name, isFolder: false }),
        },
        { label: 'Move to…', onSelect: () => requestMove([target.track.path]) },
        {
          label: 'Delete',
          danger: true,
          onSelect: () => requestDelete([target.track.path]),
          separatorBefore: true,
        },
      ];
    }

    const folder = target.folder;
    return [
      { label: 'Select', onSelect: () => selectFromMenu(folder.path) },
      {
        label: 'Open',
        onSelect: () => navigate({ to: '/files/$', params: { _splat: folder.path } }),
        separatorBefore: true,
      },
      { label: 'Play', onSelect: () => void playFolder(folder) },
      { label: 'Shuffle play', onSelect: () => void playFolder(folder, true) },
      { label: 'Add to queue', onSelect: () => void addFolderToQueue(folder) },
      { label: 'Add to playlist', onSelect: () => void addFolderToPlaylist(folder) },
      {
        label: 'Create playlist from folder',
        onSelect: () => void openCreateFromFolder(folder),
      },
      {
        label: 'Rename',
        onSelect: () => setRenameTarget({ path: folder.path, name: folder.name, isFolder: true }),
      },
      { label: 'Move to…', onSelect: () => requestMove([folder.path]) },
      {
        label: 'Delete',
        danger: true,
        onSelect: () => requestDelete([folder.path]),
        separatorBefore: true,
      },
    ];
  }

  function selectFromMenu(path: string): void {
    selection.setSelecting(true);
    selection.selectOnly(path);
  }

  // Desktop shortcuts that act on the selection (ux.md §4, T053/T061).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const modifier = event.ctrlKey || event.metaKey;

      if (event.key === 'Escape' && selection.count > 0) {
        selection.clear();
        return;
      }
      if (modifier && (event.key === 'a' || event.key === 'A')) {
        event.preventDefault();
        selection.selectAll(items);
        return;
      }
      if (event.key === 'F2' && selectedEntries.length === 1) {
        event.preventDefault();
        const entry = selectedEntries[0];
        if (entry) setRenameTarget({ path: entry.path, name: entry.name, isFolder: entry.isFolder });
        return;
      }
      if (event.altKey && event.key === 'Enter' && selectedTrackIds.length > 0) {
        event.preventDefault();
        setPropertiesIds(selectedTrackIds);
        return;
      }
      if (event.key === 'Delete' && selectedEntries.length > 0) {
        event.preventDefault();
        requestDelete(selectedEntries.map((entry) => entry.path));
        return;
      }
      if (modifier && (event.key === 'x' || event.key === 'X') && selectedEntries.length > 0) {
        event.preventDefault();
        setCutPaths(selectedEntries.map((entry) => entry.path));
        return;
      }
      if (modifier && (event.key === 'v' || event.key === 'V') && cutPaths.length > 0) {
        event.preventDefault();
        const sources = cutPaths.filter((item) => parentFolder(item) !== folderPath);
        setCutPaths([]);
        if (sources.length > 0) void performMove(sources, folderPath);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const segments =
    folderPath === ''
      ? []
      : folderPath.split('/').map((name, index, all) => ({
          name,
          path: all.slice(0, index + 1).join('/'),
        }));

  return (
    <section aria-labelledby="files-title" className="flex flex-col gap-3">
      <h1 id="files-title" className="sr-only">
        Files
      </h1>

      <DropZone active={osDragActive} destination={folderPath} />

      <div className="flex flex-wrap items-center gap-2">
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-text-muted"
        >
          {segments.length === 0 ? (
            <span aria-current="page" className="font-semibold text-text">
              Music
            </span>
          ) : (
            <FolderCrumb path="" label="Music" />
          )}
          {segments.map((segment, index) => {
            const isLast = index === segments.length - 1;
            return (
              <Fragment key={segment.path}>
                <span aria-hidden="true">/</span>
                {isLast ? (
                  <span aria-current="page" className="truncate font-semibold text-text">
                    {segment.name}
                  </span>
                ) : (
                  <FolderCrumb path={segment.path} label={segment.name} />
                )}
              </Fragment>
            );
          })}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <UploadButtons destination={folderPath} />
          <Button variant="outline" size="sm" onClick={() => setNewFolderOpen(true)}>
            New folder
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={selection.selecting}
            onClick={() => {
              if (selection.selecting) {
                selection.setSelecting(false);
                selection.clear();
              } else {
                selection.setSelecting(true);
              }
            }}
          >
            {selection.selecting ? 'Done' : 'Select'}
          </Button>
        </div>
      </div>

      {/* The reserved height keeps a double-click from shifting the table. */}
      <div className="md:min-h-[38px]">
        {selection.count > 0 ? (
          <SelectionBar
            count={selection.count}
            canRename={selectedEntries.length === 1}
            onSelectAll={() => selection.selectAll(items)}
            onRename={() => {
              const entry = selectedEntries[0];
              if (entry) setRenameTarget({ path: entry.path, name: entry.name, isFolder: entry.isFolder });
            }}
            onMove={() => setMovePaths(selection.selectedPaths)}
            onDelete={() => requestDelete(selection.selectedPaths)}
            onAddToPlaylist={() => void addSelectionToPlaylist()}
            onClear={selection.clear}
          />
        ) : null}
      </div>

      <BulkResultBanner result={bulkResult} onDismiss={() => setBulkResult(null)} />

      {isPending ? (
        <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />
      ) : isError ? (
        <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
          <p>Could not load this folder.</p>
          <button
            type="button"
            className="mt-2 h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {folders.length === 0 && files.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
              {folderPath === ''
                ? 'Your music folder is empty. Add audio files to it.'
                : 'This folder has no music.'}
            </div>
          ) : null}

          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full border-collapse text-[13px]" aria-label="Folder contents">
              <thead className="border-b border-border">
                <tr>
                  <th scope="col" className="w-8 px-3 py-2" aria-label="Type" />
                  <TrackColumnHeaders columns={tablePrefs.columns} />
                  <th scope="col" className="w-10 px-1 py-2" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {folders.map((folder) => (
                  <FolderTableRow
                    key={folder.path}
                    folder={folder}
                    actions={actions}
                    dropTarget={dropTarget}
                    onDropTarget={setDropTarget}
                    onDropInto={(destination, paths) => void performMove(paths, destination)}
                    onDropOs={uploadInto}
                  />
                ))}
                {files.map((track, index) => (
                  <TrackTableRow
                    key={track.id}
                    track={track}
                    index={index}
                    tracks={files}
                    actions={actions}
                    currentId={currentId}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <ul
            className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface md:hidden"
            aria-label="Folder contents"
          >
            {folders.map((folder) => (
              <FolderListItem
                key={folder.path}
                folder={folder}
                actions={actions}
                dropTarget={dropTarget}
                onDropTarget={setDropTarget}
                onDropInto={(destination, paths) => void performMove(paths, destination)}
                onDropOs={uploadInto}
              />
            ))}
            {files.map((track, index) => (
              <TrackListItem
                key={track.id}
                track={track}
                index={index}
                tracks={files}
                actions={actions}
                currentId={currentId}
              />
            ))}
          </ul>

          {folders.length > 0 || files.length > 0 ? (
            <p className="text-xs text-text-muted">
              {folders.length} folders · {files.length} tracks
            </p>
          ) : null}
        </>
      )}

      {menu ? (
        <ContextMenu position={menu.position} items={menuItems(menu.target)} onClose={() => setMenu(null)} />
      ) : null}

      <PropertiesDialog
        open={propertiesIds !== null}
        onOpenChange={(open) => {
          if (!open) setPropertiesIds(null);
        }}
        trackIds={propertiesIds ?? []}
      />

      <NewFolderDialog open={newFolderOpen} onOpenChange={setNewFolderOpen} parent={folderPath} />
      <RenameDialog
        target={renameTarget}
        onClose={() => setRenameTarget(null)}
        onRenamed={() => selection.clear()}
      />
      <MoveToPicker
        paths={movePaths}
        onClose={() => setMovePaths(null)}
        onMoved={(result) => {
          setBulkResult(result);
          selection.clear();
        }}
      />
      {createFromFolder === null ? null : (
        <CreateFromFolderDialog
          open
          folder={createFromFolder.folder}
          defaultName={createFromFolder.name}
          trackCount={createFromFolder.count}
          onOpenChange={(open) => {
            if (!open) setCreateFromFolder(null);
          }}
        />
      )}
      <DeleteDialog
        paths={deletePaths}
        onClose={() => setDeletePaths(null)}
        onDeleted={(result) => {
          setBulkResult(result);
          selection.clear();
        }}
      />
    </section>
  );
}
