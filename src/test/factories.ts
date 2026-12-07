import type { LanguageProfile } from '../core/domain/LanguageProfile';
import type { ReviewLog } from '../core/domain/ReviewGrade';
import type { VocabCard } from '../core/domain/VocabCard';

export const TEST_NOW = new Date('2026-05-06T12:00:00.000Z');

export function makeProfile(overrides: Partial<LanguageProfile> = {}): LanguageProfile {
  return {
    id: 'profile-es',
    targetLang: 'es',
    nativeLang: 'en',
    active: true,
    ankiDeck: 'LanguageImmersion::es',
    createdAt: TEST_NOW.toISOString(),
    ...overrides,
  };
}

export function makeCard(overrides: Partial<VocabCard> = {}): VocabCard {
  return {
    id: 'card-bank-noun',
    languageProfileId: 'profile-es',
    lemma: 'bank',
    pos: 'noun',
    surfaceForms: ['bank'],
    translations: ['banco'],
    context: {
      sentence: 'El banco está cerrado.',
      sourceUrl: 'https://example.com/article',
      sourceTitle: 'Example',
      capturedAt: TEST_NOW.toISOString(),
    },
    state: 'New',
    fsrs: {
      due: TEST_NOW.toISOString(),
      stability: 0,
      difficulty: 0,
      scheduledDays: 0,
      learningSteps: 0,
      reps: 0,
      lapses: 0,
      lastReview: null,
      fsrsState: 0,
    },
    ankiNoteId: null,
    origin: 'web',
    ankiPushFailedAt: null,
    createdAt: TEST_NOW.toISOString(),
    updatedAt: TEST_NOW.toISOString(),
    ...overrides,
  };
}

export function makeLog(overrides: Partial<ReviewLog> = {}): ReviewLog {
  return {
    id: 'log-1',
    cardId: 'card-bank-noun',
    grade: 'Good',
    reviewedAt: TEST_NOW.toISOString(),
    prevState: 'New',
    newState: 'Learning',
    scheduledIntervalDays: 0,
    source: 'inline',
    ...overrides,
  };
}
