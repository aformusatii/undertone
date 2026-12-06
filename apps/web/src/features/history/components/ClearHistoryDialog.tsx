import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { clearHistoryRequest, historyQueryOptions } from '../api/history.queries.ts';

type Mode = 'all' | 'range';

function playsLabel(total: number): string {
  return `${total} ${total === 1 ? 'play' : 'plays'}`;
}

/**
 * Clear-history confirmation (US9#5, FR-093). Deletion is permanent, so the
 * dialog states its exact scope: the number of plays about to be removed and,
 * for a range, the days covered. Nothing is deleted before "Clear history".
 */
export function ClearHistoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A fresh dialog never inherits the previous question.
  useEffect(() => {
    if (!open) return;
    setMode('all');
    setFrom('');
    setTo('');
    setBusy(false);
    setError(null);
  }, [open]);

  const rangeIncomplete = mode === 'range' && (from === '' || to === '' || from > to);
  const preview = useQuery({
    ...historyQueryOptions(mode === 'range' ? { from, to } : {}),
    enabled: open && !rangeIncomplete,
  });
  const total = preview.data?.total;
  const scope =
    total === undefined
      ? 'the selected plays'
      : mode === 'range'
        ? `${playsLabel(total)} between ${from} and ${to}`
        : `all ${playsLabel(total)}`;

  async function confirm(): Promise<void> {
    if (rangeIncomplete) return;
    setBusy(true);
    setError(null);
    try {
      await clearHistoryRequest(mode === 'range' ? { from, to } : {});
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['history'] }),
        // Clearing recomputes playCount/lastPlayedAt server-side.
        queryClient.invalidateQueries({ queryKey: ['tracks'] }),
      ]);
      toast(mode === 'range' ? 'Cleared the selected plays.' : 'Cleared all history.');
      onOpenChange(false);
    } catch (clearError) {
      setError(clearError instanceof ApiError ? clearError.message : 'Could not clear the history.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-md" data-testid="clear-history-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Clear history?</AlertDialogTitle>
        </AlertDialogHeader>

        <div className="space-y-3 text-[13px]">
          <fieldset className="space-y-2">
            <legend className="sr-only">What to clear</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="clear-history-scope"
                value="all"
                checked={mode === 'all'}
                onChange={() => setMode('all')}
              />
              All history
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="clear-history-scope"
                value="range"
                checked={mode === 'range'}
                onChange={() => setMode('range')}
              />
              A date range
            </label>
          </fieldset>

          {mode === 'range' ? (
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="clear-history-from">From</Label>
                <Input
                  id="clear-history-from"
                  type="date"
                  value={from}
                  max={to === '' ? undefined : to}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="clear-history-to">To</Label>
                <Input
                  id="clear-history-to"
                  type="date"
                  value={to}
                  min={from === '' ? undefined : from}
                  onChange={(event) => setTo(event.target.value)}
                />
              </div>
            </div>
          ) : null}

          <p className="text-text-muted">
            {rangeIncomplete
              ? 'Choose a start and end date.'
              : `${scope} will be permanently deleted. This cannot be undone.`}
          </p>
          {error ? (
            <p role="alert" className="text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy || rangeIncomplete || total === undefined}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            Clear history
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
