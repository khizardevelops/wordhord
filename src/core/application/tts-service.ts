import { TtsError, type TtsPort } from '../ports/TtsPort';

export interface TtsResult {
  provider: 'builtin' | 'byok';
  providerName: string;
  /** Present for BYOK audio; absent when the caller must use `speechSynthesis`. */
  audioBase64?: string;
  mimeType?: string;
}

interface CacheEntry {
  result: TtsResult;
}

/**
 * Picks the first available provider (BYOK → built-in), with a session-only LRU for
 * synthesized audio. Audio is never persisted (context § 9 / phase 2 § 6.4).
 */
export class TtsService {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly providers: { byok: TtsPort | null; builtin: TtsPort | null },
    private readonly maxEntries = 24,
  ) {}

  async status(): Promise<{ providerName: string; builtinAvailable: boolean; byokConfigured: boolean }> {
    const [byokAvailable, builtinAvailable] = await Promise.all([
      this.providers.byok ? this.providers.byok.isAvailable() : Promise.resolve(false),
      this.providers.builtin ? this.providers.builtin.isAvailable() : Promise.resolve(false),
    ]);
    return {
      providerName: byokAvailable ? (this.providers.byok?.name ?? 'BYOK') : 'built-in',
      builtinAvailable,
      byokConfigured: byokAvailable,
    };
  }

  async speak(text: string, lang: string): Promise<TtsResult> {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      throw new TtsError('tts-unavailable', 'Nothing to speak');
    }

    const failures: TtsError[] = [];
    for (const provider of [this.providers.byok, this.providers.builtin]) {
      if (!provider || !(await provider.isAvailable())) {
        continue;
      }

      const key = `${provider.name}|${lang}|${trimmed}`;
      const cached = this.cache.get(key);
      if (cached) {
        // Refresh recency.
        this.cache.delete(key);
        this.cache.set(key, cached);
        return cached.result;
      }

      try {
        const audio = await provider.synthesize(trimmed, lang);
        const result: TtsResult = audio
          ? {
              provider: provider === this.providers.byok ? 'byok' : 'builtin',
              providerName: provider.name,
              audioBase64: bytesToBase64(audio.bytes),
              mimeType: audio.mimeType,
            }
          : {
              provider: provider === this.providers.byok ? 'byok' : 'builtin',
              providerName: provider.name,
            };
        this.remember(key, { result });
        return result;
      } catch (cause) {
        failures.push(
          cause instanceof TtsError
            ? cause
            : new TtsError('tts-unavailable', cause instanceof Error ? cause.message : 'Speech failed'),
        );
      }
    }

    throw (
      failures[0] ??
      new TtsError('tts-unavailable', 'No speech provider is available. Add a key in Settings.')
    );
  }

  /** Exposed for tests; production keeps the cache internal. */
  cacheSize(): number {
    return this.cache.size;
  }

  private remember(key: string, entry: CacheEntry): void {
    this.cache.delete(key);
    this.cache.set(key, entry);
    while (this.cache.size > this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) {
        return;
      }
      this.cache.delete(oldest);
    }
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}
