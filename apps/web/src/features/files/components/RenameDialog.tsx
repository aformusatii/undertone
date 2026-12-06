import { pathNameSchema } from '@app/shared';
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
import { baseName, renameFile } from '../file-operations.ts';
import { showUndoToast } from '../use-undo.ts';

export type RenameTarget = { path: string; name: string; isFolder: boolean };

/**
 * Rename dialog (acceptance 2). A file keeps its extension unless the owner
 * types a new one; the API enforces that, the hint explains it. Renames are
 * undoable for 8 seconds (ux.md §3).
 */
export function RenameDialog({
  target,
  onClose,
  onRenamed,
}: {
  target: RenameTarget | null;
  onClose: () => void;
  onRenamed: () => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (target) {
      setName(target.name);
      setError(null);
    }
  }, [target]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!target) return;
    const parsed = pathNameSchema.safeParse(name.trim());
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'That name cannot be used.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const outcome = await renameFile(target.path, parsed.data);
      if (!outcome) return; // the conflict question was cancelled
      if (!outcome.result.ok) {
        toast(outcome.result.message ?? 'The rename was skipped.');
        onClose();
        return;
      }

      onRenamed();
      onClose();
      const originalName = target.name;
      const finalPath = outcome.finalPath;
      showUndoToast(`Renamed to "${baseName(finalPath)}".`, async () => {
        await renameFile(finalPath, originalName);
      });
    } catch (submitError) {
      setError(submitError instanceof ApiError ? submitError.message : 'Could not rename the item.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename {target?.isFolder ? 'folder' : 'file'}</DialogTitle>
          <DialogDescription>
            {target?.isFolder
              ? 'The folder and everything inside it keeps its place in the library.'
              : 'The file keeps its extension unless you type a new one.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rename-name">New name</Label>
            <Input
              id="rename-name"
              aria-label="New name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
            <FieldError>{error}</FieldError>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Rename
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
