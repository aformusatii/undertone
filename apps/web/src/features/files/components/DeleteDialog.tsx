import type { BulkResult, DeletePreview } from '@app/shared';
import { useEffect, useState } from 'react';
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
import { deleteFiles, previewDelete } from '../file-operations.ts';

function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Delete confirmation (FR-024, acceptance 6): exact recursive counts, stated
 * as permanent and not undoable. Nothing is deleted before the owner confirms.
 */
export function DeleteDialog({
  paths,
  onClose,
  onDeleted,
}: {
  paths: string[] | null;
  onClose: () => void;
  onDeleted: (result: BulkResult) => void;
}) {
  const [counts, setCounts] = useState<DeletePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (paths === null) {
      setCounts(null);
      setError(null);
      return;
    }

    let active = true;
    setCounts(null);
    setError(null);
    previewDelete(paths)
      .then((preview) => {
        if (active) setCounts(preview);
      })
      .catch((previewError: unknown) => {
        if (active)
          setError(previewError instanceof Error ? previewError.message : 'Could not load the counts.');
      });
    return () => {
      active = false;
    };
  }, [paths]);

  const parts =
    counts === null
      ? []
      : [
          ...(counts.folders > 0 ? [countLabel(counts.folders, 'folder', 'folders')] : []),
          ...(counts.files > 0 ? [countLabel(counts.files, 'file', 'files')] : []),
        ];
  const title = counts === null ? 'Delete permanently?' : `Delete ${parts.join(' and ') || 'the selection'}?`;

  async function confirm() {
    if (paths === null) return;
    setBusy(true);
    try {
      const result = await deleteFiles(paths);
      const deleted = result.items.filter((item) => item.status === 'done').length;
      toast(`Deleted ${deleted} ${deleted === 1 ? 'item' : 'items'}.`);
      onDeleted(result);
      onClose();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete the selection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog open={paths !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {error ?? 'They are removed from disk and from the library. This cannot be undone.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy || counts === null}
            onClick={() => void confirm()}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
