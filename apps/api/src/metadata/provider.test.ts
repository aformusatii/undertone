import { describe, expect, it, vi } from 'vitest';
import { createAiClient } from './ai-client.ts';
import { createMusicBrainzProvider, mapMusicBrainzRecording } from './musicbrainz.ts';
import {
  type MetadataProvider,
  mergeProviderFields,
  normalizeProposal,
  normalizeProposalFields,
  orderedProviders,
  ProviderError,
} from './provider.ts';

/**
 * Provider layer acceptance tests (US7, T101). Everything external is mocked:
 * no test ever reaches MusicBrainz or an AI service. The tests also pin the
 * "text metadata only" rule — no artwork is requested, mapped or stored.
 */

function fakeProvider(id: string): MetadataProvider {
  return {
    id,
    kind: 'metadata',
    lookup: async () => [{ field: 'artist', value: id }],
    test: async () => ({ ok: true, message: null }),
  };
}

function musicBrainzRecording() {
  return {
    title: 'Chișinău Rain',
    'artist-credit': [{ name: 'Ana Câmpeanu', artist: { name: 'Ana Câmpeanu' } }],
    releases: [
      {
        title: 'Late Night',
        date: '1994-05-01',
        'artist-credit': [{ name: 'Various Artists' }],
        media: [{ position: 2, track: [{ number: '7' }] }],
      },
    ],
    tags: [{ name: 'jazz' }],
  };
}

describe('provider registry', () => {
  it('keeps configured order and drops disabled or unknown providers', () => {
    const providers = [fakeProvider('musicbrainz'), fakeProvider('spotify')];
    const ordered = orderedProviders(providers, [
      { providerId: 'spotify', enabled: true, order: 0 },
      { providerId: 'musicbrainz', enabled: false, order: 1 },
      { providerId: 'acoustid', enabled: true, order: 2 },
    ]);
    expect(ordered.map((provider) => provider.id)).toEqual(['spotify']);
  });

  it('breaks equal order values by configuration order', () => {
    const ordered = orderedProviders(
      [fakeProvider('a'), fakeProvider('b')],
      [
        { providerId: 'b', enabled: true, order: 0 },
        { providerId: 'a', enabled: true, order: 0 },
      ],
    );
    expect(ordered.map((provider) => provider.id)).toEqual(['b', 'a']);
  });

  it('merges proposals field by field, first non-empty value wins', () => {
    expect(
      mergeProviderFields([
        [
          { field: 'artist', value: 'First' },
          { field: 'album', value: '' },
        ],
        [
          { field: 'artist', value: 'Second' },
          { field: 'album', value: 'Second Album' },
        ],
      ]),
    ).toEqual([
      { field: 'artist', value: 'First' },
      { field: 'album', value: 'Second Album' },
    ]);
  });
});

describe('proposal normalisation', () => {
  it('normalises text and numeric values and rejects empty numbers', () => {
    expect(normalizeProposal('artist', '  Ana   Câmpeanu ')).toBe('Ana Câmpeanu');
    expect(normalizeProposal('year', '1994-05-01')).toBe('1994');
    expect(normalizeProposal('trackNo', 'A7')).toBe('7');
    expect(normalizeProposal('trackNo', 'n/a')).toBeNull();
    expect(normalizeProposal('album', '   ')).toBeNull();
  });

  it('never accepts or stores an artwork field', () => {
    expect(
      normalizeProposalFields({ artist: 'Ana', artwork: 'https://cover', coverArt: 'x', picture: 'y' }),
    ).toEqual([{ field: 'artist', value: 'Ana' }]);
  });
});

