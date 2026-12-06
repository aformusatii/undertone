import { Button } from '@/components/ui/button.tsx';

/**
 * Playlist availability banner (US6 acceptance 7). It states how many entries
 * point at files that are gone and offers the one-action cleanup. Entries
 * recover on their own when the file returns, so this is never destructive to
 * the music folder.
 */
export function UnavailableEntries({
  count,
  busy,
  onRemove,
}: {
  count: number;
  busy: boolean;
  onRemove: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-[13px]">
      <span>
        {count} unavailable {count === 1 ? 'track is' : 'tracks are'} missing from the music folder. They
        recover automatically if the file returns.
      </span>
      <Button size="sm" variant="outline" disabled={busy} onClick={onRemove} className="ml-auto">
        Remove unavailable tracks ({count})
      </Button>
    </div>
  );
}
