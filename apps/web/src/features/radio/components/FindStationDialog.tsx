import type { RadioDirectoryEntry } from '@app/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { FieldError } from '@/components/ui/field.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { previewStation } from '@/player/live-mode.ts';
import { createStationRequest, directorySearchQueryOptions } from '../api/radio.queries.ts';
import { directoryInfo } from '../format.ts';

/**
 * "Find station" (US8#2, FR-080, ux.md §5): search the public directory by
 * name, genre/tag, country or language, preview a result through the player,
 * and add it with one action. The directory is only ever queried through the
 * server proxy and an outage simply shows an empty list.
 */
export function FindStationDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded?: () => void;
}) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [country, setCountry] = useState('');
  const [language, setLanguage] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filters = { q, tag, country, language };
  const search = useQuery(directorySearchQueryOptions(filters));
  const hasFilter = [q, tag, country, language].some((value) => value.trim() !== '');

  async function add(entry: RadioDirectoryEntry, key: string): Promise<void> {
    setAdding(key);
    setError(null);
    try {
      const station = await createStationRequest({
        name: entry.name,
        // The directory already resolved playlists; skip the extra check so
        // "Add" is genuinely one action.
        url: entry.url,
        check: false,
        ...(entry.directoryId === undefined ? {} : { directoryId: entry.directoryId }),
        ...(entry.country === null || entry.country === undefined ? {} : { country: entry.country }),
        ...(entry.genreTags === undefined ? {} : { genreTags: entry.genreTags }),
        ...(entry.codec === null || entry.codec === undefined ? {} : { codec: entry.codec }),
        ...(entry.bitrateKbps === null || entry.bitrateKbps === undefined
          ? {}
          : { bitrateKbps: entry.bitrateKbps }),
      });
      await queryClient.invalidateQueries({ queryKey: ['radio', 'stations'] });
      toast(`Added “${station.name}”.`);
      onAdded?.();
      onOpenChange(false);
    } catch (addError) {
      setError(addError instanceof ApiError ? addError.message : 'Could not add the station.');
    } finally {
      setAdding(null);
    }
  }

  const results = search.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="find-station-dialog" className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Find station</DialogTitle>
          <DialogDescription>
            Search a public directory by name, genre, country or language. Preview a result in the player bar,
            then add it to your list.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="directory-q">Search stations</Label>
            <Input
              id="directory-q"
              aria-label="Search stations"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="jazz, news, radio name…"
              autoFocus
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="directory-tag" className="text-xs text-text-muted">
                Genre / tag
              </Label>
              <Input
                id="directory-tag"
                aria-label="Genre or tag"
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                placeholder="jazz"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="directory-country" className="text-xs text-text-muted">
                Country
              </Label>
              <Input
                id="directory-country"
                aria-label="Country"
                value={country}
                onChange={(event) => setCountry(event.target.value)}
                placeholder="Netherlands"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="directory-language" className="text-xs text-text-muted">
                Language
              </Label>
              <Input
                id="directory-language"
                aria-label="Language"
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                placeholder="dutch"
              />
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-md border border-border">
            {!hasFilter ? (
              <p className="px-3 py-3 text-[13px] text-text-muted">
                Type a station name, genre, country or language to search.
              </p>
            ) : search.isFetching && results.length === 0 ? (
              <p className="px-3 py-3 text-[13px] text-text-muted">Searching…</p>
            ) : results.length === 0 ? (
              <p data-testid="directory-empty" className="px-3 py-3 text-[13px] text-text-muted">
                No stations found. The directory may be unreachable — you can still add a station by URL.
              </p>
            ) : (
              results.map((entry, index) => {
                const key = entry.directoryId ?? `${entry.name}-${index}`;
                return (
                  <div
                    key={key}
                    data-testid="directory-result"
                    className="flex items-center gap-2 border-b border-border px-2 py-2 last:border-0"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Preview ${entry.name}`}
                      onClick={() => previewStation(entry)}
                      className="size-8 shrink-0 rounded-full"
                    >
                      <Play className="size-3.5" aria-hidden="true" />
                    </Button>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{entry.name}</div>
                      <div className="truncate text-xs text-text-muted">{directoryInfo(entry)}</div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Add ${entry.name}`}
                      disabled={adding !== null}
                      onClick={() => void add(entry, key)}
                    >
                      Add
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          <FieldError>{error}</FieldError>
        </div>
      </DialogContent>
    </Dialog>
  );
}
