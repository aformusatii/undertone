import { Upload } from 'lucide-react';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  enqueueUploads,
  filesFromInput,
  openUploadPanel,
  uploadStore,
} from '@/features/upload/upload-manager.ts';

/**
 * "Upload files" and "Upload folder" pickers (FR-030, US4 acceptance 2). They
 * live in the Files toolbar and in the phone top bar; both open the system
 * picker and upload into the folder currently being viewed. A folder picker
 * reports each file's `webkitRelativePath`, which the upload keeps intact.
 */
export function UploadButtons({ destination, compact = false }: { destination: string; compact?: boolean }) {
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const folderHintId = useId();
  const snapshot = useSyncExternalStore(
    uploadStore.subscribe,
    uploadStore.getSnapshot,
    uploadStore.getSnapshot,
  );
  const active = snapshot.items.filter(
    (item) => item.status === 'waiting' || item.status === 'uploading',
  ).length;

  // `webkitdirectory` is not a typed React prop; set it on the real element.
  useEffect(() => {
    folderInput.current?.setAttribute('webkitdirectory', '');
    folderInput.current?.setAttribute('directory', '');
  }, []);

  function choose(input: HTMLInputElement | null): void {
    input?.click();
  }

  function onPicked(input: HTMLInputElement): void {
    const files = filesFromInput(input);
    if (files.length > 0) enqueueUploads({ files, destination });
    // Allow picking the same file again later.
    input.value = '';
  }

  return (
    <div className="flex items-center gap-2">
      <input
        ref={filesInput}
        type="file"
        multiple
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.opus,.wav"
        className="hidden"
        data-testid={compact ? 'upload-files-input-compact' : 'upload-files-input'}
        onChange={(event) => onPicked(event.currentTarget)}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.opus,.wav"
        className="hidden"
        aria-describedby={folderHintId}
        data-testid={compact ? 'upload-folder-input-compact' : 'upload-folder-input'}
        onChange={(event) => onPicked(event.currentTarget)}
      />
      <span id={folderHintId} className="sr-only">
        Upload every audio file in the chosen folder, keeping its sub-folders.
      </span>

      {compact ? (
        <>
          <button
            type="button"
            aria-label="Upload files"
            onClick={() => choose(filesInput.current)}
            className="inline-flex size-9 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
          >
            <Upload className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Upload folder"
            onClick={() => choose(folderInput.current)}
            className="inline-flex size-9 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
          >
            <Upload className="size-5 rotate-180" aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <Button variant="outline" size="sm" onClick={() => choose(filesInput.current)}>
            Upload files
          </Button>
          <Button variant="outline" size="sm" onClick={() => choose(folderInput.current)}>
            Upload folder
          </Button>
          {snapshot.items.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={openUploadPanel}>
              Uploads ({active})
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
