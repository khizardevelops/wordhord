/**
 * LanguageProfile entity (context § 5.2).
 */

/** Per-profile two-way Anki sync choices (Phase 3 § A1.3 / A1.7). */
export interface ProfileSyncConfig {
  /** Pull notes and review state from Anki during a poll. */
  pull: boolean;
  /** Push Wordhord content and review metadata (not fake reviews) to Anki. */
  pushGrades: boolean;
  /**
   * Optional, explicit consent to let Wordhord's schedule overwrite Anki's card
   * due/interval. Off by default; Anki's scheduler stays authoritative otherwise.
   */
  adoptSchedule: boolean;
}

export const DEFAULT_PROFILE_SYNC: ProfileSyncConfig = {
  pull: true,
  pushGrades: true,
  adoptSchedule: false,
};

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
  /** Optional so profiles created before Phase 3 keep working. */
  sync?: ProfileSyncConfig;
  /** ISO 8601 UTC completion time of the last successful poll. */
  lastSyncedAt?: string | null;
}

export function syncConfigFor(profile: LanguageProfile): ProfileSyncConfig {
  return { ...DEFAULT_PROFILE_SYNC, ...profile.sync };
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
  sync?: ProfileSyncConfig;
}): LanguageProfile {
  const targetLang = input.targetLang.trim();
  return {
    id: input.id,
    targetLang,
    nativeLang: input.nativeLang.trim(),
    active: input.active ?? false,
    ankiDeck: input.ankiDeck?.trim() || defaultAnkiDeck(targetLang),
    createdAt: input.createdAt,
    sync: input.sync ?? { ...DEFAULT_PROFILE_SYNC },
  };
}
