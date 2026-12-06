import { describe, expect, it } from 'vitest';
import { searchRadioBrowser } from './radio-browser.ts';

/**
 * Radio Browser directory client (US8#2, FR-080). The public directory is only
 * ever reached from the server, through an injectable fetch, so tests never
 * touch the internet and a self-hosted mirror can be configured.
 */

describe('searchRadioBrowser', () => {
  it('forwards the search filters and maps results to directory entries', async () => {
    let requested: URL | null = null;
    const fetchImpl = (async (input: string | URL | Request) => {
      requested = new URL(String(input));
      return new Response(
        JSON.stringify([
          {
            stationuuid: 'uuid-jazz',
            name: 'Jazz Café',
            url: 'http://radio.test/jazz',
            url_resolved: 'https://radio.test/jazz-resolved',
            country: 'Italy',
            tags: 'jazz, smooth jazz',
            codec: 'AAC',
            bitrate: 128,
          },
          { stationuuid: 'broken', name: '', url: 'http://radio.test/nope' },
          { stationuuid: 'ftp', name: 'Not HTTP', url: 'ftp://radio.test/x' },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const results = await searchRadioBrowser(
      { q: 'jazz', tag: 'smooth', country: 'Italy', language: 'italian', limit: 10 },
      { baseUrl: 'http://directory.test/', fetchImpl },
    );

    expect(requested).not.toBeNull();
    const url = requested as unknown as URL;
    expect(url.pathname).toBe('/json/stations/search');
    expect(url.searchParams.get('name')).toBe('jazz');
    expect(url.searchParams.get('tag')).toBe('smooth');
    expect(url.searchParams.get('country')).toBe('Italy');
    expect(url.searchParams.get('language')).toBe('italian');
    expect(url.searchParams.get('limit')).toBe('10');

    expect(results).toHaveLength(1);
    expect(results[0]).toEqual({
      directoryId: 'uuid-jazz',
      name: 'Jazz Café',
      url: 'https://radio.test/jazz-resolved',
      country: 'Italy',
      genreTags: ['jazz', 'smooth jazz'],
      codec: 'AAC',
      bitrateKbps: 128,
    });
  });

  it('returns an empty list when the directory fails', async () => {
    const fetchImpl = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    await expect(
      searchRadioBrowser({ q: 'jazz', limit: 50 }, { baseUrl: 'http://directory.test', fetchImpl }),
    ).resolves.toEqual([]);
  });

  it('returns an empty list for a non-2xx directory answer', async () => {
    const fetchImpl = (async () => new Response('nope', { status: 500 })) as typeof fetch;
    await expect(
      searchRadioBrowser({ q: 'jazz', limit: 50 }, { baseUrl: 'http://directory.test', fetchImpl }),
    ).resolves.toEqual([]);
  });
});
