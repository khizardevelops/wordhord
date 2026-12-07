import { describe, expect, it } from 'vitest';
import {
  KNOWN_INTERVAL_DAYS,
  intervalDaysBetween,
  newFsrsData,
  nextCardState,
  previewReview,
  submitReview,
} from './cardState';
import type { CardState } from './VocabCard';
import type { VocabCard } from './VocabCard';
import type { ReviewGrade } from './ReviewGrade';

const NOW = new Date('2026-03-01T09:00:00.000Z');

function makeCard(overrides: Partial<VocabCard> = {}): VocabCard {
  return {
    id: 'card-1',
    languageProfileId: 'profile-1',
    lemma: 'correr',
    pos: 'verb',
    surfaceForms: ['correr'],
    translations: ['to run'],
    context: {
      sentence: 'Me gusta correr por la mañana.',
      sourceUrl: 'https://example.com/article',
      sourceTitle: 'Example',
      capturedAt: NOW.toISOString(),
    },
    state: 'New',
    fsrs: newFsrsData(NOW),
    ankiNoteId: null,
    origin: 'web',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

describe('nextCardState', () => {
  const table: Array<[CardState, ReviewGrade, number, CardState]> = [
    // New card: graduates only when the first interval reaches the boundary.
    ['New', 'Again', 0, 'Learning'],
    ['New', 'Good', 0, 'Learning'],
    ['New', 'Good', 5, 'Learning'],
    ['New', 'Good', 6, 'Known'],
    ['New', 'Easy', 8, 'Known'],
    // Learning card.
    ['Learning', 'Again', 0, 'Learning'],
    ['Learning', 'Good', 1, 'Learning'],
    ['Learning', 'Good', 6, 'Known'],
    ['Learning', 'Easy', 30, 'Known'],
    // Known card: a lapse forgets it, success keeps it.
    ['Known', 'Again', 0, 'Forgotten'],
    ['Known', 'Again', 12, 'Forgotten'],
    ['Known', 'Good', 12, 'Known'],
    ['Known', 'Easy', 40, 'Known'],
    // Forgotten card re-learns by the interval rule.
    ['Forgotten', 'Again', 0, 'Learning'],
    ['Forgotten', 'Good', 2, 'Learning'],
    ['Forgotten', 'Good', 10, 'Known'],
  ];

  for (const [prev, grade, interval, expected] of table) {
    it(`${prev} + ${grade} @ ${interval}d -> ${expected}`, () => {
      expect(nextCardState(prev, grade, interval)).toBe(expected);
    });
  }

  it('treats exactly KNOWN_INTERVAL_DAYS as graduated', () => {
    expect(KNOWN_INTERVAL_DAYS).toBe(6);
    expect(nextCardState('New', 'Good', KNOWN_INTERVAL_DAYS)).toBe('Known');
    expect(nextCardState('New', 'Good', KNOWN_INTERVAL_DAYS - 0.01)).toBe('Learning');
  });
});

describe('intervalDaysBetween', () => {
  it('rounds to whole days and rounds sub-day steps down to 0', () => {
    const from = new Date('2026-03-01T00:00:00.000Z');
    expect(intervalDaysBetween(from, new Date('2026-03-01T00:10:00.000Z'))).toBe(0);
    expect(intervalDaysBetween(from, new Date('2026-03-03T00:00:00.000Z'))).toBe(2);
  });
});

describe('previewReview', () => {
  it('returns a preview for every grade with increasing intervals', () => {
    const previews = previewReview(makeCard(), NOW);

    expect(Object.keys(previews).sort()).toEqual(['Again', 'Easy', 'Good']);
    expect(previews.Again.intervalDays).toBeLessThanOrEqual(previews.Good.intervalDays);
    expect(previews.Good.intervalDays).toBeLessThan(previews.Easy.intervalDays);
    expect(previews.Easy.state).toBe('Known');
    expect(new Date(previews.Easy.due).getTime()).toBeGreaterThan(NOW.getTime());
  });

  it('previews are derived from ts-fsrs, not hand-rolled maths', () => {
    const previews = previewReview(makeCard(), NOW);
    // A brand-new card answered Easy graduates immediately in FSRS (8 days by default).
    expect(previews.Easy.intervalDays).toBeGreaterThanOrEqual(KNOWN_INTERVAL_DAYS);
    expect(previews.Again.intervalDays).toBe(0);
  });
});

describe('submitReview', () => {
  it('applies the grade to the FSRS payload and writes a review log', () => {
    const card = makeCard();
    const result = submitReview(card, 'Easy', NOW, 'inline');

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.card.state).toBe('Known');
    expect(result.value.card.fsrs.reps).toBe(1);
    expect(result.value.card.fsrs.lastReview).toBe(NOW.toISOString());
    expect(result.value.card.updatedAt).toBe(NOW.toISOString());
    expect(result.value.log).toMatchObject({
      cardId: card.id,
      grade: 'Easy',
      prevState: 'New',
      newState: 'Known',
      source: 'inline',
      reviewedAt: NOW.toISOString(),
    });
    expect(result.value.log.scheduledIntervalDays).toBeGreaterThanOrEqual(KNOWN_INTERVAL_DAYS);
  });

  it('keeps sub-day learning steps in Learning state', () => {
    const result = submitReview(makeCard(), 'Good', NOW, 'inline');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.card.state).toBe('Learning');
    expect(result.value.log.scheduledIntervalDays).toBe(0);
  });

  it('rejects an unknown grade without mutating the card', () => {
    const card = makeCard();
    const result = submitReview(card, 'Hard' as ReviewGrade, NOW, 'inline');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('invalid-input');
    expect(card.state).toBe('New');
    expect(card.fsrs.reps).toBe(0);
  });

  it('forgets a known card on Again', () => {
    const card = makeCard({ state: 'Known' });
    const result = submitReview(card, 'Again', NOW, 'dashboard');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.card.state).toBe('Forgotten');
    expect(result.value.log.source).toBe('dashboard');
  });
});
