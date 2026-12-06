import { describe, expect, it } from 'vitest';
import { checkStreamUrl, parsePlaylist } from './resolve-stream.ts';

/**
 * Stream URL resolution (US8#3, FR-080): a station may be a direct stream or a
 * .m3u/.pls/.xspf playlist. Playlists are resolved server-side to their first
 * direct stream at add/check time, and relative entries resolve against the
 * playlist URL. Everything external is mocked.
 */

function textResponse(body: string, contentType: string): Response {
  return new Response(body, { status: 200, headers: { 'Content-Type': contentType } });
}

describe('parsePlaylist', () => {
  it('reads the first stream from an m3u playlist, resolving relative URLs', () => {
    const content = '#EXTM3U\n#EXTINF:-1,Jazz\n/stream/a.mp3\nhttp://other.test/b.mp3\n';
    expect(parsePlaylist(content, 'http://radio.test/lists/jazz.m3u', 'audio/x-mpegurl')).toBe(
      'http://radio.test/stream/a.mp3',
    );
    expect(parsePlaylist('#EXTM3U\n../audio/live.mp3\n', 'http://radio.test/lists/a.m3u')).toBe(
      'http://radio.test/audio/live.mp3',
    );
  });

  it('reads File1 from a pls playlist regardless of key order', () => {
    const content =
      '[playlist]\nNumberOfEntries=2\nFile2=http://radio.test/two\nFile1=http://radio.test/one\n';
    expect(parsePlaylist(content, 'http://radio.test/list.pls', 'audio/x-scpls')).toBe(
      'http://radio.test/one',
    );
  });

  it('decodes entities in an xspf <location>', () => {
    const content =
      '<?xml version="1.0"?><playlist><trackList><track><location>http://radio.test/a?x=1&amp;y=2</location></track></trackList></playlist>';
    expect(parsePlaylist(content, 'http://radio.test/list.xspf', 'application/xspf+xml')).toBe(
      'http://radio.test/a?x=1&y=2',
    );
  });

  it('returns null for a playlist with no usable entry', () => {
    expect(parsePlaylist('#EXTM3U\n# only comments\n', 'http://radio.test/a.m3u')).toBeNull();
    expect(parsePlaylist('', 'http://radio.test/a.m3u')).toBeNull();
  });
});

describe('checkStreamUrl', () => {
  it('resolves a playlist URL to its first direct stream', async () => {
    const requested: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      requested.push(String(input));
      return textResponse('#EXTM3U\nhttp://radio.test/live.mp3\n', 'audio/x-mpegurl');
    }) as typeof fetch;

    const result = await checkStreamUrl('http://radio.test/list.m3u', fetchImpl);
    expect(result).toEqual({ ok: true, resolvedUrl: 'http://radio.test/live.mp3', message: null });
    expect(requested).toEqual(['http://radio.test/list.m3u']);
  });

  it('accepts a direct stream and does not consume the endless body', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull() {
        // A live stream never ends; cancelling the body is how we stop reading.
      },
      cancel() {
        cancelled = true;
      },
    });
    const fetchImpl = (async () =>
      new Response(body, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } })) as typeof fetch;

    const result = await checkStreamUrl('http://radio.test/live', fetchImpl);
    expect(result).toEqual({ ok: true, resolvedUrl: 'http://radio.test/live', message: null });
    expect(cancelled).toBe(true);
  });

  it('reports an unreachable stream instead of throwing', async () => {
    const fetchImpl = (async () => {
      throw new Error('ECONNREFUSED');
    }) as typeof fetch;

    const result = await checkStreamUrl('http://radio.test/live', fetchImpl);
    expect(result.ok).toBe(false);
    expect(result.resolvedUrl).toBeNull();
    expect(result.message).toMatch(/could not reach|reach/i);
  });

  it('reports a non-2xx answer and an empty playlist', async () => {
    const failure = (async () => new Response('gone', { status: 503 })) as typeof fetch;
    expect((await checkStreamUrl('http://radio.test/live', failure)).ok).toBe(false);

    const empty = (async () => textResponse('#EXTM3U\n', 'audio/x-mpegurl')) as typeof fetch;
    const emptyResult = await checkStreamUrl('http://radio.test/list.m3u', empty);
    expect(emptyResult.ok).toBe(false);
    expect(emptyResult.message).toMatch(/playlist/i);
  });
});
