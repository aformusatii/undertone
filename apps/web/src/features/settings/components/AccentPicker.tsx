import type { NeutralTone } from '@app/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { parseHex, toHex } from '@/theme/contrast.ts';

const TONES: Array<{ value: NeutralTone | null; label: string }> = [
  { value: null, label: 'Preset grey' },
  { value: 'cool', label: 'Cool grey' },
  { value: 'neutral', label: 'Neutral grey' },
  { value: 'warm', label: 'Warm grey' },
];

/**
 * Custom accent (picker + hex) and neutral tone (US10#2, T141). Both update the
 * whole interface live; invalid hex never leaves the input. The auto-adjust
 * note comes from the resolver, so the owner sees exactly which shade is used.
 */
export function AccentPicker({
  accent,
  fallbackAccent,
  neutralTone,
  note,
  disabled = false,
  onAccentChange,
  onNeutralToneChange,
}: {
  accent: string | null;
  /** The preset's accent, shown in the picker when no custom colour is set. */
  fallbackAccent: string;
  neutralTone: NeutralTone | null;
  note: string | null;
  disabled?: boolean;
  onAccentChange: (accent: string | null) => void;
  onNeutralToneChange: (tone: NeutralTone | null) => void;
}) {
  const [draft, setDraft] = useState(accent ?? fallbackAccent);
  const valid = parseHex(draft) !== null;

  // Keep the text field in step when the theme changes elsewhere (preset
  // switch, reset, or another device).
  useEffect(() => {
    setDraft(accent ?? fallbackAccent);
  }, [accent, fallbackAccent]);

  function updateDraft(next: string): void {
    setDraft(next);
    const parsed = parseHex(next);
    if (parsed !== null) onAccentChange(toHex(parsed).toUpperCase());
  }

  return (
    <div className="space-y-2.5">
      <div className="grid gap-1.5 sm:grid-cols-[10rem_1fr] sm:items-center">
        <span className="text-text-muted">Accent colour</span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="color"
            aria-label="Accent colour"
            value={accent ?? fallbackAccent}
            disabled={disabled}
            onChange={(event) => onAccentChange(event.target.value.toUpperCase())}
            className="size-8 cursor-pointer rounded border border-border bg-surface p-0.5 disabled:opacity-50"
          />
          <input
            type="text"
            aria-label="Accent hex"
            aria-invalid={!valid}
            spellCheck={false}
            autoComplete="off"
            value={draft}
            disabled={disabled}
            onChange={(event) => updateDraft(event.target.value)}
            onBlur={() => {
              if (!valid) setDraft(accent ?? fallbackAccent);
            }}
            placeholder="#2f5bd3"
            className="h-8 w-28 rounded-md border border-border bg-surface px-2 font-mono text-xs text-text disabled:opacity-50"
          />
          {accent !== null ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onAccentChange(null)}
            >
              Use preset colour
            </Button>
          ) : null}
        </div>
        {valid ? null : (
          <span className="text-xs text-danger sm:col-start-2">Enter a colour as #rrggbb.</span>
        )}

        <label htmlFor="neutral-tone" className="text-text-muted">
          Neutral tone
        </label>
        <select
          id="neutral-tone"
          aria-label="Neutral tone"
          value={neutralTone ?? ''}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            onNeutralToneChange(value === '' ? null : (value as NeutralTone));
          }}
          className="h-8 w-44 rounded-md border border-border bg-surface px-2 text-[13px] text-text disabled:opacity-50"
        >
          {TONES.map((tone) => (
            <option key={tone.label} value={tone.value ?? ''}>
              {tone.label}
            </option>
          ))}
        </select>
      </div>

      {note !== null ? (
        <p role="status" data-testid="accent-note" className="text-xs text-text-muted">
          {note}
        </p>
      ) : null}
    </div>
  );
}
