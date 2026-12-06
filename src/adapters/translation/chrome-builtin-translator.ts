import type { Sense } from '../../core/domain/Sense';
import { TranslatorError, type TranslatorPort } from '../../core/ports/TranslatorPort';

function translatorApi(): ChromeTranslatorStatic | undefined {
  return (globalThis as { Translator?: ChromeTranslatorStatic }).Translator;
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

    let instance: ChromeTranslatorInstance | null = null;
    try {
      instance = await api.create(options);
      const result = await instance.translate(text);
      const gloss = result.trim();
      return gloss.length > 0 ? [{ pos: 'other', glosses: [gloss] }] : [];
    } catch {
      throw new TranslatorError('translator-unavailable', 'The built-in translator failed');
    } finally {
      instance?.destroy();
    }
  }
}
