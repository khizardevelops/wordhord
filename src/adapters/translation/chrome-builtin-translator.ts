import type { Sense } from '../../core/domain/Sense';
import { TranslatorError, type TranslatorPort } from '../../core/ports/TranslatorPort';

/**
 * Chrome can leave `Translator.create()` pending forever while it waits for an
 * on-device model that is not installed (or cannot be downloaded). Without a bound the
 * popover would sit on "translating…" with no result and no fallback link.
 */
const BUILTIN_TIMEOUT_MS = 10_000;

function translatorApi(): ChromeTranslatorStatic | undefined {
  return (globalThis as { Translator?: ChromeTranslatorStatic }).Translator;
}

function withTimeout<T>(work: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new TranslatorError('translation-timeout', message)),
      BUILTIN_TIMEOUT_MS,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (cause: unknown) => {
        clearTimeout(timer);
        reject(cause);
      },
    );
  });
}

/**
 * Chrome's on-device Translator API. It returns one plain string with no part of speech,
 * so the result is mapped to a single `other` sense.
 */
export class ChromeBuiltinTranslator implements TranslatorPort {
  readonly name = 'built-in';

  async isAvailable(): Promise<boolean> {
    return translatorApi() !== undefined;
  }

  async translate(text: string, sourceLang: string, targetLang: string): Promise<Sense[]> {
    const api = translatorApi();
    if (!api) {
      throw new TranslatorError(
        'translator-unavailable',
        'The built-in translator is not available in this browser',
      );
    }

    const options = { sourceLanguage: sourceLang, targetLanguage: targetLang };
    let availability: Awaited<ReturnType<ChromeTranslatorStatic['availability']>>;
    try {
      availability = await api.availability(options);
    } catch {
      throw new TranslatorError(
        'translator-unavailable',
        `The built-in translator does not support ${sourceLang} → ${targetLang}`,
      );
    }

    if (availability === 'unavailable') {
      throw new TranslatorError(
        'translator-unavailable',
        `The built-in translator cannot translate ${sourceLang} → ${targetLang}`,
      );
    }

    // Never let a read-time translation silently start a large model download. The user
    // approves downloads in Settings → Translation (Solution C in the Phase 4 memo).
    if (availability === 'downloadable' || availability === 'downloading') {
      throw new TranslatorError(
        'translator-unavailable',
        availability === 'downloading'
          ? `The built-in ${sourceLang} → ${targetLang} model is still downloading. Try again when it finishes.`
          : `The built-in ${sourceLang} → ${targetLang} model is not downloaded. Open Settings → Translation to download it.`,
      );
    }

    let instance: ChromeTranslatorInstance | null = null;
    let finished = false;
    // A create() that loses the race still resolves eventually; destroy it then.
    const creation = api.create(options);
    creation.then(
      (created) => {
        if (finished) {
          created.destroy();
        }
      },
      () => {
        // Failure is reported by the awaited promise below.
      },
    );

    try {
      instance = await withTimeout(
        creation,
        'The built-in translator did not start in time. Install the language pack or add a provider in Settings.',
      );
      const result = await withTimeout(
        instance.translate(text),
        'The built-in translator did not answer in time. Try again or add a provider in Settings.',
      );
      const gloss = result.trim();
      return gloss.length > 0 ? [{ pos: 'other', glosses: [gloss] }] : [];
    } catch (cause) {
      if (cause instanceof TranslatorError) {
        throw cause;
      }
      throw new TranslatorError('translator-unavailable', 'The built-in translator failed');
    } finally {
      finished = true;
      try {
        instance?.destroy();
      } catch {
        // Already destroyed or never created.
      }
    }
  }
}
