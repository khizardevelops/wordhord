import { previewReview } from '../../../core/domain/cardState';
import type { ReviewGrade, ReviewPreviews } from '../../../core/domain/ReviewGrade';
import type { VocabCard } from '../../../core/domain/VocabCard';

/** How many not-yet-due cards "review ahead" may pull in (phase 2 § 4.5). */
export const REVIEW_AHEAD_LIMIT = 20;

export interface SessionOptions {
  ahead?: boolean;
  now?: Date;
  limit?: number;
}

/**
 * Due cards first, newest due first (most overdue at the top). "Review ahead" appends up
 * to 20 cards that are not due yet, soonest due first. Grading is always plain FSRS.
 */
export function buildQueue(cards: readonly VocabCard[], options: SessionOptions = {}): VocabCard[] {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const limit = options.limit ?? Number.POSITIVE_INFINITY;

  const due = cards
    .filter((card) => card.fsrs.due <= nowIso)
    .sort((a, b) => b.fsrs.due.localeCompare(a.fsrs.due));

  const ahead = options.ahead
    ? cards
        .filter((card) => card.fsrs.due > nowIso)
        .sort((a, b) => a.fsrs.due.localeCompare(b.fsrs.due))
        .slice(0, REVIEW_AHEAD_LIMIT)
    : [];

  return [...due, ...ahead].slice(0, limit);
}

export function previewsFor(card: VocabCard, now: Date = new Date()): ReviewPreviews {
  return previewReview(card, now);
}

export interface GradedCard {
  cardId: string;
  grade: ReviewGrade;
  /** Interval FSRS scheduled for this grade, in days. */
  intervalDays: number;
}

export interface SessionState {
  readonly queue: VocabCard[];
  readonly index: number;
  readonly graded: GradedCard[];
  readonly flipped: boolean;
}

export function createSession(queue: VocabCard[]): SessionState {
  return { queue, index: 0, graded: [], flipped: false };
}

export function currentCard(state: SessionState): VocabCard | null {
  return state.queue[state.index] ?? null;
}

export function flip(state: SessionState): SessionState {
  return state.flipped ? state : { ...state, flipped: true };
}

export function counters(state: SessionState): { remaining: number; done: number; total: number } {
  const total = state.queue.length;
  const done = state.graded.length;
  return { remaining: Math.max(total - done, 0), done, total };
}

export function recordGrade(
  state: SessionState,
  grade: ReviewGrade,
  intervalDays: number,
): SessionState {
  const card = currentCard(state);
  if (!card) {
    return state;
  }
  return {
    ...state,
    index: state.index + 1,
    flipped: false,
    graded: [...state.graded, { cardId: card.id, grade, intervalDays }],
  };
}

export interface SessionSummary {
  graded: number;
  again: number;
  accuracy: number;
  /** Longest run of Good/Easy grades inside the session. */
  streak: number;
}

export function summarize(state: SessionState): SessionSummary {
  const graded = state.graded.length;
  const again = state.graded.filter((entry) => entry.grade === 'Again').length;
  let streak = 0;
  let best = 0;
  for (const entry of state.graded) {
    if (entry.grade === 'Again') {
      streak = 0;
    } else {
      streak += 1;
      best = Math.max(best, streak);
    }
  }
  return {
    graded,
    again,
    accuracy: graded === 0 ? 0 : Math.round(((graded - again) / graded) * 100),
    streak: best,
  };
}

/** True when the profile has nothing due and the user asked for a normal session. */
export function nextDueIn(cards: readonly VocabCard[], now: Date = new Date()): string | null {
  const future = cards
    .map((card) => card.fsrs.due)
    .filter((due) => due > now.toISOString())
    .sort((a, b) => a.localeCompare(b))[0];
  if (!future) {
    return null;
  }
  const deltaMs = new Date(future).getTime() - now.getTime();
  const hours = Math.ceil(deltaMs / 3_600_000);
  if (hours < 1) {
    return '<1h';
  }
  if (hours < 48) {
    return `${hours}h`;
  }
  return `${Math.ceil(hours / 24)}d`;
}
