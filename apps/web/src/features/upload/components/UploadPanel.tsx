import { X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import {
  cancelAllUploads,
  cancelUpload,
  clearFinishedUploads,
  closeUploadPanel,
  type UploadItem,
  uploadStore,
} from '@/features/upload/upload-manager.ts';
import { cn } from '@/lib/utils.ts';

/**
 * The upload panel (FR-031, US4 acceptance 3–5): overall progress, one row per
 * file with its status and reason, and cancel for a single file or all.
 * It is mounted by the app shell — outside routed pages — so uploads keep
 * running while the owner navigates. It stops at the top edge of the player
 * bar and never covers it (constitution VIII).
 */

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

const STATUS_TEXT: Record<UploadItem['status'], string> = {
  waiting: 'Waiting',
  uploading: 'Uploading',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
};

const STATUS_CLASS: Record<UploadItem['status'], string> = {
  waiting: 'text-text-muted',
  uploading: 'text-brand',
  done: 'text-text-muted',
  failed: 'text-danger',
  skipped: 'text-[#8a5a00]',
  cancelled: 'text-text-muted',
};

function statusLabel(item: UploadItem): string {
  if (item.status === 'uploading') return `${STATUS_TEXT.uploading} ${Math.round(item.progress * 100)}%`;
  return STATUS_TEXT[item.status];
}

export function UploadPanel() {
  const snapshot = useSyncExternalStore(
    uploadStore.subscribe,
    uploadStore.getSnapshot,
    uploadStore.getSnapshot,
  );
  if (!snapshot.open || snapshot.items.length === 0) return null;

  const items = snapshot.items;
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);
  const sentBytes = items.reduce((sum, item) => sum + Math.min(item.uploaded, item.size), 0);
  const finished = items.filter((item) => item.status !== 'waiting' && item.status !== 'uploading').length;
  const active = items.length - finished;
  const conflicts = items.filter((item) => item.status === 'waiting' && item.conflict !== null).length;
  const skipped = items.filter((item) => item.status === 'skipped').length;
  const failed = items.filter((item) => item.status === 'failed').length;
  const overall = totalBytes === 0 ? 0 : Math.round((sentBytes / totalBytes) * 100);

  return (
    <aside
      data-testid="upload-panel"
      aria-label="Uploads"
      className="fixed top-0 right-0 z-50 flex h-[calc(100dvh-var(--ut-player-bar-offset))] w-full max-w-sm flex-col border-l border-border bg-surface text-text shadow-xl"
    >
      <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-sm font-semibold">Uploads</h2>
          <button
            type="button"
            onClick={cancelAllUploads}
            disabled={active === 0}
            className="h-8 rounded-md px-2 text-xs text-danger hover:bg-selection disabled:opacity-40"
          >
            Cancel all
          </button>
          <button
            type="button"
            aria-label="Close uploads"
            onClick={closeUploadPanel}
            className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <p data-testid="upload-overall" className="text-xs tabular-nums text-text-muted">
          {finished} of {items.length} files · {formatBytes(sentBytes)} of {formatBytes(totalBytes)}
          {active > 0 ? ' · uploads continue while you browse' : ''}
        </p>
        <div
          role="progressbar"
          aria-label="Overall upload progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={overall}
          className="h-1.5 overflow-hidden rounded bg-border"
        >
          <div className="h-full bg-brand transition-[width]" style={{ width: `${overall}%` }} />
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-text-muted">
          <span>{items.filter((item) => item.status === 'done').length} done</span>
          {active > 0 ? <span>{active} uploading</span> : null}
          {conflicts > 0 ? <span className="text-[#8a5a00]">{conflicts} needs a decision</span> : null}
          {skipped > 0 ? <span className="text-[#8a5a00]">{skipped} skipped</span> : null}
          {failed > 0 ? <span className="text-danger">{failed} failed</span> : null}
        </div>
      </div>

      <ul className="flex-1 overflow-y-auto">
        {items.map((item) => (
          <li
            key={item.id}
            data-testid="upload-row"
            className="flex flex-col gap-1 border-b border-border px-4 py-2.5"
          >
            <div className="flex items-center gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate" title={item.relativePath}>
                {item.name}
              </span>
              <span data-testid="upload-status" className={cn('shrink-0 text-xs', STATUS_CLASS[item.status])}>
                {statusLabel(item)}
              </span>
              {item.status === 'waiting' || item.status === 'uploading' ? (
                <button
                  type="button"
                  aria-label={`Cancel ${item.name}`}
                  onClick={() => cancelUpload(item.id)}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {item.status === 'uploading' ? (
              <div className="h-[3px] overflow-hidden rounded bg-border">
                <div className="h-full bg-brand" style={{ width: `${Math.round(item.progress * 100)}%` }} />
              </div>
            ) : null}
            {item.reason ? (
              <span className={cn('text-[11px]', STATUS_CLASS[item.status])}>{item.reason}</span>
            ) : null}
          </li>
        ))}
      </ul>

      {active === 0 ? (
        <div className="border-t border-border px-4 py-2">
          <button
            type="button"
            onClick={clearFinishedUploads}
            className="h-8 rounded-md px-2 text-xs text-text-muted hover:bg-selection hover:text-text"
          >
            Clear finished
          </button>
        </div>
      ) : null}
    </aside>
  );
}
