import { describe, expect, it } from 'vitest';
import { resolveSyncConflict } from '../../core/domain/anki-sync';

const EARLY = '2026-05-01T10:00:00.000Z';
const LATE = '2026-05-02T10:00:00.000Z';

function decide(overrides: Partial<Parameters<typeof resolveSyncConflict>[0]> = {}) {
  return resolveSyncConflict({
    localReviewedAt: LATE,
    ankiReviewedAt: EARLY,
    localUpdatedAt: LATE,
    ankiUpdatedAt: EARLY,
    ...overrides,
  });
}

describe('sync conflict rule', () => {
  it('gives FSRS state to the newer review timestamp', () => {
    expect(decide().fsrs).toBe('local');
    expect(decide({ localReviewedAt: EARLY, ankiReviewedAt: LATE }).fsrs).toBe('anki');
  });

  it('gives ties to Anki, the older and more fragile system', () => {
    const decision = decide({ localReviewedAt: EARLY, ankiReviewedAt: EARLY });
    expect(decision.fsrs).toBe('anki');
    expect(decision.tie).toBe(true);
  });

  it('treats a one-sided review history as agreement, not a conflict', () => {
    expect(decide({ localReviewedAt: null }).fsrs).toBe('anki');
    expect(decide({ ankiReviewedAt: null }).fsrs).toBe('local');
    expect(decide({ localReviewedAt: null, ankiReviewedAt: null }).fsrs).toBe('none');
  });

  it('reports a conflict only when both sides have review history', () => {
    expect(decide().conflict).toBe(true);
    expect(decide({ localReviewedAt: null }).conflict).toBe(false);
    expect(decide({ ankiReviewedAt: null }).conflict).toBe(false);
  });

  it('merges content last-write-wins by updatedAt, with Anki winning ties', () => {
    expect(decide().content).toBe('local');
    expect(decide({ localUpdatedAt: EARLY, ankiUpdatedAt: LATE }).content).toBe('anki');
    expect(decide({ localUpdatedAt: EARLY, ankiUpdatedAt: EARLY }).content).toBe('anki');
  });

  it('keeps the local copy when neither side has review history', () => {
    const decision = decide({ localReviewedAt: null, ankiReviewedAt: null });
    expect(decision.fsrs).toBe('none');
    expect(decision.conflict).toBe(false);
  });
});
