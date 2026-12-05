import type { RadioStation } from '@app/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, GripVertical, Pencil, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Button } from '@/components/ui/button.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { removeLiveStation, startStation, updateLiveStation } from '@/player/live-mode.ts';
import {
  deleteStationRequest,
  radioStationsQueryOptions,
  reorderStationsRequest,
} from '../api/radio.queries.ts';
import { AddByUrlDialog } from '../components/AddByUrlDialog.tsx';
import { FindStationDialog } from '../components/FindStationDialog.tsx';
import { formatAddedDate, stationInfo } from '../format.ts';

const ICON_BUTTON =
  'inline-flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-selection hover:text-text disabled:pointer-events-none disabled:opacity-40';

/**
 * Radio (US8#1–#4, design/screens/Radio.dc.html): an ordered, text-only list
 * of the owner's stations with Name, Info and Date added, drag reorder on
 * desktop plus move buttons everywhere, edit and delete with confirmation.
 *
 * Stations are a separate group: this page never shows tracks and the player
 * bar (part of the app frame) turns into live mode when one is played.
 */
export function RadioPage() {
  const query = useQuery(radioStationsQueryOptions);
  const queryClient = useQueryClient();
  const [findOpen, setFindOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<RadioStation | null>(null);
  const [deleting, setDeleting] = useState<RadioStation | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const stations = query.data ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['radio', 'stations'] });

  async function move(station: RadioStation, delta: number): Promise<void> {
    const index = stations.findIndex((entry) => entry.id === station.id);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= stations.length) return;
    const ids = stations.map((entry) => entry.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(target, 0, moved);
    setBusy(true);
    try {
      await reorderStationsRequest(ids);
      await refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not reorder the stations.');
    } finally {
      setBusy(false);
    }
  }

  async function dropOn(target: RadioStation): Promise<void> {
    if (draggingId === null || draggingId === target.id) {
      setDraggingId(null);
      return;
    }
    const ids = stations.map((entry) => entry.id);
    const from = ids.indexOf(draggingId);
    const to = ids.indexOf(target.id);
    setDraggingId(null);
    if (from === -1 || to === -1) return;
    const [moved] = ids.splice(from, 1);
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    setBusy(true);
    try {
      await reorderStationsRequest(ids);
      await refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not reorder the stations.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(): Promise<void> {
    const station = deleting;
    if (station === null) return;
    setBusy(true);
    try {
      await deleteStationRequest(station.id);
      removeLiveStation(station.id);
      await refresh();
      toast(`Deleted “${station.name}”.`);
      setDeleting(null);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete the station.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Radio stations" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex-1 text-lg font-semibold tracking-tight">Radio stations</h1>
        <Button type="button" variant="outline" onClick={() => setAddOpen(true)}>
          Add by URL
        </Button>
        <Button type="button" onClick={() => setFindOpen(true)}>
          Find station
        </Button>
      </div>

      <p className="text-xs text-text-muted">
        Internet radio is separate from the music library: stations never appear in Files, the Library,
        playlists or the queue.
      </p>

      {query.isError ? (
        <p role="alert" className="text-[13px] text-danger">
          Could not load the stations.
        </p>
      ) : query.isLoading ? (
        <p className="text-[13px] text-text-muted">Loading stations…</p>
      ) : stations.length === 0 ? (
        <div
          data-testid="radio-empty"
          className="rounded-lg border border-border bg-surface px-6 py-10 text-center"
        >
          <p className="text-sm font-medium">No radio stations yet</p>
          <p className="mt-1 text-[13px] text-text-muted">
            Find a station in the public directory or add one by stream URL.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button type="button" onClick={() => setFindOpen(true)}>
              Find station
            </Button>
            <Button type="button" variant="outline" onClick={() => setAddOpen(true)}>
              Add by URL
            </Button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] font-semibold tracking-[0.04em] text-text-muted uppercase">
                <th scope="col" className="w-7 px-2 py-2" aria-label="Drag to reorder" />
                <th scope="col" className="px-3 py-2">
                  Name
                </th>
                <th scope="col" className="px-3 py-2">
                  Info
                </th>
                <th scope="col" className="hidden px-3 py-2 sm:table-cell">
                  Added
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {stations.map((station, index) => (
                <tr
                  key={station.id}
                  data-testid="radio-station-row"
                  draggable
                  onDragStart={() => setDraggingId(station.id)}
                  onDragEnd={() => setDraggingId(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => void dropOn(station)}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-2 py-2 text-text-muted" aria-hidden="true">
                    <GripVertical className="size-4" />
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      className="flex min-h-8 min-w-0 items-center gap-2 text-left font-medium hover:text-brand"
                      aria-label={`Play ${station.name}`}
                      onClick={() => startStation(station)}
                    >
                      <Play className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{station.name}</span>
                    </button>
                  </td>
                  <td className="max-w-72 truncate px-3 py-2 text-text-muted">{stationInfo(station)}</td>
                  <td className="hidden px-3 py-2 text-text-muted tabular-nums sm:table-cell">
                    {formatAddedDate(station.addedAt)}
                  </td>
                  <td className="px-2 py-1">
                    <div className="flex justify-end gap-0.5">
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={`Move ${station.name} up`}
                        disabled={busy || index === 0}
                        onClick={() => void move(station, -1)}
                      >
                        <ChevronUp className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={`Move ${station.name} down`}
                        disabled={busy || index === stations.length - 1}
                        onClick={() => void move(station, 1)}
                      >
                        <ChevronDown className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={`Edit ${station.name}`}
                        onClick={() => setEditing(station)}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={`Delete ${station.name}`}
                        onClick={() => setDeleting(station)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <FindStationDialog open={findOpen} onOpenChange={setFindOpen} onAdded={() => void refresh()} />
      <AddByUrlDialog open={addOpen} onOpenChange={setAddOpen} onSaved={() => void refresh()} />
      <AddByUrlDialog
        open={editing !== null}
        station={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={(saved) => {
          updateLiveStation(saved);
          void refresh();
        }}
      />

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent data-testid="delete-station-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete station “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The station is removed from your list. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={() => void confirmDelete()}>
              Delete station
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
