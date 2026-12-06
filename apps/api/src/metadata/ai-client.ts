import {
  type FieldProposalValue,
  type LookupInput,
  normalizeProposalFields,
  ProviderError,
  type ProviderTestResult,
} from './provider.ts';

/**
 * OpenAI-compatible AI client (FR-076, US7 acceptance 6/9).
 *
 * It is only ever called from the explicit "Ask AI" request — never during
 * indexing, scanning or automatic lookup (Principle V). The key is read from
 * Settings on the server, sent only in the Authorization header and never
 * logged or returned to the client.
 */

export type AiConfig = {
  baseUrl: string | null;
  model: string | null;
  apiKey: string | null;
};

export type AiProposal = {
  fields: FieldProposalValue[];
  explanation: string;
};

export type AiClient = {
  isConfigured(): boolean;
  propose(input: LookupInput, hint?: string): Promise<AiProposal>;
  test(): Promise<ProviderTestResult>;
};

export type AiClientOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 20_000;

export const AI_SYSTEM_PROMPT = [
  'You identify music tracks and propose corrected text metadata.',
  'Answer with one JSON object and nothing else, shaped like:',
  '{"fields":{"title":"...","artist":"...","album":"...","albumArtist":"...",',
  '"trackNo":"...","discNo":"...","year":"...","genre":"...","composer":"...","comment":"..."},',
  '"explanation":"one short paragraph on how you identified the song"}',
  'Only include fields you can justify. Never include artwork, cover images or URLs.',
  'Text metadata only. Do not invent facts you are not reasonably sure about.',
].join(' ');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Strips a ```json fence some self-hosted models add despite instructions. */
function unfence(content: string): string {
  const trimmed = content.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ?? trimmed;
}

function parseProposal(content: string): AiProposal {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfence(content));
  } catch {
    throw new ProviderError('The AI service returned a response that could not be read.');
  }
  if (!isRecord(parsed)) {
    throw new ProviderError('The AI service returned an unexpected response.');
  }
  const fields = isRecord(parsed.fields) ? normalizeProposalFields(parsed.fields) : [];
  const explanation =
    typeof parsed.explanation === 'string' && parsed.explanation.trim() !== ''
      ? parsed.explanation.trim()
      : 'The AI service did not explain its answer.';
  if (fields.length === 0) {
    throw new ProviderError('The AI service did not propose any metadata.');
  }
  return { fields, explanation };
}

function userMessage(input: LookupInput, hint?: string): string {
  const facts = [
    `File name: ${input.fileName}`,
    `Title: ${input.title}`,
    input.artist ? `Artist: ${input.artist}` : 'Artist: unknown',
    input.album ? `Album: ${input.album}` : 'Album: unknown',
    `Duration: ${Math.round(input.durationMs / 1000)} seconds`,
  ];
  if (hint && hint.trim() !== '') facts.push(`Owner hint: ${hint.trim()}`);
  return facts.join('\n');
}

export function createAiClient(config: AiConfig, options: AiClientOptions = {}): AiClient {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseUrl = config.baseUrl?.trim().replace(/\/+$/, '') ?? '';
  const model = config.model?.trim() ?? '';
  const apiKey = config.apiKey ?? '';

  async function chat(messages: { role: 'system' | 'user'; content: string }[]): Promise<string> {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0,
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ProviderError('The AI service could not be reached. Check the connection and try again.');
    }
    if (!response.ok) {
      throw new ProviderError(`The AI service returned an error (${response.status}).`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ProviderError('The AI service returned a response that could not be read.');
    }
    const choices = isRecord(body) ? asRecordArray(body.choices) : [];
    const content = asRecord(asRecord(choices[0])?.message)?.content;
    if (typeof content !== 'string') {
      throw new ProviderError('The AI service returned an unexpected response.');
    }
    return content;
  }

  return {
    isConfigured() {
      return baseUrl !== '' && model !== '' && apiKey !== '';
    },

    async propose(input, hint) {
      if (!this.isConfigured()) {
        throw new ProviderError('The AI service is not configured.');
      }
      const content = await chat([
        { role: 'system', content: AI_SYSTEM_PROMPT },
        { role: 'user', content: userMessage(input, hint) },
      ]);
      return parseProposal(content);
    },

    async test(): Promise<ProviderTestResult> {
      if (!this.isConfigured()) {
        return { ok: false, message: 'The AI service is not configured.' };
      }
      try {
        await chat([
          { role: 'system', content: 'Reply with the JSON object {"ok":true} and nothing else.' },
          { role: 'user', content: 'Connection test.' },
        ]);
        return { ok: true, message: `Connected to ${baseUrl}.` };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof ProviderError ? error.message : 'The AI service could not be reached.',
        };
      }
    },
  };
}

function asRecordArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}
