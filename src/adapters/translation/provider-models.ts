import { isValidProviderBaseUrl, type ByokProviderConfig } from '../../core/domain/settings';
import { TranslatorError } from '../../core/ports/TranslatorPort';

const MODELS_TIMEOUT_MS = 15_000;
const RETRY_DELAY_MS = 500;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Helpers such as prompt guards, embeddings and speech models are chat-shaped but useless
// for dictionary translation; id patterns catch the ones without modality metadata.
const NON_CHAT_MODEL =
  /(whisper|orpheus|prompt-guard|(?:^|[\/-])guard|embed|tts|audio|speech|rerank|moderation)/i;

interface ModelEntry {
  id: string;
  /** Output modalities the provider declared, e.g. `['text']`; null when absent. */
  outputs: readonly string[] | null;
}

interface ModelListPayload {
  data?: Array<{ id?: unknown; output_modalities?: unknown }>;
  models?: Array<{ id?: unknown; output_modalities?: unknown }>;
}

function readOutputs(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const modalities = value.filter((item): item is string => typeof item === 'string');
  return modalities.length > 0 ? modalities : null;
}

function modelEntriesFrom(payload: unknown): ModelEntry[] {
  const entries: ModelEntry[] = [];
  const add = (id: unknown, outputs: unknown) => {
    if (typeof id === 'string' && id.trim().length > 0) {
      entries.push({ id: id.trim(), outputs: readOutputs(outputs) });
    }
  };

  if (Array.isArray(payload)) {
    for (const entry of payload) {
      if (typeof entry === 'string') {
        add(entry, null);
      } else if (entry && typeof entry === 'object') {
        const typed = entry as { id?: unknown; output_modalities?: unknown };
        add(typed.id, typed.output_modalities);
      }
    }
    return entries;
  }

  if (payload && typeof payload === 'object') {
    const typed = payload as ModelListPayload;
    for (const list of [typed.data, typed.models]) {
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        add(entry?.id, entry?.output_modalities);
      }
    }
  }
  return entries;
}

/**
 * `GET {baseUrl}/models` for any OpenAI-compatible provider. Runs in the background only
 * and returns the provider's own ids, minus audio/embedding helpers and anything it
 * declares as producing something other than text.
 */
export async function listProviderModels(
  config: ByokProviderConfig,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<string[]> {
  if (!isValidProviderBaseUrl(config.baseUrl)) {
    throw new TranslatorError('translator-unavailable', 'Add a valid https base URL first');
  }
  if (config.apiKey.trim().length === 0) {
    throw new TranslatorError('translation-auth', 'Add an API key first');
  }

  const endpoint = `${config.baseUrl.trim().replace(/\/+$/, '')}/models`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MODELS_TIMEOUT_MS);
  let response: Response | null = null;
  try {
    // One retry for a transient drop; the 15 s deadline covers both attempts.
    for (let attempt = 0; attempt < 2 && response === null; attempt += 1) {
      try {
        response = await fetchImpl(endpoint, {
          method: 'GET',
          headers: {
            authorization: `Bearer ${config.apiKey}`,
            ...(config.extraHeaders ?? {}),
          },
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new TranslatorError(
            'translation-timeout',
            `${config.label} did not answer in 15 s`,
          );
        }
        if (attempt === 0) {
          await sleep(RETRY_DELAY_MS);
        }
      }
    }
  } finally {
    clearTimeout(timeout);
  }

  if (response === null) {
    throw new TranslatorError('translation-network', `Could not reach ${config.label}`);
  }

  if (response.status === 401 || response.status === 403) {
    throw new TranslatorError('translation-auth', `Check your ${config.label} API key`);
  }
  if (response.status === 429) {
    throw new TranslatorError('translation-rate-limited', `${config.label} is rate limiting`);
  }
  if (!response.ok) {
    throw new TranslatorError(
      'translation-network',
      `${config.label} returned HTTP ${response.status}`,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new TranslatorError('translation-parse', `${config.label} returned invalid JSON`);
  }

  const byId = new Map<string, ModelEntry>();
  for (const entry of modelEntriesFrom(payload)) {
    if (!byId.has(entry.id) || byId.get(entry.id)!.outputs === null) {
      byId.set(entry.id, entry);
    }
  }

  return [...byId.values()]
    .filter((entry) => entry.outputs === null || entry.outputs.includes('text'))
    .filter((entry) => !NON_CHAT_MODEL.test(entry.id))
    .map((entry) => entry.id)
    .sort((a, b) => a.localeCompare(b));
}
