import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api-client.ts';
import {
  settingsQueryOptions,
  testAiRequest,
  testProviderRequest,
  updateSettingsRequest,
} from '../api/settings.queries.ts';

/**
 * Providers + AI settings (US7#4/#7, FR-073/076). Secrets are write-only: the
 * UI only ever receives `hasApiKey`/`hasSecret` and the last four characters.
 */
export function ProvidersSection() {
  const settings = useQuery(settingsQueryOptions);
  const queryClient = useQueryClient();
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [providerResult, setProviderResult] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<string | null>(null);

  const data = settings.data;
  useEffect(() => {
    if (!data) return;
    setBaseUrl(data.ai.baseUrl ?? '');
    setModel(data.ai.model ?? '');
    setApiKey('');
  }, [data]);

  async function save(patch: Parameters<typeof updateSettingsRequest>[0], message: string) {
    setBusy(true);
    try {
      await updateSettingsRequest(patch);
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast(message);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <p className="text-text-muted">{settings.isError ? 'Could not load providers.' : 'Loading…'}</p>;
  }

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          data-testid="setting-auto-lookup"
          checked={data.autoLookupEnabled}
          disabled={busy}
          onChange={(event) => void save({ autoLookupEnabled: event.target.checked }, 'Saved.')}
          className="size-4 accent-[var(--ut-brand)]"
        />
        Automatically look up newly indexed tracks that have no title or artist
      </label>
      <p className="text-xs text-text-muted">
        Automatic lookup only fills empty fields; it is marked “Auto” and can be reset from Properties. AI is
        never used automatically.
      </p>

      <div className="space-y-2">
        <h3 className="text-[13px] font-semibold">Metadata providers</h3>
        {data.providers.map((provider) => (
          <div
            key={provider.providerId}
            className="flex flex-wrap items-center gap-3 rounded-md border border-border px-2.5 py-2 text-[13px]"
          >
            <label className="flex min-w-40 items-center gap-2">
              <input
                type="checkbox"
                data-testid={`provider-enabled-${provider.providerId}`}
                checked={provider.enabled}
                disabled={busy}
                onChange={(event) =>
                  void save(
                    {
                      providers: [
                        {
                          providerId: provider.providerId,
                          enabled: event.target.checked,
                          order: provider.order,
                        },
                      ],
                    },
                    'Provider updated.',
                  )
                }
                className="size-4 accent-[var(--ut-brand)]"
              />
              {provider.providerId === 'musicbrainz' ? 'MusicBrainz' : provider.providerId}
            </label>
            <label className="flex items-center gap-1.5 text-xs text-text-muted">
              Order
              <input
                type="number"
                min={0}
                data-testid={`provider-order-${provider.providerId}`}
                value={provider.order}
                disabled={busy}
                onChange={(event) =>
                  void save(
                    {
                      providers: [
                        {
                          providerId: provider.providerId,
                          enabled: provider.enabled,
                          order: Number(event.target.value),
                        },
                      ],
                    },
                    'Provider order saved.',
                  )
                }
                className="h-7 w-16 rounded-md border border-border bg-surface px-1.5 text-[13px] text-text"
              />
            </label>
            {provider.hasSecret ? (
              <span className="text-xs text-text-muted">Credentials saved ····{provider.secretHint}</span>
            ) : (
              <span className="text-xs text-text-muted">No account needed</span>
            )}
            <button
              type="button"
              data-testid={`provider-test-${provider.providerId}`}
              disabled={busy}
              onClick={() => {
                setProviderResult('Testing…');
                void testProviderRequest(provider.providerId)
                  .then((result) => setProviderResult(result.message ?? (result.ok ? 'OK' : 'Failed')))
                  .catch((error: unknown) =>
                    setProviderResult(error instanceof ApiError ? error.message : 'Could not test.'),
                  );
              }}
              className="ml-auto h-7 rounded-md border border-border px-2 text-xs hover:bg-selection disabled:opacity-40"
            >
              Test
            </button>
            {providerResult ? (
              <span data-testid="provider-test-result" className="w-full text-xs text-text-muted">
                {providerResult}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-[13px] font-semibold">AI service (OpenAI-compatible)</h3>
        <p className="text-xs text-text-muted">
          Used only when you choose “Ask AI…”. The API key is stored on the server and shown masked.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-text-muted">
            Base URL
            <input
              data-testid="ai-base-url"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.example.com/v1"
              className="h-8 rounded-md border border-border bg-surface px-2 text-[13px] text-text"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-text-muted">
            Model
            <input
              data-testid="ai-model"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="gpt-4o-mini"
              className="h-8 rounded-md border border-border bg-surface px-2 text-[13px] text-text"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          API key
          <input
            type="password"
            data-testid="ai-api-key"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={data.ai.hasApiKey ? `Saved ····${data.ai.apiKeyHint ?? ''}` : 'sk-…'}
            autoComplete="off"
            className="h-8 rounded-md border border-border bg-surface px-2 text-[13px] text-text"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="save-ai"
            disabled={busy}
            onClick={() =>
              void save(
                {
                  ai: {
                    baseUrl,
                    model,
                    ...(apiKey.trim() === '' ? {} : { apiKey: apiKey.trim() }),
                  },
                },
                'AI settings saved.',
              )
            }
            className="h-8 rounded-md bg-brand px-3 text-[13px] font-medium text-brand-text hover:opacity-90 disabled:opacity-40"
          >
            Save AI settings
          </button>
          {data.ai.hasApiKey ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save({ ai: { apiKey: null } }, 'API key removed.')}
              className="h-8 rounded-md border border-border px-3 text-[13px] text-text-muted hover:bg-selection hover:text-text disabled:opacity-40"
            >
              Clear key
            </button>
          ) : null}
          <button
            type="button"
            data-testid="ai-test"
            disabled={busy}
            onClick={() => {
              setAiResult('Testing…');
              void testAiRequest()
                .then((result) => setAiResult(result.message ?? (result.ok ? 'OK' : 'Failed')))
                .catch((error: unknown) =>
                  setAiResult(error instanceof ApiError ? error.message : 'Could not test.'),
                );
            }}
            className="h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection disabled:opacity-40"
          >
            Test connection
          </button>
        </div>
        {aiResult ? (
          <p data-testid="ai-test-result" className="text-xs text-text-muted">
            {aiResult}
          </p>
        ) : null}
      </div>
    </div>
  );
}
