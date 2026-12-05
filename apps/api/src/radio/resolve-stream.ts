/**
 * Stream URL resolution (US8#3, FR-080).
 *
 * A station may be a direct stream or a `.m3u`, `.pls` or `.xspf` playlist.
 * Playlists are resolved server-side at add/check time: their first direct
 * stream is stored, so the browser never has to understand three formats and a
 * plain-HTTP stream can be played through the relay (US8#7).
 *
 * The parsers are hand-rolled and intentionally small: these formats are line/
 * tag based, playlists are read with a size limit, and only the first usable
 * stream matters.
 */

export type StreamCheck = {
  ok: boolean;
  resolvedUrl: string | null;
  message: string | null;
};

const PLAYLIST_LIMIT_BYTES = 64 * 1024;
const CHECK_TIMEOUT_MS = 8_000;
const USER_AGENT = 'Undertone/1.0 (+self-hosted music player)';

function absolute(candidate: string, baseUrl: string): string | null {
  const trimmed = candidate.trim();
  if (trimmed === '') return null;
  try {
    const url = new URL(trimmed, baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function parseM3u(content: string, baseUrl: string): string | null {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const url = absolute(line, baseUrl);
    if (url !== null) return url;
  }
  return null;
}

export function parsePls(content: string, baseUrl: string): string | null {
  const entries: Array<{ index: number; url: string }> = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const match = /^\s*File(\d+)\s*=\s*(.+?)\s*$/i.exec(rawLine);
    if (match === null || match[1] === undefined || match[2] === undefined) continue;
    const url = absolute(match[2], baseUrl);
    if (url !== null) entries.push({ index: Number(match[1]), url });
  }
  entries.sort((a, b) => a.index - b.index);
  return entries[0]?.url ?? null;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'");
}

export function parseXspf(content: string, baseUrl: string): string | null {
  const match = /<location[^>]*>([\s\S]*?)<\/location>/i.exec(content);
  if (match === null || match[1] === undefined) return null;
  return absolute(decodeXmlEntities(match[1]), baseUrl);
}

/** Picks the parser from the content type, then the URL extension, then m3u. */
export function parsePlaylist(content: string, baseUrl: string, contentType = ''): string | null {
  const type = contentType.toLowerCase();
  let pathname = '';
  try {
    pathname = new URL(baseUrl).pathname.toLowerCase();
  } catch {
    pathname = baseUrl.toLowerCase();
  }

  if (type.includes('scpls') || type.includes('pls') || pathname.endsWith('.pls')) {
    return parsePls(content, baseUrl);
  }
  if (type.includes('xspf') || pathname.endsWith('.xspf')) {
    return parseXspf(content, baseUrl);
  }
  return parseM3u(content, baseUrl);
}

function looksLikePlaylist(url: string, contentType: string): boolean {
  const type = contentType.toLowerCase();
  if (type.includes('mpegurl') || type.includes('scpls') || type.includes('xspf')) return true;
  if (type.includes('application/pls')) return true;
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return (
      pathname.endsWith('.m3u') ||
      pathname.endsWith('.m3u8') ||
      pathname.endsWith('.pls') ||
      pathname.endsWith('.xspf')
    );
  } catch {
    return false;
  }
}

/**
 * Reads a playlist body without ever buffering a live stream: the response is
 * aborted after the size limit, and only the first direct URL is used.
 */
async function readPlaylist(response: Response, url: string): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    while (bytes < PLAYLIST_LIMIT_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      text += decoder.decode(value, { stream: true });
      const lastNewline = text.lastIndexOf('\n');
      const parsed =
        lastNewline === -1
          ? null
          : parsePlaylist(text.slice(0, lastNewline), url, response.headers.get('content-type') ?? '');
      // A complete line is enough; do not wait for a playlist that never ends.
      if (parsed !== null) {
        await reader.cancel().catch(() => undefined);
        return parsed;
      }
    }
    text += decoder.decode();
    return parsePlaylist(text, url, response.headers.get('content-type') ?? '');
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Tests a stream URL exactly as "Test stream" and station creation do. */
export async function checkStreamUrl(input: string, fetchImpl: typeof fetch = fetch): Promise<StreamCheck> {
  try {
    new URL(input);
  } catch {
    return { ok: false, resolvedUrl: null, message: 'Enter an http:// or https:// stream URL.' };
  }

  const signal = AbortSignal.timeout(CHECK_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(input, {
      redirect: 'follow',
      headers: {
        // Ask Icecast/Shoutcast for metadata; ignored by ordinary servers.
        'Icy-MetaData': '1',
        'User-Agent': USER_AGENT,
        Accept:
          'audio/*, application/vnd.apple.mpegurl, audio/x-mpegurl, audio/x-scpls, application/xspf+xml, */*',
      },
      signal,
    });
  } catch {
    return {
      ok: false,
      resolvedUrl: null,
      message: 'Could not reach the stream. Check the URL or your connection.',
    };
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return {
      ok: false,
      resolvedUrl: null,
      message: `The stream answered ${response.status}.`,
    };
  }

  if (looksLikePlaylist(input, contentType)) {
    const resolved = await readPlaylist(response, input);
    if (resolved === null) {
      return {
        ok: false,
        resolvedUrl: null,
        message: 'The playlist contains no stream URL the app can play.',
      };
    }
    return { ok: true, resolvedUrl: resolved, message: null };
  }

  // A direct stream never ends: cancel the body instead of reading it.
  await response.body?.cancel().catch(() => undefined);
  return { ok: true, resolvedUrl: input, message: null };
}
