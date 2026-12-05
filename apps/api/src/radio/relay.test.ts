import { createServer, type Server } from 'node:http';
import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';
import { AppError } from '../lib/errors.ts';
import { createNowPlayingCache } from './icy.ts';
import { relayStream } from './relay.ts';

/**
 * US8 relay regression tests, against a real local socket.
 *
 * The bug: the connect timeout was handed to `fetch` as `AbortSignal.timeout`,
 * which stays attached to the response body. Every station was cut off exactly
 * `connectTimeoutMs` (8 s) after connecting and the relay ended the response
 * cleanly, so the player went quiet minutes later with no error. These tests
 * stream from a fake ICY server that outlives the (short, injected) connect
 * timeout and assert that every byte still arrives.
 *
 * No test touches a real station: the fake server listens on 127.0.0.1.
 */

const METAINT = 8;

const encoder = new TextEncoder();
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

function metadataBlock(title: string): Buffer {
  const text = `StreamTitle='${title}';`;
  const padded = Math.ceil(text.length / 16) * 16;
  const block = Buffer.alloc(1 + padded);
  block[0] = padded / 16;
  block.set(encoder.encode(text), 1);
  return block;
}

/** One ICY block: `METAINT` audio bytes, then the metadata block. */
function icyBlock(title: string): Buffer {
  return Buffer.concat([Buffer.alloc(METAINT, 0x55), metadataBlock(title)]);
}

type FakeIcyOptions = {
  /** Number of ICY blocks written after the response starts. */
  blocks: number;
  /** Delay between blocks, so the response outlives the connect timeout. */
  intervalMs: number;
  /** Skip the response headers entirely (simulates a station that hangs). */
  silent?: boolean;
};

async function startFakeIcy(options: FakeIcyOptions): Promise<{ url: string; done: Promise<void> }> {
  let finish: () => void = () => undefined;
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const server = createServer((request, response) => {
    if (options.silent === true) {
      request.on('close', finish);
      return;
    }

    response.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'icy-metaint': String(METAINT),
      'icy-name': 'Fake ICY Radio',
    });

    let sent = 0;
    const writeNext = () => {
      if (sent >= options.blocks) {
        response.end();
        finish();
        return;
      }
      sent += 1;
      response.write(icyBlock(`Song ${sent}`));
      setTimeout(writeNext, options.intervalMs);
    };
    // The first block is immediate; the rest trickle in, which is what a real
    // Icecast stream does after its initial burst.
    writeNext();

    response.on('close', finish);
  });
  servers.push(server);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  return { url: `http://127.0.0.1:${address.port}/live`, done };
}

function relayApp(url: string, options: { connectTimeoutMs: number }) {
  const nowPlaying = createNowPlayingCache();
  const app = new Hono();
  app.get('/stream', (c) =>
    relayStream(c, { url, stationId: 7 }, { nowPlaying, connectTimeoutMs: options.connectTimeoutMs }),
  );
  // Same mapping as the real app: an unreachable station is a 502.
  app.onError((error, c) => {
    if (error instanceof AppError) return c.json(error.toBody(), error.status);
    return c.text('error', 500);
  });
  return { app, nowPlaying };
}

async function readAll(response: Response): Promise<Uint8Array> {
  return new Uint8Array(await response.arrayBuffer());
}

describe('relay keeps streaming after the connect timeout', () => {
  it('delivers the whole stream when it runs far longer than the connect timeout', async () => {
    const blocks = 8;
    const intervalMs = 60;
    const fake = await startFakeIcy({ blocks, intervalMs });

    // 40 ms: a fraction of the stream, and shorter than the time to the second
    // block, so the old code had to cut it.
    const { app } = relayApp(fake.url, { connectTimeoutMs: 40 });

    const startedAt = Date.now();
    const response = await app.request('/stream');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('audio/mpeg');

    const audio = await readAll(response);
    const elapsed = Date.now() - startedAt;

    // Audio only: the metadata was consumed by the relay.
    expect(audio.length).toBe(blocks * METAINT);
    expect(elapsed).toBeGreaterThan(blocks * intervalMs * 0.7);
    await fake.done;
  }, 10_000);

  it('parses the ICY title after the connect timeout has passed', async () => {
    const blocks = 4;
    const fake = await startFakeIcy({ blocks, intervalMs: 50 });

    const { app, nowPlaying } = relayApp(fake.url, { connectTimeoutMs: 30 });
    const response = await app.request('/stream');
    await readAll(response);
    await fake.done;

    expect(nowPlaying.get(7)?.title).toBe(`Song ${blocks}`);
  }, 10_000);

  it('still gives up with 502 when the station never answers', async () => {
    const fake = await startFakeIcy({ blocks: 0, intervalMs: 10, silent: true });

    const { app } = relayApp(fake.url, { connectTimeoutMs: 50 });
    const startedAt = Date.now();
    const response = await app.request('/stream');

    expect(response.status).toBe(502);
    expect(Date.now() - startedAt).toBeLessThan(2_000);
    fake.done.then(() => undefined);
  }, 10_000);
});
