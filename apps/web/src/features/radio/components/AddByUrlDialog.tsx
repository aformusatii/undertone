import type { CheckStationResult, RadioStation } from '@app/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { FieldError } from '@/components/ui/field.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { checkStreamRequest, createStationRequest, updateStationRequest } from '../api/radio.queries.ts';

/**
 * "Add by URL" and "Edit station" (US8#3/#4, ux.md §5). The owner can test the
 * stream (playlists are resolved) but a failed check never blocks saving: it
 * only warns, exactly as the acceptance scenario asks.
 *
 * No secrets are involved, and nothing here touches a file or a track.
 */
export function AddByUrlDialog({
  open,
  onOpenChange,
  station,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  station?: RadioStation | null;
  onSaved?: (station: RadioStation) => void;
}) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<CheckStationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const editing = station !== null && station !== undefined;

  useEffect(() => {
    if (!open) return;
    setName(station?.name ?? '');
    setUrl(station?.url ?? '');
    setNote(station?.note ?? '');
    setResult(null);
    setError(null);
    setBusy(false);
  }, [open, station]);

  async function test(): Promise<CheckStationResult | null> {
    if (url.trim() === '') return null;
    try {
      const checked = await checkStreamRequest(url.trim());
      setResult(checked);
      return checked;
    } catch (checkError) {
      setResult({
        ok: false,
        resolvedUrl: null,
        message: checkError instanceof ApiError ? checkError.message : 'The check could not be completed.',
      });
      return null;
    }
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Saving always checks once, so the owner sees the warning even if he
      // never pressed "Test stream" (US8#3).
      const checked = editing ? null : await test();
      const resolvedUrl = checked?.ok ? (checked.resolvedUrl ?? url.trim()) : url.trim();

      const saved = station
        ? await updateStationRequest(station.id, {
            name: name.trim(),
            url: url.trim(),
            note: note.trim() === '' ? null : note.trim(),
          })
        : await createStationRequest({
            name: name.trim(),
            url: resolvedUrl,
            ...(note.trim() === '' ? {} : { note: note.trim() }),
            // Already checked above; do not fetch the same URL twice.
            check: false,
          });

      toast(
        checked?.ok === false
          ? `Saved “${saved.name}”, but the stream could not be checked.`
          : editing
            ? `Saved “${saved.name}”.`
            : `Added “${saved.name}”.`,
      );
      onSaved?.(saved);
      onOpenChange(false);
    } catch (submitError) {
      setError(submitError instanceof ApiError ? submitError.message : 'Could not save the station.');
    } finally {
      setBusy(false);
    }
  }

  const idPrefix = editing ? 'edit-station' : 'add-station';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid={editing ? 'station-edit-dialog' : 'add-by-url-dialog'}>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit station' : 'Add station by URL'}</DialogTitle>
          <DialogDescription>
            A direct stream, or an .m3u, .pls or .xspf playlist. The server resolves playlists and relays the
            stream, so plain-HTTP stations play too.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-name`}>Name</Label>
            <Input
              id={`${idPrefix}-name`}
              aria-label="Name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              placeholder="Night Owl Jazz"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-url`}>Stream URL</Label>
            <Input
              id={`${idPrefix}-url`}
              aria-label="Stream URL"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.org/stream.mp3"
              inputMode="url"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-note`}>Note (optional)</Label>
            <Input
              id={`${idPrefix}-note`}
              aria-label="Note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Sunday mornings"
            />
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void test()}
              disabled={busy || url.trim() === ''}
            >
              Test stream
            </Button>
            {result === null ? null : (
              <p
                role={result.ok ? 'status' : 'alert'}
                data-testid="stream-check-result"
                className={result.ok ? 'text-xs text-text-muted' : 'text-xs text-danger'}
              >
                {result.ok
                  ? result.resolvedUrl !== null && result.resolvedUrl !== url.trim()
                    ? `Stream is reachable. Resolved to ${result.resolvedUrl}`
                    : 'Stream is reachable.'
                  : `Stream check failed: ${result.message ?? 'unknown reason.'} You can still save it.`}
              </p>
            )}
          </div>

          <FieldError>{error}</FieldError>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || name.trim() === '' || url.trim() === ''}>
              Save station
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
