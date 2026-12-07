import { describe, expect, it } from 'vitest';
import type { AnkiCardInfo } from '../../core/domain/AnkiNote';
import { ankiCardToFsrs, mapAnkiCardState } from '../../core/domain/anki-sync';

const NOW = new Date('2026-05-06T12:00:00.000Z');

function card(overrides: Partial<AnkiCardInfo> = {}): AnkiCardInfo {
  return {
    cardId: 1,
    noteId: 10,
    deckName: 'LanguageImmersion::es',
    queue: 2,
    type: 2,
    due: 100,
    interval: 10,
    reps: 4,
    lapses: 1,
    mod: Math.floor(NOW.getTime() / 1000),
    ...overrides,
  };
}

describe('Anki state mapping', () => {
  it('maps every queue/interval combination the phase table names', () => {
    expect(mapAnkiCardState(card({ queue: 0, interval: 0 }))).toBe('New');
    expect(mapAnkiCardState(card({ queue: 1, interval: 0 }))).toBe('Learning');
    expect(mapAnkiCardState(card({ queue: 3, interval: 1 }))).toBe('Learning');
    expect(mapAnkiCardState(card({ queue: 2, interval: 5 }))).toBe('Learning');
    expect(mapAnkiCardState(card({ queue: 2, interval: 6 }))).toBe('Known');
    expect(mapAnkiCardState(card({ queue: 2, interval: 40 }))).toBe('Known');
  });

  it('leaves suspended and buried cards untouched', () => {
    expect(mapAnkiCardState(card({ queue: -1 }))).toBeNull();
    expect(mapAnkiCardState(card({ queue: -2 }))).toBeNull();
  });

  it('maps queues onto ts-fsrs state values', () => {
    expect(ankiCardToFsrs(card({ queue: 0 }), NOW).fsrsState).toBe(0);
    expect(ankiCardToFsrs(card({ queue: 1 }), NOW).fsrsState).toBe(1);
    expect(ankiCardToFsrs(card({ queue: 2 }), NOW).fsrsState).toBe(2);
    expect(ankiCardToFsrs(card({ queue: 3 }), NOW).fsrsState).toBe(3);
  });

  it('copies reps, lapses, last review and interval into FSRS data', () => {
    const fsrs = ankiCardToFsrs(card({ interval: 12, reps: 7, lapses: 2 }), NOW);
    expect(fsrs.scheduledDays).toBe(12);
    expect(fsrs.stability).toBe(12);
    expect(fsrs.reps).toBe(7);
    expect(fsrs.lapses).toBe(2);
    expect(fsrs.lastReview).toBe(NOW.toISOString());
    expect(fsrs.due > NOW.toISOString()).toBe(true);
  });

  it('does not make a new card due in the past', () => {
    const fsrs = ankiCardToFsrs(card({ queue: 0, interval: 0, mod: 0 }), NOW);
    expect(fsrs.due).toBe(NOW.toISOString());
  });
});
