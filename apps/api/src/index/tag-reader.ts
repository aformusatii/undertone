import path from 'node:path';
import { parseFile } from 'music-metadata';

/**
 * Reads tags and technical properties with `music-metadata`. Read-only by
 * design: the application must never write a tag or touch audio bytes
 * (constitution I). Artwork is never requested or returned (constitution II).
 */

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav'] as const;
export type AudioExtension = (typeof AUDIO_EXTENSIONS)[number];

export const AUDIO_MIME_TYPES: Record<AudioExtension, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
};

export function audioExtensionOf(fileName: string): AudioExtension | null {
  const extension = path.extname(fileName).toLowerCase().replace(/^\./, '');
  return (AUDIO_EXTENSIONS as readonly string[]).includes(extension) ? (extension as AudioExtension) : null;
}

export function isSupportedAudioFile(fileName: string): boolean {
  return audioExtensionOf(fileName) !== null;
}

/** Raw tag values, kept as text exactly as the file reports them. */
export type TrackTags = {
  tagTitle: string | null;
  tagArtist: string | null;
  tagAlbum: string | null;
  tagAlbumArtist: string | null;
  tagTrackNo: string | null;
  tagDiscNo: string | null;
  tagYear: string | null;
  tagGenre: string | null;
  tagComposer: string | null;
  tagComment: string | null;
  durationMs: number;
  format: AudioExtension;
  bitrateKbps: number | null;
  sampleRate: number | null;
};

export class TagReadError extends Error {
  readonly filePath: string;

  constructor(filePath: string, message: string) {
    super(message);
    this.name = 'TagReadError';
    this.filePath = filePath;
  }
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function integer(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return String(Math.trunc(value));
}

/** What the scanner stores when a file cannot be parsed: filename, no tags. */
export function fallbackTags(fileName: string): TrackTags {
  return {
    tagTitle: null,
    tagArtist: null,
    tagAlbum: null,
    tagAlbumArtist: null,
    tagTrackNo: null,
    tagDiscNo: null,
    tagYear: null,
    tagGenre: null,
    tagComposer: null,
    tagComment: null,
    durationMs: 0,
    format: audioExtensionOf(fileName) ?? 'mp3',
    bitrateKbps: null,
    sampleRate: null,
  };
}

export async function readTrackTags(filePath: string): Promise<TrackTags> {
  const format = audioExtensionOf(filePath);
  if (format === null) {
    throw new TagReadError(filePath, 'Unsupported audio format.');
  }

  let parsed: Awaited<ReturnType<typeof parseFile>>;
  try {
    parsed = await parseFile(filePath, { duration: true });
  } catch (error) {
    throw new TagReadError(filePath, error instanceof Error ? error.message : 'Could not read audio tags.');
  }

  const common = parsed.common;
  const technical = parsed.format;

  // `music-metadata` happily "parses" arbitrary bytes as an MPEG frame with no
  // duration. Without a duration the file cannot be played, so treat it as a
  // read failure and let the scanner fall back to filename metadata.
  if (typeof technical.duration !== 'number' || technical.duration <= 0) {
    throw new TagReadError(filePath, 'No playable audio stream was found.');
  }

  const duration = technical.duration;

  return {
    tagTitle: text(common.title),
    tagArtist: text(common.artist),
    tagAlbum: text(common.album),
    tagAlbumArtist: text(common.albumArtist),
    tagTrackNo: integer(common.trackNumber),
    tagDiscNo: integer(common.discNumber),
    tagYear: integer(common.year),
    tagGenre: text(common.genres?.[0]),
    tagComposer: text(common.composers?.[0]),
    tagComment: text(common.comments?.[0]?.text),
    durationMs: Math.max(0, Math.round(duration * 1000)),
    format,
    bitrateKbps: typeof technical.bitrate === 'number' ? Math.round(technical.bitrate / 1000) : null,
    sampleRate: typeof technical.sampleRate === 'number' ? technical.sampleRate : null,
  };
}
