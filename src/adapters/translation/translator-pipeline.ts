import type { Sense } from '../../core/domain/Sense';
import { TranslatorError, type TranslatorPort } from '../../core/ports/TranslatorPort';

export interface PipelineProviders {
  byok: TranslatorPort | null;
  builtin: TranslatorPort | null;
}

/**
 * Order: BYOK (when configured) → built-in Translator → typed error with an external
 * link fallback in the popover. `name` always reflects the provider that answered (or
 * last failed), which is what the popover footer shows.
 */
export class TranslatorPipeline implements TranslatorPort {
  private lastProvider = 'none';

  constructor(private readonly providers: PipelineProviders) {}

  get name(): string {
    return this.lastProvider;
  }

  async isAvailable(): Promise<boolean> {
    for (const provider of [this.providers.byok, this.providers.builtin]) {
      if (provider && (await provider.isAvailable())) {
        return true;
      }
    }
    return false;
  }

  async translate(text: string, sourceLang: string, targetLang: string): Promise<Sense[]> {
    const failures: TranslatorError[] = [];

    for (const provider of [this.providers.byok, this.providers.builtin]) {
      if (!provider) {
        continue;
      }
      if (!(await provider.isAvailable())) {
        continue;
      }

      try {
        const senses = await provider.translate(text, sourceLang, targetLang);
        if (senses.length > 0) {
          this.lastProvider = provider.name;
          return senses;
        }
        failures.push(
          new TranslatorError('translation-parse', `${provider.name} returned no senses`),
        );
      } catch (cause) {
        failures.push(
          cause instanceof TranslatorError
            ? cause
            : new TranslatorError(
                'translation-network',
                cause instanceof Error ? cause.message : 'Translation failed',
              ),
        );
      }
      this.lastProvider = provider.name;
    }

    this.lastProvider = failures.length > 0 ? this.lastProvider : 'none';
    throw (
      failures[0] ??
      new TranslatorError(
        'translator-unavailable',
        'No translation provider is configured. Add one in Settings.',
      )
    );
  }
}
