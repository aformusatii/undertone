import type { Context } from 'hono';
import { stream } from 'hono/streaming';
import { AppError } from '../lib/errors.ts';
import { createIcyStreamFilter, type NowPlayingCache } from './icy.ts';

/**
 * Server-side radio relay (US8#7, FR-084).
 *
 * The browser always plays a same-origin `/api/radio/stations/:id/stream` URL.
 * The server fetches the real stream — plain HTTP is fine there — and pipes it
 * through unchanged. While piping it also reads the ICY metadata (when the
 * upstream provides `icy-metaint`) into the now-playing cache.
 *
 * Nothing is buffered: chunks are forwarded as they arrive, the upstream is
 * aborted when the client disconnects, and an unreachable upstream becomes 502.
 *
 * The connect timeout applies to *connecting only*. It used to be passed to
 * `fetch` as `AbortSignal.timeout(...)`, which stays attached to the response
 * body: a healthy station was aborted `connectTimeoutMs` (8 s) after it started
 * and the relay ended the response cleanly, so the browser stopped a couple of
 * minutes later when its buffer ran out. The timer is now cleared as soon as
 * the upstream has answered; only the client-disconnect signal survives.
 */

export type RelaySource = {
  /** Direct stream URL to fetch (saved station or directory preview). */
  url: string;
  /** Station id used for the now-playing cache; null for an unsaved preview. */
  stationId: number | null;
};

export type RelayDeps = {
  nowPlaying: NowPlayingCache;
  fetchImpl?: typeof fetch | undefined;
  connectTimeoutMs?: number | undefined;
};

const USER_AGENT = 'Undertone/1.0 (+self-hosted music player)';
const DEFAULT_CONNECT_TIMEOUT_MS = 8_000;

export async function relayStream(context: Context, source: RelaySource, deps: RelayDeps): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const onClientAbort = () => controller.abort();
  context.req.raw.signal.addEventListener('abort', onClientAbort);

  // Connect-only deadline. It aborts the whole fetch, so it must be cleared as
  // soon as the headers arrive — otherwise it kills the body mid-stream.
  let connectTimedOut = false;
  const connectTimer = setTimeout(() => {
    connectTimedOut = true;
    controller.abort();
  }, deps.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS);
  connectTimer.unref?.();

  let upstream: Response;
  try {
    upstream = await fetchImpl(source.url, {
      redirect: 'follow',
      // Ask Icecast/Shoutcast for the now-playing metadata.
      headers: { 'Icy-MetaData': '1', 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
  } catch {
    context.req.raw.signal.removeEventListener('abort', onClientAbort);
    throw new AppError(
      502,
      'SERVICE_UNAVAILABLE',
      connectTimedOut ? 'The station did not respond in time.' : 'The station could not be reached.',
    );
  } finally {
    clearTimeout(connectTimer);
  }

  if (!upstream.ok || upstream.body === null) {
    await upstream.body?.cancel().catch(() => undefined);
    context.req.raw.signal.removeEventListener('abort', onClientAbort);
    throw new AppError(502, 'SERVICE_UNAVAILABLE', 'The station could not be reached.');
  }

  const contentType = upstream.headers.get('content-type') ?? 'audio/mpeg';
  const metaintHeader = upstream.headers.get('icy-metaint');
  const metaint = metaintHeader === null ? null : Number.parseInt(metaintHeader, 10);
  const icyName = upstream.headers.get('icy-name');

  context.header('Content-Type', contentType);
  context.header('Cache-Control', 'no-store');
  context.header('Accept-Ranges', 'none');
  if (icyName !== null) context.header('icy-name', icyName);

  return stream(context, async (output) => {
    const reader = upstream.body?.getReader();
    if (!reader) return;
    const filter = createIcyStreamFilter(metaint !== null && Number.isFinite(metaint) ? metaint : null);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const audio = filter.push(value);
        if (audio.title !== null && source.stationId !== null) {
          deps.nowPlaying.set(source.stationId, audio.title);
        }
        // Audio only: the metadata was consumed server-side, so every browser
        // can decode the stream and the now-playing title stays in sync.
        if (audio.audio.length > 0) await output.write(audio.audio);
      }
    } catch {
      // Client disconnected or upstream died mid-stream: stop quietly.
    } finally {
      controller.abort();
      await reader.cancel().catch(() => undefined);
      context.req.raw.signal.removeEventListener('abort', onClientAbort);
    }
  });
}
