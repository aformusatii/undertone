import { z } from 'zod';

// ---------------------------------------------------------------------------
// Settings contract (single row, id = 1). Secrets are write-only: responses
// carry `hasApiKey`/`hasSecret` and the last 4 characters, never the value
// (FR-101, constitution "Secrets").
// ---------------------------------------------------------------------------

export const THEME_PRESETS = ['graphite', 'blue', 'green', 'amber', 'rose'] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];
export const DEFAULT_THEME_PRESET: ThemePreset = 'blue';

export const NEUTRAL_TONES = ['cool', 'neutral', 'warm'] as const;
export type NeutralTone = (typeof NEUTRAL_TONES)[number];

export const accentSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a #rrggbb colour value');

export const themeSchema = z.object({
  preset: z.enum(THEME_PRESETS),
  accent: accentSchema.nullable(),
  neutralTone: z.enum(NEUTRAL_TONES).nullable(),
});
export type ThemeSettings = z.infer<typeof themeSchema>;

export const providerConfigSchema = z.object({
  providerId: z.string(),
  enabled: z.boolean(),
  order: z.number().int().nonnegative(),
  hasSecret: z.boolean(),
  secretHint: z.string().nullable(),
});
export type ProviderConfig = z.infer<typeof providerConfigSchema>;

export const aiSettingsSchema = z.object({
  hasApiKey: z.boolean(),
  apiKeyHint: z.string().nullable(),
  baseUrl: z.string().nullable(),
  model: z.string().nullable(),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;

export const settingsSchema = z.object({
  autoLookupEnabled: z.boolean(),
  historyEnabled: z.boolean(),
  musicDir: z.string(),
  theme: themeSchema,
  ai: aiSettingsSchema,
  providers: z.array(providerConfigSchema),
});
export type Settings = z.infer<typeof settingsSchema>;

const aiPatchSchema = z.object({
  baseUrl: z.string().trim().max(500).optional(),
  model: z.string().trim().max(200).optional(),
  /** Write-only. `null` clears the stored key. */
  apiKey: z.string().max(500).nullable().optional(),
});

const providerPatchSchema = z.object({
  providerId: z.string().trim().min(1),
  enabled: z.boolean().optional(),
  order: z.number().int().nonnegative().optional(),
  /** Write-only JSON blob; `null` clears it. */
  credentials: z.string().max(4000).nullable().optional(),
});

export const settingsPatchSchema = z.object({
  autoLookupEnabled: z.boolean().optional(),
  historyEnabled: z.boolean().optional(),
  theme: z
    .object({
      preset: z.enum(THEME_PRESETS).optional(),
      accent: accentSchema.nullable().optional(),
      neutralTone: z.enum(NEUTRAL_TONES).nullable().optional(),
    })
    .optional(),
  ai: aiPatchSchema.optional(),
  providers: z.array(providerPatchSchema).optional(),
});
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const rescanStatusSchema = z.object({
  running: z.boolean(),
  lastScanAt: z.string().nullable(),
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  progress: z.number().min(0).max(1).optional(),
});
export type RescanStatus = z.infer<typeof rescanStatusSchema>;

export const libraryStatsSchema = z.object({
  tracks: z.number().int().nonnegative(),
  folders: z.number().int().nonnegative(),
  totalDurationMs: z.number().int().nonnegative(),
  totalBytes: z.number().int().nonnegative(),
  lastScanAt: z.string().nullable(),
});
export type LibraryStats = z.infer<typeof libraryStatsSchema>;

/** `{ hasKey: boolean, hint: last 4 chars | null }` — reusable masking shape. */
export const maskedSecretSchema = z.object({
  hasSecret: z.boolean(),
  hint: z.string().nullable(),
});
export type MaskedSecret = z.infer<typeof maskedSecretSchema>;
