/**
 * LanguageProfile entity (context § 5.2).
 */

export interface LanguageProfile {
  id: string;
  /** BCP-47 target language being learned, e.g. "es". */
  targetLang: string;
  /** BCP-47 native language for translations, e.g. "en". */
  nativeLang: string;
  /** At most one profile is active at a time. */
  active: boolean;
  /** Default: `LanguageImmersion::{targetLang}`. */
  ankiDeck: string;
  createdAt: string;
}

export function defaultAnkiDeck(targetLang: string): string {
  return `LanguageImmersion::${targetLang}`;
}

const BCP47_LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

/** Validates a language tag such as `en`, `es-419`, `zh-Hant`. */
export function isValidLanguageTag(value: string): boolean {
  return BCP47_LANGUAGE.test(value.trim());
}

export function createLanguageProfile(input: {
  id: string;
  targetLang: string;
  nativeLang: string;
  createdAt: string;
  active?: boolean;
  ankiDeck?: string;
}): LanguageProfile {
  const targetLang = input.targetLang.trim();
  return {
    id: input.id,
    targetLang,
    nativeLang: input.nativeLang.trim(),
    active: input.active ?? false,
    ankiDeck: input.ankiDeck?.trim() || defaultAnkiDeck(targetLang),
    createdAt: input.createdAt,
  };
}
