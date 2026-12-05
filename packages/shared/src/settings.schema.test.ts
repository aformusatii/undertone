import { describe, expect, it } from 'vitest';
import {
  accentSchema,
  providerConfigSchema,
  settingsPatchSchema,
  settingsSchema,
  themeSchema,
} from './settings.schema.ts';

const settings = {
  autoLookupEnabled: true,
  historyEnabled: true,
  musicDir: '/srv/music',
  theme: { preset: 'blue', accent: null, neutralTone: null },
  ai: { hasApiKey: false, apiKeyHint: null, baseUrl: null, model: null },
  providers: [{ providerId: 'musicbrainz', enabled: true, order: 0, hasSecret: false, secretHint: null }],
};

describe('themeSchema', () => {
  it('accepts the five presets and rejects anything else', () => {
    for (const preset of ['graphite', 'blue', 'green', 'amber', 'rose']) {
      expect(themeSchema.parse({ preset, accent: null, neutralTone: null }).preset).toBe(preset);
    }
    expect(themeSchema.safeParse({ preset: 'purple', accent: null, neutralTone: null }).success).toBe(false);
  });

  it('accepts only #rrggbb accents and the three neutral tones', () => {
    expect(accentSchema.parse('#2f5bd3')).toBe('#2f5bd3');
    expect(accentSchema.safeParse('2f5bd3').success).toBe(false);
    expect(accentSchema.safeParse('#ff00').success).toBe(false);
    expect(themeSchema.safeParse({ preset: 'blue', accent: null, neutralTone: 'loud' }).success).toBe(false);
  });
});

describe('settingsSchema', () => {
  it('parses the masked response shape', () => {
    expect(settingsSchema.parse(settings)).toEqual(settings);
  });

  it('exposes secrets only as has/hint, never as a value', () => {
    const parsed = settingsSchema.parse({
      ...settings,
      ai: { hasApiKey: true, apiKeyHint: '…cdef', baseUrl: 'https://ai.example/v1', model: 'm' },
    });
    expect(parsed.ai).not.toHaveProperty('apiKey');
    expect(JSON.stringify(parsed)).not.toContain('sk-');
  });

  it('masks provider credentials the same way', () => {
    const parsed = providerConfigSchema.parse({
      providerId: 'acoustid',
      enabled: false,
      order: 1,
      hasSecret: true,
      secretHint: 'wxyz',
    });
    expect(parsed).not.toHaveProperty('credentials');
  });
});

describe('settingsPatchSchema', () => {
  it('accepts partial theme, AI and provider updates', () => {
    const parsed = settingsPatchSchema.parse({
      theme: { accent: '#b3261e' },
      ai: { apiKey: null },
      providers: [{ providerId: 'musicbrainz', enabled: false, order: 2 }],
    });
    expect(parsed.theme?.accent).toBe('#b3261e');
    expect(parsed.ai?.apiKey).toBeNull();
  });

  it('rejects a free-form colour and a negative provider order', () => {
    expect(settingsPatchSchema.safeParse({ theme: { accent: 'red' } }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ providers: [{ providerId: 'x', order: -1 }] }).success).toBe(
      false,
    );
  });
});
