import { readFileSync, statSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTempMusicDir, type FixtureName, type TempMusicDir } from '../test-support/music-dir.ts';
import {
  AUDIO_EXTENSIONS,
  AUDIO_MIME_TYPES,
  audioExtensionOf,
  fallbackTags,
  isSupportedAudioFile,
  readTrackTags,
  TagReadError,
} from './tag-reader.ts';

const FORMATS: { ext: 'mp3' | 'm4a' | 'flac' | 'ogg' | 'opus' | 'wav'; fixture: FixtureName }[] = [
  { ext: 'mp3', fixture: 'tagged.mp3' },
  { ext: 'm4a', fixture: 'tagged.m4a' },
  { ext: 'flac', fixture: 'tagged.flac' },
  { ext: 'ogg', fixture: 'tagged.ogg' },
  { ext: 'opus', fixture: 'tagged.opus' },
  { ext: 'wav', fixture: 'tagged.wav' },
];

let music: TempMusicDir;

beforeEach(() => {
  music = createTempMusicDir();
});

afterEach(() => {
  music.cleanup();
});

describe('supported formats', () => {
  it('recognises the six required formats plus raw AAC, case-insensitively', () => {
    expect(AUDIO_EXTENSIONS).toEqual(['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav']);
    expect(audioExtensionOf('Song.MP3')).toBe('mp3');
    expect(audioExtensionOf('song.Flac')).toBe('flac');
    expect(isSupportedAudioFile('notes.txt')).toBe(false);
    expect(isSupportedAudioFile('cover.jpg')).toBe(false);
    expect(isSupportedAudioFile('.mp3')).toBe(false);
  });

  it('maps every extension to a playable Content-Type', () => {
    for (const ext of AUDIO_EXTENSIONS) {
      expect(AUDIO_MIME_TYPES[ext]).toMatch(/^audio\//);
    }
  });
});

describe('readTrackTags', () => {
  it.each(FORMATS)('reads tags and technical properties from $ext', async ({ ext, fixture }) => {
    const file = music.copyFixture(fixture, `song.${ext}`);
    const tags = await readTrackTags(file);

    expect(tags.format).toBe(ext);
    expect(tags.tagTitle).toBe('Undertone Test Tone');
    expect(tags.tagArtist).toBe('Fixture Artist');
    expect(tags.tagAlbum).toBe('Fixture Album');
    expect(tags.tagTrackNo).toBe('3');
    // WAV carries RIFF EXIF tags, which do not include a disc number or composer.
    expect(tags.tagDiscNo).toBe(ext === 'wav' ? null : '1');
    expect(tags.tagYear).toBe('2020');
    expect(tags.tagGenre).toBe('Test');
    expect(tags.tagComposer).toBe(ext === 'wav' ? null : 'Fixture Composer');
    expect(tags.tagComment).toContain('never written by the app');
    expect(tags.durationMs).toBeGreaterThan(1000);
    expect(tags.sampleRate).toBeGreaterThan(0);
    expect(tags.bitrateKbps).toBeGreaterThan(0);
  });

  it('leaves every tag empty for an untagged file (title falls back later)', async () => {
    const file = music.copyFixture('untagged.mp3', 'untagged.mp3');
    const tags = await readTrackTags(file);
    expect(tags.tagTitle).toBeNull();
    expect(tags.tagArtist).toBeNull();
    expect(tags.tagAlbum).toBeNull();
    expect(tags.tagGenre).toBeNull();
    expect(tags.tagYear).toBeNull();
    expect(tags.durationMs).toBeGreaterThan(0);
  });

  it('never writes to the file it reads', async () => {
    const file = music.copyFixture('tagged.mp3', 'read-only.mp3');
    const before = statSync(file);
    const bytes = readFileSync(file);
    await readTrackTags(file);
    expect(statSync(file).mtimeMs).toBe(before.mtimeMs);
    expect(readFileSync(file).equals(bytes)).toBe(true);
  });

  it('reports unreadable or unsupported files instead of guessing', async () => {
    const text = music.writeFile('fake.mp3', 'this is not audio');
    await expect(readTrackTags(text)).rejects.toBeInstanceOf(TagReadError);
    const notes = music.writeFile('notes.txt', 'hello');
    await expect(readTrackTags(notes)).rejects.toBeInstanceOf(TagReadError);
  });
});

describe('fallbackTags', () => {
  it('keeps the format and filename when parsing fails', () => {
    expect(fallbackTags('Broken.mp3')).toMatchObject({ format: 'mp3', durationMs: 0, tagTitle: null });
  });
});
