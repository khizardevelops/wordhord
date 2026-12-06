import type { ByokProviderConfig } from '../../core/domain/settings';
import { TtsError, type TtsAudio, type TtsPort } from '../../core/ports/TtsPort';

const TTS_TIMEOUT_MS = 30_000;

interface OpenAiSpeechBody {
  model: string;
  input: string;
  voice: string;
  response_format: 'mp3';
}

/**
 * OpenAI-compatible `/audio/speech` provider. Providers that only serve chat
 * completions (DeepSeek, OpenRouter) answer 404; that is reported as
 * `tts-unsupported` so the UI can say so instead of pretending audio worked.
 */
export class ByokOpenAiTts implements TtsPort {
  readonly name: string;

  constructor(
    private readonly config: ByokProviderConfig,
    private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
    private readonly timeoutMs: number = TTS_TIMEOUT_MS,
    private readonly voice: string = 'alloy',
  ) {
    this.name = config.label || 'BYOK';
  }

  async isAvailable(): Promise<boolean> {
    return Boolean(this.config.apiKey);
  }

  async synthesize(text: string, _lang: string): Promise<TtsAudio> {
    const endpoint = `${this.config.baseUrl.replace(/\/$/, '')}/audio/speech`;
    const body: OpenAiSpeechBody = {
      model: this.config.model,
      input: text,
      voice: this.voice,
      response_format: 'mp3',
    };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.config.apiKey}`,
          ...this.config.extraHeaders,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (response.status === 404 || response.status === 405) {
        throw new TtsError(
          'tts-unsupported',
          `${this.name} has no speech endpoint at /audio/speech`,
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw new TtsError('translation-auth', `Check your ${this.name} API key`);
      }
      if (response.status === 429) {
        throw new TtsError('translation-rate-limited', `${this.name} is rate limiting requests`);
      }
      if (!response.ok) {
        throw new TtsError('translation-network', `${this.name} answered HTTP ${response.status}`);
      }

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength === 0) {
        throw new TtsError('translation-parse', `${this.name} returned empty audio`);
      }
      return {
        bytes: new Uint8Array(buffer),
        mimeType: response.headers.get('content-type') ?? 'audio/mpeg',
      };
    } catch (cause) {
      if (cause instanceof TtsError) {
        throw cause;
      }
      if (controller.signal.aborted) {
        throw new TtsError(
          'translation-timeout',
          `No audio from ${this.name} within ${Math.round(this.timeoutMs / 1000)} s`,
        );
      }
      throw new TtsError(
        'translation-network',
        cause instanceof Error ? cause.message : 'Speech request failed',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
