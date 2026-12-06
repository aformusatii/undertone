import { describe, expect, it } from 'vitest';
import { createIcyMetadataParser, createIcyStreamFilter, extractStreamTitle } from './icy.ts';

/**
 * ICY "now playing" parsing (US8#5, FR-083). The audio data itself is opaque;
 * the parser only counts `metaint` audio bytes, then reads the length-prefixed
 * metadata block that Icecast/Shoutcast insert into the same byte stream.
 *
 * The relay gets `icy-metaint` from the upstream response headers (fetch never
 * puts response headers in the body), so the parser is constructed with it.
 */

const encoder = new TextEncoder();

function metadataBlock(title: string): Uint8Array {
  const text = `StreamTitle='${title}';`;
  const padded = Math.ceil(text.length / 16) * 16;
  const block = new Uint8Array(1 + padded);
  block[0] = padded / 16;
  block.set(encoder.encode(text), 1);
  return block;
}

function audioBytes(count: number): Uint8Array {
  return new Uint8Array(count).fill(0x55);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

describe('extractStreamTitle', () => {
  it('reads the quoted title and unescapes apostrophes', () => {
    expect(extractStreamTitle("StreamTitle='Autumn Leaves';")).toBe('Autumn Leaves');
    expect(extractStreamTitle("StreamTitle='Don\\'t Stop';")).toBe("Don't Stop");
  });

  it('returns null when the block has no title or an empty one', () => {
    expect(extractStreamTitle('')).toBeNull();
    expect(extractStreamTitle("StreamTitle='';")).toBeNull();
    expect(extractStreamTitle('StreamUrl="http://example.test";')).toBeNull();
  });
});

describe('createIcyMetadataParser', () => {
  it('reads a title from one complete metaint block', () => {
    const parser = createIcyMetadataParser(8);
    const title = parser.push(concat(audioBytes(8), metadataBlock('Song One')));
    expect(title).toBe('Song One');
  });

  it('is not confused by chunk boundaries anywhere in the stream', () => {
    const parser = createIcyMetadataParser(16);
    const stream = concat(
      audioBytes(16),
      metadataBlock('First Song'),
      audioBytes(16),
      metadataBlock('Second Song'),
    );

    let last: string | null = null;
    // One byte at a time is the worst case a TCP/HTTP chunking layer can produce.
    for (const byte of stream) {
      const title = parser.push(new Uint8Array([byte]));
      if (title !== null) last = title;
    }
    expect(last).toBe('Second Song');
  });

  it('reports a changed title and ignores empty metadata blocks', () => {
    const parser = createIcyMetadataParser(4);
    // Zero-length metadata means "no change": four audio bytes, then 0x00.
    expect(parser.push(concat(audioBytes(4), new Uint8Array([0])))).toBeNull();
    expect(parser.push(concat(audioBytes(4), metadataBlock('A')))).toBe('A');
    expect(parser.push(concat(audioBytes(4), metadataBlock('B')))).toBe('B');
  });

  it('returns null forever when the stream has no icy-metaint', () => {
    const parser = createIcyMetadataParser(null);
    expect(parser.push(concat(audioBytes(64), metadataBlock('Nope')))).toBeNull();
    expect(parser.push(audioBytes(100))).toBeNull();
  });
});

describe('createIcyStreamFilter', () => {
  it('passes audio through and strips the metadata blocks', () => {
    const filter = createIcyStreamFilter(6);
    const first = filter.push(concat(audioBytes(6), metadataBlock('Song A')));
    expect(Array.from(first.audio)).toEqual(Array.from(audioBytes(6)));
    expect(first.title).toBe('Song A');

    const second = filter.push(audioBytes(3));
    expect(Array.from(second.audio)).toEqual(Array.from(audioBytes(3)));
    expect(second.title).toBeNull();
  });

  it('returns the chunk untouched when the stream has no metadata', () => {
    const filter = createIcyStreamFilter(null);
    const chunk = audioBytes(32);
    const result = filter.push(chunk);
    expect(result.audio).toBe(chunk);
    expect(result.title).toBeNull();
  });
});
