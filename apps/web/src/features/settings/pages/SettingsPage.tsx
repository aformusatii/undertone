import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { loadDeviceState, saveDeviceState } from '@/player/device-state.ts';
import {
  libraryStatsQueryOptions,
  rescanStatusQueryOptions,
  settingsQueryOptions,
  useRescanLibrary,
} from '../api/settings.queries.ts';

function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1_000) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1_000;
  let unit = 0;
  while (value >= 1_000 && unit < units.length - 1) {
    value /= 1_000;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

function formatWhen(iso: string | null): string {
  if (iso === null) return 'never';
  return new Date(iso).toLocaleString();
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">{title}</h2>
      <div className="space-y-3 px-4 py-3 text-[13px]">{children}</div>
    </section>
  );
}

/**
 * Settings shell (T033): read-only music folder, library statistics and the
 * Rescan control. Appearance, Providers and History are filled by later
 * stories; the frame and the always-visible player bar do not change then.
 */
export function SettingsPage() {
  const settings = useQuery(settingsQueryOptions);
  const stats = useQuery(libraryStatsQueryOptions);
  const rescanStatus = useQuery(rescanStatusQueryOptions);
  const rescan = useRescanLibrary();
  const [deviceName, setDeviceName] = useState(() => loadDeviceState().deviceName);

  const running = rescanStatus.data?.running ?? false;
  const error = settings.error;

  function saveDeviceName(event: FormEvent) {
    event.preventDefault();
    const trimmed = deviceName.trim();
    if (trimmed === '') return;
    saveDeviceState({ deviceName: trimmed });
    toast.success('Device name saved on this device.');
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-[13px] text-text-muted">
          Server settings apply to every device; mode and density stay on this one.
        </p>
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-[13px]">
          {error instanceof ApiError ? error.message : 'Could not load settings.'}
          <Button variant="outline" size="sm" className="ml-3" onClick={() => void settings.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}

      <Section title="Library">
        <div className="grid gap-1.5 sm:grid-cols-[10rem_1fr]">
          <span className="text-text-muted">Music folder</span>
          <code className="break-all rounded bg-background px-1.5 py-0.5 text-xs">
            {settings.data?.musicDir ?? 'Loading…'}
          </code>
          <span className="text-text-muted">Tracks</span>
          <span className="tabular-nums">{stats.data?.tracks ?? '—'}</span>
          <span className="text-text-muted">Folders</span>
          <span className="tabular-nums">{stats.data?.folders ?? '—'}</span>
          <span className="text-text-muted">Total time</span>
          <span className="tabular-nums">
            {stats.data ? formatDuration(stats.data.totalDurationMs) : '—'}
          </span>
          <span className="text-text-muted">Total size</span>
          <span className="tabular-nums">{stats.data ? formatBytes(stats.data.totalBytes) : '—'}</span>
          <span className="text-text-muted">Last scan</span>
          <span>{formatWhen(stats.data?.lastScanAt ?? rescanStatus.data?.lastScanAt ?? null)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => rescan.mutate()}
            disabled={running || rescan.isPending}
          >
            {running ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden="true" />
            )}
            {running ? 'Rescanning…' : 'Rescan library'}
          </Button>
          <span className="text-xs text-text-muted" aria-live="polite">
            {running
              ? `Scanning… ${Math.round((rescanStatus.data?.progress ?? 0) * 100)}%`
              : rescanStatus.data?.lastScanAt
                ? `Last scan added ${rescanStatus.data.added}, removed ${rescanStatus.data.removed}, updated ${rescanStatus.data.updated}.`
                : 'No scan has finished yet.'}
          </span>
        </div>
        <p className="text-xs text-text-muted">
          Subfolders are watched automatically; external changes appear within a minute without a rescan.
        </p>
      </Section>

      <Section title="This device">
        <form onSubmit={saveDeviceName} className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1 space-y-1.5">
            <Label htmlFor="device-name">Device name</Label>
            <Input
              id="device-name"
              value={deviceName}
              maxLength={200}
              onChange={(event) => setDeviceName(event.target.value)}
              placeholder="e.g. Kitchen phone"
            />
          </div>
          <Button type="submit" variant="outline" size="sm" disabled={deviceName.trim() === ''}>
            Save on this device
          </Button>
        </form>
        <p className="text-xs text-text-muted">
          Used in History to show where a play happened. Stored on this device only.
        </p>
      </Section>

      <Section title="Appearance">
        <p className="text-text-muted">
          Themes, accent colour, mode and density arrive with the personalisation story.
        </p>
      </Section>

      <Section title="Providers">
        <p className="text-text-muted">
          Metadata lookup providers and the AI service arrive with the metadata story.
        </p>
      </Section>

      <Section title="History">
        <p className="text-text-muted">Playback history settings arrive with the history story.</p>
      </Section>
    </div>
  );
}
