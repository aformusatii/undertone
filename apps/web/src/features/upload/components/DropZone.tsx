import { useEffect, useState } from 'react';
import { enqueueUploads, readDroppedFiles } from '@/features/upload/upload-manager.ts';

/**
 * OS-file drag and drop onto the window (FR-030, US4 acceptance 1). Internal
 * drags carry our own path type and are ignored here; only real files show the
 * drop zone. The overlay stops above the player bar (constitution VIII) and is
 * click-through, so dropping anywhere in the content works.
 */
export function useOsFileDrop(destination: string): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let depth = 0;
    for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'] as const) {
      window.addEventListener(event, handle as EventListener);
    }

    function carriesFiles(event: DragEvent): boolean {
      return Array.from(event.dataTransfer?.types ?? []).includes('Files');
    }

    function handle(event: DragEvent): void {
      if (!carriesFiles(event)) return;
      // Without preventDefault the browser navigates away to the dropped file.
      event.preventDefault();

      if (event.type === 'dragenter') {
        depth++;
        setActive(true);
        return;
      }
      if (event.type === 'dragover') {
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        return;
      }
      if (event.type === 'dragleave') {
        depth = Math.max(0, depth - 1);
        if (depth === 0) setActive(false);
        return;
      }

      depth = 0;
      setActive(false);
      if (!event.dataTransfer) return;
      const transfer = event.dataTransfer;
      void readDroppedFiles(transfer).then((files) => {
        enqueueUploads({ files, destination });
      });
    }

    return () => {
      for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'] as const) {
        window.removeEventListener(event, handle as EventListener);
      }
    };
  }, [destination]);

  return active;
}

export function DropZone({ active, destination }: { active: boolean; destination: string }) {
  if (!active) return null;
  const label = destination === '' ? 'the music folder' : `“${destination.split('/').pop()}”`;
  return (
    <div
      data-testid="drop-zone"
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-center"
      style={{ bottom: 'var(--ut-player-bar-offset)' }}
    >
      <div className="m-4 flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand bg-selection/85 p-8 text-brand">
        <strong className="text-[15px] font-semibold">Drop to upload into {label}</strong>
        <span className="text-[13px]">
          Files and folders · folder structure is kept · non-audio files are skipped
        </span>
      </div>
    </div>
  );
}

/** Drops OS files onto a specific folder row (US4 acceptance 1). */
export function isOsFileDrop(event: { dataTransfer: DataTransfer | null }): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

export async function uploadDroppedFiles(dataTransfer: DataTransfer, destination: string): Promise<void> {
  const files = await readDroppedFiles(dataTransfer);
  enqueueUploads({ files, destination });
}
