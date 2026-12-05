import type { AiProposal, LookupProposal, MetadataField, ProposalField } from '@app/shared';
import type { Db } from '../db/client.ts';
import { getSettingsRow, listProviderRows } from '../features/settings/settings.repository.ts';
import {
  effectiveFieldValue,
  getTrackRow,
  overridesFor,
  storeAcceptedFields,
} from '../features/tracks/track-fields.repository.ts';
import { createAiClient } from './ai-client.ts';
import type { MusicBrainzOptions } from './musicbrainz.ts';
import { createMusicBrainzProvider, DEFAULT_MUSICBRAINZ_BASE_URL } from './musicbrainz.ts';
import {
  type FieldProposalValue,
  type MetadataProvider,
  mergeProviderFields,
  orderedProviders,
  ProviderError,
  type ProviderTestResult,
} from './provider.ts';

/**
 * The on-demand metadata flows (FR-073–076, US7):
 * - "Look up again" queries the enabled providers in order and returns a
 *   reviewable proposal; nothing is persisted until the owner accepts.
 * - "Ask AI" is a separate, explicit call; it is never part of lookup.
 * - Accepting writes `TrackField` rows with `lookup`/`ai` provenance.
 *
 * Proposals are kept in an in-memory, short-lived cache so the accept request
 * (which only carries field names, per the contract) can persist exactly what
 * the owner reviewed. They are never written to the database before acceptance.
 */

export class AiNotConfiguredError extends Error {
  constructor() {
    super('The AI service is not configured. Add a base URL, model and API key in Settings.');
    this.name = 'AiNotConfiguredError';
  }
}

export class NoProposalError extends Error {
  constructor() {
    super('There is no lookup result to accept. Look the track up again first.');
    this.name = 'NoProposalError';
  }
}

export type MetadataServiceDeps = {
  db: Db;
  fetchImpl?: typeof fetch;
  musicBrainzBaseUrl?: string;
  now?: () => Date;
  proposalTtlMs?: number;
};

type CachedProposal = {
  fields: FieldProposalValue[];
  source: 'lookup' | 'ai';
  explanation: string | null;
  expiresAt: number;
};

const DEFAULT_PROPOSAL_TTL_MS = 10 * 60 * 1000;

export type MetadataService = ReturnType<typeof createMetadataService>;

export function createMetadataService(deps: MetadataServiceDeps) {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const ttl = deps.proposalTtlMs ?? DEFAULT_PROPOSAL_TTL_MS;
  const cache = new Map<number, CachedProposal>();
  const musicBrainzOptions: MusicBrainzOptions = {
    ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }),
    baseUrl: deps.musicBrainzBaseUrl ?? DEFAULT_MUSICBRAINZ_BASE_URL,
  };

  function providers(): MetadataProvider[] {
    // Rebuilt on every call so enable/order changes in Settings apply without
    // a restart (FR-073).
    return orderedProviders([createMusicBrainzProvider(musicBrainzOptions)], listProviderRows(db));
  }

  function lookupInput(trackId: number) {
    const row = getTrackRow(db, trackId);
    if (!row) return null;
    const overrides = overridesFor(db, trackId);
    const value = (field: MetadataField) => effectiveFieldValue(row, field, overrides).value;
    return {
      title: value('title'),
      artist: value('artist') || null,
      album: value('album') || null,
      fileName: row.name,
      durationMs: row.durationMs,
    };
  }

  function proposalFrom(trackId: number, proposed: FieldProposalValue[]): LookupProposal {
    const row = getTrackRow(db, trackId);
    if (!row) return { fields: [] };
    const overrides = overridesFor(db, trackId);
    const fields: ProposalField[] = [];
    for (const entry of proposed) {
      const current = effectiveFieldValue(row, entry.field, overrides).value;
      if (current === entry.value) continue;
      fields.push({
        field: entry.field,
        current: current === '' ? null : current,
        proposed: entry.value,
        source: 'lookup',
        accepted: false,
      });
    }
    return { fields };
  }

  function remember(trackId: number, proposal: CachedProposal): void {
    const stamp = now().getTime();
    for (const [id, entry] of cache) if (entry.expiresAt <= stamp) cache.delete(id);
    cache.set(trackId, proposal);
  }

  async function lookupTrack(trackId: number): Promise<LookupProposal> {
    const input = lookupInput(trackId);
    if (!input) throw new Error('Track not found.');

    const active = providers();
    const groups: FieldProposalValue[][] = [];
    const errors: string[] = [];
    for (const provider of active) {
      try {
        groups.push(await provider.lookup(input));
      } catch (error) {
        errors.push(error instanceof Error ? error.message : 'The metadata service failed.');
      }
    }
    if (active.length > 0 && groups.length === 0) {
      throw new ProviderError(errors[0] ?? 'No metadata provider could be reached.');
    }

    const proposal = proposalFrom(trackId, mergeProviderFields(groups));
    remember(trackId, {
      fields: proposal.fields.map((field) => ({ field: field.field, value: field.proposed })),
      source: 'lookup',
      explanation: null,
      expiresAt: now().getTime() + ttl,
    });
    return proposal;
  }

  async function askAi(trackId: number, hint?: string): Promise<AiProposal> {
    const input = lookupInput(trackId);
    if (!input) throw new Error('Track not found.');

    const settingsRow = getSettingsRow(db);
    const client = createAiClient(
      {
        baseUrl: settingsRow.aiBaseUrl,
        model: settingsRow.aiModel,
        apiKey: settingsRow.aiApiKey,
      },
      deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl },
    );
    if (!client.isConfigured()) throw new AiNotConfiguredError();

    const answer = await client.propose(input, hint);
    const proposal = proposalFrom(trackId, answer.fields);
    remember(trackId, {
      fields: proposal.fields.map((field) => ({ field: field.field, value: field.proposed })),
      source: 'ai',
      explanation: answer.explanation,
      expiresAt: now().getTime() + ttl,
    });
    return {
      ...proposal,
      fields: proposal.fields.map((field) => ({ ...field, source: 'ai' })),
      explanation: answer.explanation,
    };
  }

  function accept(trackId: number, fields: MetadataField[]): void {
    const cached = cache.get(trackId);
    if (!cached || cached.expiresAt <= now().getTime()) {
      cache.delete(trackId);
      throw new NoProposalError();
    }
    const wanted = new Set(fields);
    const accepted = cached.fields.filter((field) => wanted.has(field.field));
    if (accepted.length === 0) throw new NoProposalError();
    storeAcceptedFields(db, trackId, accepted, cached.source);
    // Accepted fields leave the cache so a stale proposal cannot overwrite a
    // later manual edit.
    cache.delete(trackId);
  }

  async function runProviderTest(providerId: string): Promise<ProviderTestResult | null> {
    const provider = [createMusicBrainzProvider(musicBrainzOptions)].find((entry) => entry.id === providerId);
    if (!provider) return null;
    return provider.test();
  }

  async function runAiTest(): Promise<ProviderTestResult> {
    const row = getSettingsRow(db);
    const client = createAiClient(
      { baseUrl: row.aiBaseUrl, model: row.aiModel, apiKey: row.aiApiKey },
      deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl },
    );
    return client.test();
  }

  return {
    lookupTrack,
    askAi,
    accept,
    runProviderTest,
    runAiTest,
  };
}
