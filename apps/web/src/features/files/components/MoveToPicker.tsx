import type { BulkResult, FolderTree } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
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
import { folderTreeQueryOptions } from '../api/files.queries.ts';
import { moveWithFeedback } from '../file-operations.ts';

type FlatFolder = { path: string; name: string; depth: number };

function flatten(node: FolderTree, depth: number, blocked: string[]): FlatFolder[] {
  const rows: FlatFolder[] = [];
  if (!blocked.some((item) => node.path === item || node.path.startsWith(`${item}/`))) {
    rows.push({ path: node.path, name: node.name, depth });
  }
  for (const child of node.children ?? []) {
    // Never offer a folder that is being moved, or anything inside it.
    if (blocked.some((item) => child.path === item || child.path.startsWith(`${item}/`))) continue;
    rows.push(...flatten(child, depth + 1, blocked));
  }
  return rows;
}

/**
 * "Move to…" picker (FR-021): one tree of real folders, keyboard accessible as
 * a radio group. Drag and drop onto a row or the folder tree does the same
 * thing without the dialog; phones and keyboard users get this equivalent.
 */
export function MoveToPicker({
  paths,
  onClose,
  onMoved,
}: {
  paths: string[] | null;
  onClose: () => void;
  onMoved: (result: BulkResult) => void;
}) {
  const { data, isPending } = useQuery({ ...folderTreeQueryOptions, enabled: paths !== null });
  const [destination, setDestination] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (paths !== null) {
      setDestination(null);
      setError(null);
    }
  }, [paths]);

  const folders = data ? flatten(data, 0, paths ?? []) : [];

  async function move() {
    if (paths === null || destination === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await moveWithFeedback(paths, destination);
      onMoved(result);
      onClose();
    } catch (moveError) {
      setError(moveError instanceof Error ? moveError.message : 'Could not move the selection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={paths !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move {paths?.length === 1 ? 'item' : `${paths?.length ?? 0} items`}</DialogTitle>
          <DialogDescription>Choose the destination folder.</DialogDescription>
        </DialogHeader>

        <div
          role="radiogroup"
          aria-label="Destination folder"
          className="max-h-72 overflow-y-auto rounded-md border border-border p-1"
        >
          {isPending ? <p className="p-2 text-[13px] text-text-muted">Loading folders…</p> : null}
          {folders.map((folder) => (
            <label
              key={folder.path}
              className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-selection"
              style={{ paddingLeft: `${8 + folder.depth * 14}px` }}
            >
              <input
                type="radio"
                name="move-destination"
                value={folder.path}
                checked={destination === folder.path}
                onChange={() => setDestination(folder.path)}
                className="size-4 accent-(--ut-accent)"
              />
              {folder.name}
            </label>
          ))}
        </div>
        <FieldError>{error}</FieldError>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void move()} disabled={busy || destination === null}>
            Move here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
