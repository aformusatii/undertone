import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { ApiError } from '@/lib/api-client.ts';
import { settingsQueryOptions } from '../api/settings.queries.ts';
import { DeviceNameField } from '../components/DeviceNameField.tsx';
import { LibrarySection } from '../components/LibrarySection.tsx';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">{title}</h2>
      <div className="space-y-3 px-4 py-3 text-[13px]">{children}</div>
    </section>
  );
}

/**
 * Settings shell: library statistics and Rescan, device name, and the sections
 * later stories fill in. Appearance, Providers and History do not change the
 * frame or the always-visible player bar.
 */
export function SettingsPage() {
  const settings = useQuery(settingsQueryOptions);
  const error = settings.error;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-[13px] text-text-muted">
          Server settings apply to every device; mode and density stay on this one.
        </p>
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-[13px]">
          {error instanceof ApiError ? error.message : 'Could not load settings.'}
          <Button variant="outline" size="sm" className="ml-3" onClick={() => void settings.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}

      <LibrarySection />

      <Section title="This device">
        <DeviceNameField />
        <p className="text-xs text-text-muted">
          Used in History to show where a play happened. Stored on this device only.
        </p>
      </Section>

      <Section title="Appearance">
        <p className="text-text-muted">
          Themes, accent colour, mode and density arrive with the personalisation story.
        </p>
      </Section>

      <Section title="Providers">
        <p className="text-text-muted">
          Metadata lookup providers and the AI service arrive with the metadata story.
        </p>
      </Section>

      <Section title="History">
        <p className="text-text-muted">Playback history settings arrive with the history story.</p>
      </Section>
    </div>
  );
}
