import { sanitizeSenses, type Sense } from '../../core/domain/Sense';
import { isValidProviderBaseUrl, type ByokProviderConfig } from '../../core/domain/settings';
import { TranslatorError, type TranslatorPort } from '../../core/ports/TranslatorPort';

export const BYOK_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 500;

export function buildTranslationSystemPrompt(
  sourceLang: string,
  targetLang: string,
): string {
  return [
    `You are a dictionary API. For the given ${sourceLang} text, return JSON:`,
    `{"senses":[{"pos":"noun|verb|adjective|adverb|phrase|other","glosses":["translation in ${targetLang}", ...]}]}`,
    'Rules: 1-4 senses max; 1-4 glosses per sense; glosses must be natural',
    `${targetLang}; include the part of speech; if the text is a phrase, return one sense`,
    'with pos "phrase".',
  ].join(' ');
}

/** Strips code fences and trims to the outermost JSON object before parsing. */
export function extractJsonPayload(content: string): string | null {
  const trimmed = content.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  return withoutFence.slice(start, end + 1);
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: unknown } }>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * OpenAI-compatible chat-completions translator (OpenAI, DeepSeek, OpenRouter, or a
 * self-hosted endpoint). Every call is made from the background worker only.
 */
export class ByokOpenAiTranslator implements TranslatorPort {
  readonly name: string;

  constructor(
    private readonly config: ByokProviderConfig,
    private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
    private readonly timeoutMs: number = BYOK_TIMEOUT_MS,
  ) {
    this.name = config.label || 'BYOK';
  }

  async isAvailable(): Promise<boolean> {
    return (
      this.config.kind === 'openai-compatible' &&
      this.config.apiKey.trim().length > 0 &&
      isValidProviderBaseUrl(this.config.baseUrl) &&
      this.config.model.trim().length > 0
    );
  }

  async translate(text: string, sourceLang: string, targetLang: string): Promise<Sense[]> {
    const endpoint = `${this.config.baseUrl.trim().replace(/\/+$/, '')}/chat/completions`;
    const body = JSON.stringify({
      model: this.config.model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildTranslationSystemPrompt(sourceLang, targetLang) },
        { role: 'user', content: text },
      ],
    });

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      authorization: `Bearer ${this.config.apiKey}`,
      ...(this.config.extraHeaders ?? {}),
    };

    const response = await this.request(endpoint, body, headers);
    if (!response.ok) {
      throw await this.mapHttpError(response);
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new TranslatorError('translation-parse', 'The provider returned no text');
    }

    const json = extractJsonPayload(content);
    if (json === null) {
      throw new TranslatorError('translation-parse', 'The provider did not return JSON');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new TranslatorError('translation-parse', 'The provider returned invalid JSON');
    }

    const senses = sanitizeSenses((parsed as { senses?: unknown }).senses);
    if (senses.length === 0) {
      throw new TranslatorError('translation-parse', 'The provider returned no usable senses');
    }
    return senses;
  }

  /** One retry on network failure; a timeout is not retried (it already burned 30 s). */
  private async request(
    endpoint: string,
    body: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        return await this.fetchImpl(endpoint, {
          method: 'POST',
          headers,
          body,
          signal: controller.signal,
        });
      } catch (cause) {
        if (controller.signal.aborted) {
          throw new TranslatorError(
            'translation-timeout',
            `No response from ${this.name} within ${Math.round(this.timeoutMs / 1000)} s`,
          );
        }
        if (attempt === 1) {
          throw new TranslatorError(
            'translation-network',
            cause instanceof Error ? cause.message : 'Network request failed',
          );
        }
        await sleep(RETRY_DELAY_MS);
      } finally {
        clearTimeout(timeout);
      }
    }

    /* c8 ignore next -- loop always returns or throws */
    throw new TranslatorError('translation-network', 'Network request failed');
  }

  private async mapHttpError(response: Response): Promise<TranslatorError> {
    if (response.status === 401 || response.status === 403) {
      return new TranslatorError('translation-auth', `Check your ${this.name} API key`);
    }
    if (response.status === 429) {
      return new TranslatorError('translation-rate-limited', `${this.name} is rate limiting`);
    }
    const detail = await response.text().catch(() => '');
    return new TranslatorError(
      'translation-network',
      detail.length > 0 && detail.length < 200 ? detail : `HTTP ${response.status}`,
    );
  }
}