describe('MusicBrainz mapping', () => {
  it('maps the first recording to text fields', () => {
    const fields = Object.fromEntries(
      mapMusicBrainzRecording(musicBrainzRecording()).map((entry) => [entry.field, entry.value]),
    );
    expect(fields).toMatchObject({
      title: 'Chișinău Rain',
      artist: 'Ana Câmpeanu',
      album: 'Late Night',
      albumArtist: 'Various Artists',
      trackNo: '7',
      discNo: '2',
      year: '1994',
      genre: 'jazz',
    });
    expect(Object.keys(fields)).not.toContain('artwork');
  });

  it('returns nothing for an empty or malformed recording', () => {
    expect(mapMusicBrainzRecording(null)).toEqual([]);
    expect(mapMusicBrainzRecording({ title: '   ' })).toEqual([]);
  });

  it('queries the JSON web service with a user agent and without artwork', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ recordings: [musicBrainzRecording()] })),
    );
    const provider = createMusicBrainzProvider({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      baseUrl: 'https://example.test/ws/2',
    });

    const fields = await provider.lookup({
      title: 'Chișinău Rain',
      artist: 'Ana Câmpeanu',
      album: null,
      fileName: 'Chișinău Rain.mp3',
      durationMs: 180_000,
    });

    expect(fields.map((field) => field.field)).toContain('artist');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('https://example.test/ws/2/recording');
    expect(url).toContain('fmt=json');
    expect(decodeURIComponent(url)).toContain('recording:"Chișinău Rain"');
    expect(url.toLowerCase()).not.toContain('cover');
    expect(url.toLowerCase()).not.toContain('artwork');
    expect((init.headers as Record<string, string>)['User-Agent']).toContain('Undertone');
  });

  it('reports a provider failure instead of returning partial values', async () => {
    const provider = createMusicBrainzProvider({
      fetchImpl: (async () => new Response('nope', { status: 503 })) as unknown as typeof fetch,
    });
    await expect(
      provider.lookup({ title: 'Song', artist: null, album: null, fileName: 'Song.mp3', durationMs: 1 }),
    ).rejects.toBeInstanceOf(ProviderError);
  });
});

describe('AI client', () => {
  const config = { baseUrl: 'https://ai.example.test/v1', model: 'test-model', apiKey: 'secret-key' };

  function aiResponse(content: string) {
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  it('sends the hint and model, then returns proposals with the explanation', async () => {
    const fetchImpl = vi.fn(async () =>
      aiResponse(
        JSON.stringify({
          fields: { title: 'Song (Live)', artist: 'Ana Câmpeanu', year: 1994, artwork: 'ignored' },
          explanation: 'The hint points at the 1994 Paris concert.',
        }),
      ),
    );
    const client = createAiClient(config, { fetchImpl: fetchImpl as unknown as typeof fetch });

    const answer = await client.propose(
      { title: 'Song', artist: null, album: null, fileName: 'Song.mp3', durationMs: 200_000 },
      'live version from the 1994 Paris concert',
    );

    expect(answer.explanation).toContain('1994 Paris concert');
    expect(answer.fields).toEqual([
      { field: 'title', value: 'Song (Live)' },
      { field: 'artist', value: 'Ana Câmpeanu' },
      { field: 'year', value: '1994' },
    ]);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://ai.example.test/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-key');
    const body = JSON.parse(String(init.body)) as { model: string; messages: { content: string }[] };
    expect(body.model).toBe('test-model');
    expect(body.messages.map((message) => message.content).join('\n')).toContain('1994 Paris concert');
    expect(body.messages.map((message) => message.content).join('\n')).toContain('Never include artwork');
  });

  it('accepts a fenced JSON answer and reports unreadable answers as failures', async () => {
    const fenced = createAiClient(config, {
      fetchImpl: (async () =>
        aiResponse(
          '```json\n{"fields":{"artist":"Ana"},"explanation":"Matched the voice."}\n```',
        )) as unknown as typeof fetch,
    });
    await expect(
      fenced.propose({ title: 'Song', artist: null, album: null, fileName: 'Song.mp3', durationMs: 1 }),
    ).resolves.toMatchObject({ fields: [{ field: 'artist', value: 'Ana' }] });

    const broken = createAiClient(config, {
      fetchImpl: (async () => aiResponse('not json')) as unknown as typeof fetch,
    });
    await expect(
      broken.propose({ title: 'Song', artist: null, album: null, fileName: 'Song.mp3', durationMs: 1 }),
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it('is not configured unless base URL, model and key are all present', () => {
    expect(createAiClient({ ...config, apiKey: null }).isConfigured()).toBe(false);
    expect(createAiClient({ ...config, model: '' }).isConfigured()).toBe(false);
    expect(createAiClient({ ...config, baseUrl: null }).isConfigured()).toBe(false);
    expect(createAiClient(config).isConfigured()).toBe(true);
  });
});
