/**
 * VocabCard entity (context § 5.1). Hexagon centre: no framework or adapter imports.
 */

export type CardState = 'New' | 'Learning' | 'Known' | 'Forgotten';

/** Where a card first entered the local collection. */
export type CardOrigin = 'web' | 'anki' | 'import';

/** The latest two-way-sync outcome shown as a badge in the collection table. */
export type AnkiSyncStatus =
  | 'synced'
  | 'pending-push'
  | 'pull-pending'
  | 'conflict-resolved';

export const POS_VALUES = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other'] as const;

export type Pos = (typeof POS_VALUES)[number];

export function isPos(value: unknown): value is Pos {
  return typeof value === 'string' && (POS_VALUES as readonly string[]).includes(value);
}

/**
 * Persistent FSRS payload. Mirrors the fields `ts-fsrs` needs, with dates serialized
 * as ISO 8601 UTC strings so cards stay JSON-safe for export/import and Dexie indexes
 * stay sortable.
 */
export interface FSRSCardData {
  due: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
  /** ts-fsrs `State` enum value: 0 New, 1 Learning, 2 Review, 3 Relearning. */
  fsrsState: 0 | 1 | 2 | 3;
}

export interface CardContext {
  sentence: string;
  sourceUrl: string;
  sourceTitle: string;
  capturedAt: string;
}

export interface VocabCard {
  id: string;
  languageProfileId: string;
  /** NFC, lowercased, trimmed headword. */
  lemma: string;
  /** Part of speech. Card identity is (languageProfileId, lemma, pos). */
  pos: Pos;
  /** Surface forms actually seen on pages, used for matching only. */
  surfaceForms: string[];
  /** User-selected translations in the native language, ranked. */
  translations: string[];
  /** Sense picked at save time, informational only (never part of identity). */
  senseNote?: string;
  context: CardContext;
  state: CardState;
  fsrs: FSRSCardData;
  ankiNoteId: number | null;
  /** How the card entered the collection; `anki` marks a pulled note. */
  origin: CardOrigin;
  /** Last two-way-sync outcome, absent until the card participates in a sync. */
  ankiSyncStatus?: AnkiSyncStatus;
  /**
   * Set when an Anki push failed, so the card is retried opportunistically on the next
   * successful ping (context § 9.4). Not part of the original § 5.1 field list;
   * required by the failure-mode table in the same document.
   */
  ankiPushFailedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}
