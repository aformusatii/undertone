import {
  type FieldProposalValue,
  type LookupInput,
  type MetadataProvider,
  normalizeProposal,
  ProviderError,
  type ProviderTestResult,
} from './provider.ts';

/**
 * MusicBrainz provider (FR-073): the free/open provider that needs no account.
 * It speaks the public JSON web service, identifies itself with a user agent
 * and has a hard timeout. It maps a recording to text fields only — there is no
 * artwork URL in the request, the response mapping or the stored schema.
 */

export const DEFAULT_MUSICBRAINZ_BASE_URL = 'https://musicbrainz.org/ws/2';
const DEFAULT_USER_AGENT = 'Undertone/1.0 (self-hosted personal music player)';
const DEFAULT_TIMEOUT_MS = 8_000;

export type MusicBrainzOptions = {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  userAgent?: string;
  timeoutMs?: number;
};

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** `artist-credit` entries are `{ name, artist: { name } }`. */
function creditName(value: unknown): string | null {
  const entry = asRecord(value);
  if (!entry) return null;
  return asString(entry.name) ?? asString(asRecord(entry.artist)?.name);
}

function creditNames(value: unknown): string | null {
  const names = asArray(value)
    .map(creditName)
    .filter((name): name is string => name !== null);
  return names.length === 0 ? null : names.join(', ');
}

function firstRelease(recording: Json): Json | null {
  return (
    asArray(recording.releases)
      .map(asRecord)
      .find((release) => release !== null) ?? null
  );
}

function firstMedium(release: Json): Json | null {
  return (
    asArray(release.media)
      .map(asRecord)
      .find((medium) => medium !== null) ?? null
  );
}

/** Converts a MusicBrainz recording into proposals, dropping empty values. */
export function mapMusicBrainzRecording(recording: unknown): FieldProposalValue[] {
  const row = asRecord(recording);
  if (!row) return [];

  const release = firstRelease(row);
  const medium = release ? firstMedium(release) : null;
  const track = medium
    ? (asArray(medium.track)
        .map(asRecord)
        .find((entry) => entry !== null) ?? null)
    : null;
  const firstTag = asArray(row.tags)
    .map(asRecord)
    .map((tag) => (tag ? asString(tag.name) : null))
    .find((name) => name !== null);

  const raw: [Parameters<typeof normalizeProposal>[0], unknown][] = [
    ['title', row.title],
    ['artist', creditNames(row['artist-credit'])],
    ['album', release ? release.title : null],
    ['albumArtist', release ? creditNames(release['artist-credit']) : null],
    ['trackNo', track ? track.number : null],
    ['discNo', medium ? medium.position : null],
    ['year', release ? release.date : row['first-release-date']],
    ['genre', firstTag ?? null],
  ];

  const fields: FieldProposalValue[] = [];
  for (const [field, value] of raw) {
    const normalised = normalizeProposal(field, value);
    if (normalised !== null) fields.push({ field, value: normalised });
  }
  return fields;
}

function queryFor(input: LookupInput): string {
  const quote = (value: string) => value.replace(/"/g, ' ').trim();
  const parts = [`recording:"${quote(input.title)}"`];
  if (input.artist) parts.push(`artist:"${quote(input.artist)}"`);
  if (input.album) parts.push(`release:"${quote(input.album)}"`);
  return parts.join(' AND ');
}

export function createMusicBrainzProvider(options: MusicBrainzOptions = {}): MetadataProvider {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const baseUrl = (options.baseUrl ?? DEFAULT_MUSICBRAINZ_BASE_URL).replace(/\/+$/, '');
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  function request(query: string): Promise<Response> {
    const url = `${baseUrl}/recording?query=${encodeURIComponent(query)}&fmt=json&limit=1`;
    return fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  return {
    id: 'musicbrainz',
    kind: 'metadata',

    async lookup(input: LookupInput): Promise<FieldProposalValue[]> {
      if (input.title.trim() === '') return [];
      let response: Response;
      try {
        response = await request(queryFor(input));
      } catch {
        throw new ProviderError('MusicBrainz could not be reached. Check the connection and try again.');
      }
      if (!response.ok) {
        throw new ProviderError(`MusicBrainz returned an error (${response.status}).`);
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new ProviderError('MusicBrainz returned a response that could not be read.');
      }
      const recordings = asArray(asRecord(body)?.recordings);
      const first = recordings.map(asRecord).find((recording) => recording !== null);
      return first ? mapMusicBrainzRecording(first) : [];
    },

    async test(): Promise<ProviderTestResult> {
      try {
        const response = await request('recording:"test"');
        if (!response.ok) return { ok: false, message: `MusicBrainz returned ${response.status}.` };
        return { ok: true, message: 'Connected to MusicBrainz.' };
      } catch {
        return { ok: false, message: 'MusicBrainz could not be reached.' };
      }
    },
  };
}
