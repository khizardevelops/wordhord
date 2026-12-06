import type { CardState } from './VocabCard';

/** The three grades exposed in the UI. `Hard` is deliberately not offered in v1. */
export const REVIEW_GRADES = ['Again', 'Good', 'Easy'] as const;

export type ReviewGrade = (typeof REVIEW_GRADES)[number];

export function isReviewGrade(value: unknown): value is ReviewGrade {
  return typeof value === 'string' && (REVIEW_GRADES as readonly string[]).includes(value);
}

export type ReviewSource = 'inline' | 'dashboard' | 'anki-sync';

export interface ReviewLog {
  id: string;
  cardId: string;
  grade: ReviewGrade;
  /** ISO 8601 UTC. */
  reviewedAt: string;
  prevState: CardState;
  newState: CardState;
  scheduledIntervalDays: number;
  source: ReviewSource;
}

export interface ReviewPreview {
  due: string;
  intervalDays: number;
  state: CardState;
}

export type ReviewPreviews = Record<ReviewGrade, ReviewPreview>;
