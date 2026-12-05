import { z } from 'zod';
import { radioStationSchema } from './station.schema.ts';
import { trackSchema } from './track.schema.ts';

// ---------------------------------------------------------------------------
// Playback history contract. Every event references exactly one of a track or
// a radio station (data-model.md §6). Rows are immutable; clearing is a delete.
// ---------------------------------------------------------------------------

export const PLAY_EVENT_KINDS = ['track', 'radio'] as const;
export type PlayEventKind = (typeof PLAY_EVENT_KINDS)[number];

export const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date');

export const playEventSchema = z.object({
  id: z.number().int().positive(),
  deviceName: z.string(),
  startedAt: z.string(),
  kind: z.enum(PLAY_EVENT_KINDS),
  trackId: z.number().int().positive().nullable().optional(),
  stationId: z.number().int().positive().nullable().optional(),
  durationSeconds: z.number().int().nonnegative().nullable().optional(),
  track: trackSchema.nullable().optional(),
  station: radioStationSchema.nullable().optional(),
});
export type PlayEvent = z.infer<typeof playEventSchema>;

export const playEventCreateSchema = z
  .object({
    kind: z.enum(PLAY_EVENT_KINDS),
    trackId: z.number().int().positive().optional(),
    stationId: z.number().int().positive().optional(),
    deviceName: z.string().trim().min(1, 'Device name is required').max(200),
    startedAt: z.iso.datetime().optional(),
    durationSeconds: z.number().int().nonnegative().nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'track' && value.trackId === undefined) {
      ctx.addIssue({ code: 'custom', path: ['trackId'], message: 'trackId is required for a track play' });
    }
    if (value.kind === 'radio' && value.stationId === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['stationId'],
        message: 'stationId is required for a radio session',
      });
    }
    if (value.kind === 'track' && value.stationId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['stationId'],
        message: 'A track play cannot reference a station',
      });
    }
    if (value.kind === 'radio' && value.trackId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['trackId'],
        message: 'A radio session cannot reference a track',
      });
    }
  });
export type PlayEventCreate = z.infer<typeof playEventCreateSchema>;

export const HISTORY_PAGE_SIZES = [25, 50, 100] as const;

export const historyListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  device: z.string().trim().max(200).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  page: z.coerce.number<unknown>().int().min(1).default(1),
  pageSize: z.coerce
    .number<unknown>()
    .pipe(
      z.literal(HISTORY_PAGE_SIZES, { error: `Page size must be one of ${HISTORY_PAGE_SIZES.join(', ')}` }),
    )
    .default(50),
});
export type HistoryListQuery = z.infer<typeof historyListQuerySchema>;

export const clearHistoryRequestSchema = z
  .object({
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
  })
  .default({});
export type ClearHistoryRequest = z.infer<typeof clearHistoryRequestSchema>;
