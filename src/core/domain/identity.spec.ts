import { describe, expect, it } from 'vitest';
import {
  ankiFront,
  canonicalLemma,
  cardIdentityKey,
  identityKey,
  matcherPatternsForCard,
  withSurfaceForm,
} from './identity';
import type { VocabCard } from './VocabCard';

function card(overrides: Partial<VocabCard> = {}): VocabCard {
  return {
    id: 'c1',
    languageProfileId: 'p1',
    lemma: 'bank',
    pos: 'noun',
    surfaceForms: ['bank'],
    translations: ['banco'],
    context: { sentence: '', sourceUrl: '', sourceTitle: '', capturedAt: '' },
    state: 'New',
    fsrs: {
      due: '2026-01-01T00:00:00.000Z',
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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('identityKey', () => {
  it('separates homographs by part of speech', () => {
    expect(identityKey('p1', 'bank', 'noun')).not.toBe(identityKey('p1', 'bank', 'verb'));
  });

  it('separates the same word across language profiles', () => {
    expect(identityKey('p1', 'bank', 'noun')).not.toBe(identityKey('p2', 'bank', 'noun'));
  });

  it('folds case and NFC variants to the same identity', () => {
    expect(identityKey('p1', 'BANK', 'noun')).toBe(identityKey('p1', 'bank', 'noun'));
    expect(identityKey('p1', '  Correr  ', 'verb')).toBe(identityKey('p1', 'correr', 'verb'));
    // decomposed "e" + combining acute vs precomposed "é"
    expect(identityKey('p1', 'cafe\u0301', 'noun')).toBe(identityKey('p1', 'café', 'noun'));
  });

  it('builds the key from a card', () => {
    expect(cardIdentityKey(card())).toBe(identityKey('p1', 'bank', 'noun'));
  });
});

describe('ankiFront', () => {
  it('appends the part of speech for known POS values', () => {
    expect(ankiFront('bank', 'noun')).toBe('bank (noun)');
    expect(ankiFront('correr', 'verb')).toBe('correr (verb)');
  });

  it('drops the suffix for `other`', () => {
    expect(ankiFront('correr', 'other')).toBe('correr');
  });

  it('normalizes the headword', () => {
    expect(ankiFront('  BANK ', 'noun')).toBe('bank (noun)');
  });
});

describe('canonicalLemma', () => {
  it('returns the NFC, lowercased, trimmed form', () => {
    expect(canonicalLemma('  Correr ')).toBe('correr');
    expect(canonicalLemma('Cafe\u0301')).toBe('café');
  });
});

describe('withSurfaceForm', () => {
  it('appends a new variant', () => {
    expect(withSurfaceForm(['bank'], 'banks')).toEqual(['bank', 'banks']);
  });

  it('does not duplicate case variants', () => {
    expect(withSurfaceForm(['bank'], 'BANK')).toEqual(['bank']);
  });

  it('ignores blank input', () => {
    expect(withSurfaceForm(['bank'], '   ')).toEqual(['bank']);
  });
});

describe('matcherPatternsForCard', () => {
  it('includes the lemma and every surface form, deduplicated', () => {
    const patterns = matcherPatternsForCard(
      card({ surfaceForms: ['bank', 'banks', 'BANK', ' '] }),
    );
    expect(patterns).toEqual(['bank', 'banks']);
  });
});
