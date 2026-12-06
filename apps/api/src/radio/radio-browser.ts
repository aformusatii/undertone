import type { RadioDirectoryEntry } from '@app/shared';

/**
 * Radio Browser client (US8#2, FR-080). The public directory is reached from
 * the server only, so the browser is never exposed to a third party and a
 * self-hosted mirror (or a test mock) can be configured.
 *
 * A directory outage is not an error for the owner: the search simply returns
 * no results and "Add by URL" still works (spec.md assumption).
 */

export const DEFAULT_RADIO_BROWSER_BASE = 'https://de1.api.radio-browser.info';
const SEARCH_TIMEOUT_MS = 8_000;
const USER_AGENT = 'Undertone/1.0 (+self-hosted music player)';

export type RadioBrowserQuery = {
  q?: string | undefined;
  tag?: string | undefined;
  country?: string | undefined;
  language?: string | undefined;
  limit?: number | undefined;
};

export type RadioBrowserDeps = {
  baseUrl?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
};

type DirectoryRow = {
  stationuuid?: unknown;
  name?: unknown;
  url?: unknown;
  url_resolved?: unknown;
  country?: unknown;
  tags?: unknown;
  codec?: unknown;
  bitrate?: unknown;
};

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function httpUrl(value: unknown): string | null {
  const candidate = text(value);
  if (candidate === null) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function directoryEntry(row: DirectoryRow): RadioDirectoryEntry | null {
  const name = text(row.name);
  // Prefer the resolved URL: Radio Browser already followed the playlist.
  const url = httpUrl(row.url_resolved) ?? httpUrl(row.url);
  if (name === null || url === null) return null;

  const tags = text(row.tags);
  const bitrate = typeof row.bitrate === 'number' && Number.isFinite(row.bitrate) ? row.bitrate : null;

  return {
    directoryId: text(row.stationuuid) ?? undefined,
    name,
    url,
    country: text(row.country),
    genreTags:
      tags === null
        ? []
        : tags
            .split(',')
            .map((tag) => tag.trim())
            .filter((tag) => tag !== ''),
    codec: text(row.codec),
    bitrateKbps: bitrate !== null && bitrate > 0 ? Math.round(bitrate) : null,
  };
}

export async function searchRadioBrowser(
  query: RadioBrowserQuery,
  deps: RadioBrowserDeps = {},
): Promise<RadioDirectoryEntry[]> {
  const base = (deps.baseUrl ?? DEFAULT_RADIO_BROWSER_BASE).replace(/\/+$/, '');
  const url = new URL(`${base}/json/stations/search`);
  url.searchParams.set('hidebroken', 'true');
  url.searchParams.set('order', 'clickcount');
  url.searchParams.set('reverse', 'true');
  url.searchParams.set('limit', String(query.limit ?? 50));
  if (query.q !== undefined && query.q.trim() !== '') url.searchParams.set('name', query.q.trim());
  if (query.tag !== undefined && query.tag.trim() !== '') url.searchParams.set('tag', query.tag.trim());
  if (query.country !== undefined && query.country.trim() !== '') {
    url.searchParams.set('country', query.country.trim());
  }
  if (query.language !== undefined && query.language.trim() !== '') {
    url.searchParams.set('language', query.language.trim());
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(url.toString(), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(deps.timeoutMs ?? SEARCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return [];
    }
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return [];
    return body
      .map((row) => directoryEntry(row as DirectoryRow))
      .filter((entry): entry is RadioDirectoryEntry => entry !== null);
  } catch {
    return [];
  }
}
