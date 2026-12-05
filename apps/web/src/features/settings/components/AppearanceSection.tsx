import type { NeutralTone, ThemePreset, ThemeSettings } from '@app/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { ApiError } from '@/lib/api-client.ts';
import {
  resolveTheme,
  THEME_PRESET_HINTS,
  THEME_PRESET_LABELS,
  THEME_PRESETS,
  type ThemeTokens,
  TOKEN_VARIABLES,
} from '@/theme/presets.ts';
import { useTheme } from '@/theme/ThemeProvider.tsx';
import { settingsQueryOptions, updateSettingsRequest } from '../api/settings.queries.ts';
import { AccentPicker } from './AccentPicker.tsx';

const PRESETS: ThemePreset[] = ['blue', 'graphite', 'green', 'amber', 'rose'];
const MODES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;
const DENSITIES = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
] as const;

function tokenStyle(tokens: ThemeTokens): CSSProperties {
  const style: Record<string, string> = {};
  for (const [token, variable] of Object.entries(TOKEN_VARIABLES)) {
    style[variable] = tokens[token as keyof ThemeTokens];
  }
  return style as CSSProperties;
}

/**
 * The live preview strip (US10#1). It shows the player bar, a normal row, a
 * selected row and a button using the same tokens the interface will use. On
 * hover or keyboard focus it previews a preset *before* it is applied; there is
 * no artwork or imagery anywhere in the strip.
 */
function PreviewStrip({ tokens }: { tokens: ThemeTokens }) {
  return (
    <section
      data-testid="theme-preview"
      aria-label="Live theme preview"
      className="overflow-hidden rounded-md border"
      style={{ ...tokenStyle(tokens), backgroundColor: tokens.background, borderColor: tokens.border }}
    >
      <div
        data-testid="preview-player"
        className="flex items-center gap-2 border-b px-3 py-2"
        style={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text }}
      >
        <span className="text-[11px] font-semibold">Paper Lanterns</span>
        <span className="text-[11px]" style={{ color: tokens.textMuted }}>
          Dorin Vlas
        </span>
        <span
          className="ml-auto h-1 w-16 rounded-full"
          style={{ backgroundColor: tokens.border }}
          aria-hidden="true"
        >
          <span className="block h-1 w-8 rounded-full" style={{ backgroundColor: tokens.accent }} />
        </span>
      </div>

      <div
        data-testid="preview-row"
        className="flex items-center gap-3 px-3 py-1.5"
        style={{ backgroundColor: tokens.surface, color: tokens.text }}
      >
        <span className="truncate text-[12px]">Paper Lanterns</span>
        <span className="truncate text-[11px]" style={{ color: tokens.textMuted }}>
          Dorin Vlas · 5:36
        </span>
      </div>

      <div
        data-testid="preview-selected-row"
        data-selected="true"
        className="flex items-center gap-3 px-3 py-1.5"
        style={{ backgroundColor: tokens.selection, color: tokens.text }}
      >
        <span className="truncate text-[12px] font-medium">The Long Way Home</span>
        <span className="truncate text-[11px]" style={{ color: tokens.text }}>
          Ilinca Moraru Trio · 4:12
        </span>
      </div>

      <div className="px-3 py-2" style={{ backgroundColor: tokens.background }}>
        <span
          data-testid="preview-button"
          className="inline-flex h-7 items-center rounded-md px-2.5 text-[12px] font-medium"
          style={{ backgroundColor: tokens.accent, color: tokens.accentText }}
        >
          Play
        </span>
      </div>
    </section>
  );
}

/**
 * Settings › Appearance (US10#1–#7, FR-005/FR-008). Preset, custom accent and
 * neutral tone are saved in server Settings (all devices); mode and density are
 * stored on this device. Every change updates the whole interface immediately.
 */
export function AppearanceSection() {
  const settings = useQuery(settingsQueryOptions);
  const queryClient = useQueryClient();
  const { selection, setSelection, mode, setMode, density, setDensity, resolved } = useTheme();
  const [preview, setPreview] = useState<ThemeSettings | null>(null);
  const saveSequence = useRef(0);

  const disabled = settings.data === undefined;
  const previewTokens = resolveTheme(preview ?? selection, resolved.mode).tokens;
  const previewing = preview !== null;

  async function saveTheme(next: ThemeSettings): Promise<void> {
    const previous = selection;
    setSelection(next);
    const sequence = ++saveSequence.current;
    try {
      const updated = await updateSettingsRequest({ theme: next });
      if (sequence === saveSequence.current) {
        queryClient.setQueryData(settingsQueryOptions.queryKey, updated);
      }
    } catch (error) {
      if (sequence === saveSequence.current) {
        setSelection(previous);
        toast.error(error instanceof ApiError ? error.message : 'Could not save the theme.');
      }
    }
  }

  function changeAccent(accent: string | null): void {
    void saveTheme({ ...selection, accent });
  }

  function changeTone(neutralTone: NeutralTone | null): void {
    void saveTheme({ ...selection, neutralTone });
  }

  return (
    <section
      aria-label="Appearance"
      data-testid="appearance-section"
      className="rounded-lg border border-border bg-surface"
    >
      <h2 className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Appearance</h2>
      <div className="space-y-4 px-4 py-3 text-[13px]">
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-text-muted">Theme preset</legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {PRESETS.map((preset) => (
              <label
                key={preset}
                className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 hover:bg-selection/60"
                onPointerEnter={() => setPreview({ ...selection, preset })}
                onPointerLeave={() => setPreview(null)}
              >
                <input
                  type="radio"
                  name="theme-preset"
                  value={preset}
                  checked={selection.preset === preset}
                  disabled={disabled}
                  onChange={() => {
                    setPreview(null);
                    void saveTheme({ ...selection, preset });
                  }}
                  onFocus={() => setPreview({ ...selection, preset })}
                  onBlur={() => setPreview(null)}
                  className="size-3.5 accent-(--ut-accent)"
                />
                <span className="font-medium">{THEME_PRESET_LABELS[preset]}</span>
                <span className="truncate text-xs text-text-muted">{THEME_PRESET_HINTS[preset]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <p className="text-text-muted">Live preview {previewing ? '(not yet applied)' : ''}</p>
          <PreviewStrip tokens={previewTokens} />
        </div>

        <AccentPicker
          accent={selection.accent}
          fallbackAccent={THEME_PRESETS[selection.preset][resolved.mode].accent}
          neutralTone={selection.neutralTone}
          note={resolved.note}
          disabled={disabled}
          onAccentChange={changeAccent}
          onNeutralToneChange={changeTone}
        />

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-text-muted">Mode on this device</legend>
          <div className="flex flex-wrap gap-3">
            {MODES.map((option) => (
              <label key={option.value} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="theme-mode"
                  value={option.value}
                  checked={mode === option.value}
                  disabled={disabled}
                  onChange={() => setMode(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
          <p className="text-xs text-text-muted">
            System follows your operating system. Mode and density are remembered on this device; the colour
            theme applies on every device.
          </p>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-text-muted">Density on this device</legend>
          <div className="flex flex-wrap gap-3">
            {DENSITIES.map((option) => (
              <label key={option.value} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="theme-density"
                  value={option.value}
                  checked={density === option.value}
                  disabled={disabled}
                  onChange={() => setDensity(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => void saveTheme({ preset: 'blue', accent: null, neutralTone: null })}
          >
            Reset to default
          </Button>
          <span className="text-xs text-text-muted">Blue theme, preset accent, preset greys.</span>
        </div>
      </div>
    </section>
  );
}
