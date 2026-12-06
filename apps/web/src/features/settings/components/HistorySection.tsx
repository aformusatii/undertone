import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { ClearHistoryDialog } from '@/features/history/components/ClearHistoryDialog.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { settingsQueryOptions, updateSettingsRequest } from '../api/settings.queries.ts';

/**
 * Settings › History (US9#5, FR-093/FR-100): switch recording on or off and
 * clear the log. The setting is server-side, so it applies to every device.
 */
export function HistorySection() {
  const settings = useQuery(settingsQueryOptions);
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [clearOpen, setClearOpen] = useState(false);

  const enabled = optimistic ?? settings.data?.historyEnabled ?? true;

  async function setRecording(next: boolean): Promise<void> {
    // Show the new state immediately; the server is still the source of truth.
    setOptimistic(next);
    setSaving(true);
    try {
      const updated = await updateSettingsRequest({ historyEnabled: next });
      queryClient.setQueryData(settingsQueryOptions.queryKey, updated);
      toast(next ? 'History recording is on.' : 'History recording is off.');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save the setting.');
    } finally {
      setOptimistic(null);
      setSaving(false);
    }
  }

  return (
    <section aria-label="History" className="rounded-lg border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">History</h2>
      <div className="space-y-3 px-4 py-3 text-[13px]">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={enabled}
            disabled={saving || !settings.data}
            onChange={(event) => void setRecording(event.target.checked)}
          />
          Record playback history
        </label>
        <p className="text-xs text-text-muted">
          A track is recorded after 30 seconds or half its length, whichever is shorter. A radio session is
          recorded when you stop listening. Plays count towards Play count and Last played.
        </p>
        <Button type="button" variant="outline" onClick={() => setClearOpen(true)}>
          Clear history…
        </Button>
      </div>

      <ClearHistoryDialog open={clearOpen} onOpenChange={setClearOpen} />
    </section>
  );
}
