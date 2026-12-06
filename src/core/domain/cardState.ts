/**
 * Card state machine + FSRS scheduling bridge (context § 5.1).
 *
 * This is the only domain file allowed to import from `ts-fsrs`: every scheduling
 * number the extension shows or stores comes from the library, never from hand-rolled
 * decay maths.
 */

import { createEmptyCard, fsrs, Rating, type Card as FsrsCard } from 'ts-fsrs';
import { appError, err, ok, type AppError, type Result } from '../../shared/result';
import { uuidv7 } from '../../shared/ids';
import { REVIEW_GRADES, type ReviewGrade, type ReviewLog, type ReviewPreviews } from './ReviewGrade';
import type { CardState, FSRSCardData, VocabCard } from './VocabCard';
import type { ReviewSource } from './ReviewGrade';

/** Graduation boundary: an interval of 6+ days promotes a card out of Learning. */
export const KNOWN_INTERVAL_DAYS = 6;

const DAY_MS = 86_400_000;

// `satisfies` keeps the literal rating types, so these stay assignable to the
// library's `Grade` parameter (which excludes `Rating.Manual`).
const FSRS_RATING = {
  Again: Rating.Again,
  Good: Rating.Good,
  Easy: Rating.Easy,
} satisfies Record<ReviewGrade, Rating>;

function iso(date: Date): string {
  return date.toISOString();
}

/**
 * Pure state-machine table. The interval is the FSRS-scheduled interval in days for
 * the grade just given (fractional intervals under a day count as 0).
 */
export function nextCardState(
  prevState: CardState,
  grade: ReviewGrade,
  intervalDays: number,
): CardState {
  const graduated = intervalDays >= KNOWN_INTERVAL_DAYS;

  // A previously known card that is failed moves to Forgotten, whatever the interval.
  if (prevState === 'Known' && grade === 'Again') {
    return 'Forgotten';
  }
  // A known card reviewed successfully stays Known (interval only grows).
  if (prevState === 'Known') {
    return 'Known';
  }
  // New / Learning / Forgotten graduate once the interval passes the boundary.
  return graduated ? 'Known' : 'Learning';
}

function toFsrsCard(data: FSRSCardData): FsrsCard {
  const card: FsrsCard = {
    due: new Date(data.due),
    stability: data.stability,
    difficulty: data.difficulty,
    scheduled_days: data.scheduledDays,
    learning_steps: data.learningSteps,
    reps: data.reps,
    lapses: data.lapses,
    state: data.fsrsState,
  };
  if (data.lastReview !== null) {
    card.last_review = new Date(data.lastReview);
  }
  return card;
}

function fromFsrsCard(card: FsrsCard): FSRSCardData {
  return {
    due: iso(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ? iso(card.last_review) : null,
    fsrsState: card.state,
  };
}

export function newFsrsData(now: Date): FSRSCardData {
  return fromFsrsCard(createEmptyCard(now));
}

/**
 * Interval in whole days between two instants. Learning steps shorter than a day
 * collapse to 0, which the state machine treats as "not graduated".
 */
export function intervalDaysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

function scheduledIntervalDays(card: FsrsCard, now: Date): number {
  // `scheduled_days` is the FSRS interval for review cards; on learning cards it is 0
  // while `due` still carries the (sub-day) step, so fall back to the date delta.
  return card.scheduled_days > 0 ? card.scheduled_days : intervalDaysBetween(now, card.due);
}

interface ScheduledReview {
  fsrs: FSRSCardData;
  state: CardState;
  intervalDays: number;
}

function schedule(card: VocabCard, grade: ReviewGrade, now: Date): ScheduledReview {
  const scheduler = fsrs();
  const result = scheduler.next(toFsrsCard(card.fsrs), now, FSRS_RATING[grade]);
  const intervalDays = scheduledIntervalDays(result.card, now);

  return {
    fsrs: fromFsrsCard(result.card),
    state: nextCardState(card.state, grade, intervalDays),
    intervalDays,
  };
}

/** Interval previews for the three grade buttons, computed by ts-fsrs. */
export function previewReview(card: VocabCard, now: Date): ReviewPreviews {
  const previews = {} as ReviewPreviews;
  for (const grade of REVIEW_GRADES) {
    const scheduled = schedule(card, grade, now);
    previews[grade] = {
      due: scheduled.fsrs.due,
      intervalDays: scheduled.intervalDays,
      state: scheduled.state,
    };
  }
  return previews;
}

export interface SubmittedReview {
  card: VocabCard;
  log: ReviewLog;
}

/**
 * Apply a grade: new card snapshot + the review log row, both ready to persist.
 * The caller owns persistence; this function is pure.
 */
export function submitReview(
  card: VocabCard,
  grade: ReviewGrade,
  now: Date,
  source: ReviewSource,
): Result<SubmittedReview, AppError> {
  if (!REVIEW_GRADES.includes(grade)) {
    return err(appError('invalid-input', `Unknown review grade: ${String(grade)}`));
  }

  const scheduled = schedule(card, grade, now);

  const updated: VocabCard = {
    ...card,
    state: scheduled.state,
    fsrs: scheduled.fsrs,
    updatedAt: iso(now),
  };

  const log: ReviewLog = {
    id: uuidv7(now),
    cardId: card.id,
    grade,
    reviewedAt: iso(now),
    prevState: card.state,
    newState: scheduled.state,
    scheduledIntervalDays: scheduled.intervalDays,
    source,
  };

  return ok({ card: updated, log });
}
