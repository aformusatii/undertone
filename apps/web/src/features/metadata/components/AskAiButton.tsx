import { Link } from '@tanstack/react-router';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';

/**
 * "Ask AI…" (US7#6/#7): disabled with a link to Settings when the service is
 * not configured; otherwise it asks for an optional hint. It is only ever
 * triggered by this click — never automatically (FR-076).
 */
export function AskAiButton({
  configured,
  busy,
  onAsk,
}: {
  configured: boolean;
  busy: boolean;
  onAsk: (hint: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState('');

  if (!configured) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <button
          type="button"
          data-testid="ask-ai-button"
          disabled
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[13px] disabled:opacity-45"
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          Ask AI…
        </button>
        <span>
          AI is not configured.{' '}
          <Link to="/settings" className="text-brand underline underline-offset-2">
            Configure in Settings
          </Link>
        </span>
      </span>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        data-testid="ask-ai-button"
        disabled={busy}
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[13px] hover:bg-selection disabled:opacity-40"
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        Ask AI…
      </button>
    );
  }

  return (
    <form
      data-testid="ask-ai-form"
      className="flex w-full flex-col gap-2 rounded-md border border-border p-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onAsk(hint);
      }}
    >
      <label htmlFor="ask-ai-hint" className="text-xs text-text-muted">
        Optional hint
      </label>
      <input
        id="ask-ai-hint"
        data-testid="ask-ai-hint"
        value={hint}
        onChange={(event) => setHint(event.target.value)}
        placeholder="e.g. this is the live version from the 1994 Paris concert"
        maxLength={500}
        className="h-8 w-full rounded-md border border-border bg-surface px-2 text-[13px] text-text placeholder:text-text-muted"
      />
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="ask-ai-submit"
          disabled={busy}
          className="h-8 rounded-md bg-brand px-3 text-[13px] font-medium text-brand-text hover:opacity-90 disabled:opacity-40"
        >
          Ask AI
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={busy}
          className="h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection disabled:opacity-40"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
