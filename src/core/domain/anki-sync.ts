import { normalizeTerm } from '../matching/normalize';
import type { AnkiCardInfo } from './AnkiNote';
import { KNOWN_INTERVAL_DAYS } from './cardState';
import type { CardState, FSRSCardData, Pos } from './VocabCard';
import { POS_VALUES } from './VocabCard';

/**
 * Two-way sync vocabulary: identity round-tripping, Anki state mapping and the one
 * conflict rule. Kept pure and framework-free so the engine and specs can share it.
 */

/**
 * Parentheses and backslashes in a lemma are escaped before the pos suffix is appended.
 * That is what makes `parseAnkiFront(serializeAnkiFront(lemma, pos))` exact even when
 * the headword itself ends in something that looks like a part of speech.
 */
function escapeHeadword(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function unescapeHeadword(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '\\' && index + 1 < value.length) {
      const next = value[index + 1];
      if (next === '\\' || next === '(' || next === ')') {
        result += next;
        index += 1;
        continue;
      }
    }
    result += char;
  }
  return result;
}

const SUFFIXED_POS = POS_VALUES.filter((pos) => pos !== 'other');
const POS_SUFFIX = new RegExp(`\\s\\((${SUFFIXED_POS.join('|')})\\)$`);

/** Anki dedup key: `lemma (pos)`, with `other` dropping the suffix (context § 5.1). */
export function serializeAnkiFront(lemma: string, pos: Pos): string {
  const headword = escapeHeadword(normalizeTerm(lemma));
  return pos === 'other' ? headword : `${headword} (${pos})`;
}

export interface ParsedAnkiFront {
  lemma: string;
  pos: Pos;
}

/** Inverse of `serializeAnkiFront`; un-tagged notes are treated as `other`. */
export function parseAnkiFront(front: string): ParsedAnkiFront {
  const trimmed = front.trim();
  const match = POS_SUFFIX.exec(trimmed);
  if (match) {
    const rawLemma = trimmed.slice(0, match.index);
    return { lemma: normalizeTerm(unescapeHeadword(rawLemma)), pos: match[1] as Pos };
  }
  return { lemma: normalizeTerm(unescapeHeadword(trimmed)), pos: 'other' };
}

/** Suspended (-1) and buried (-2) cards must not change local scheduling. */
export function isSuspendedQueue(queue: number): boolean {
  return queue === -1 || queue === -2;
}

/** Map an Anki card's queue + interval onto our state machine (Phase 3 § A1.5). */
export function mapAnkiCardState(card: AnkiCardInfo): CardState | null {
  if (isSuspendedQueue(card.queue)) {
    return null;
  }
  if (card.queue === 0) {
    return 'New';
  }
  if (card.queue === 1 || card.queue === 3) {
    return 'Learning';
  }
  if (card.queue === 2) {
    return card.interval >= KNOWN_INTERVAL_DAYS ? 'Known' : 'Learning';
  }
  return null;
}

function ankiFsrsState(queue: number): FSRSCardData['fsrsState'] {
  if (queue === 1) return 1;
  if (queue === 3) return 3;
  if (queue === 2) return 2;
  return 0;
}

/**
 * AnkiConnect does not expose the collection creation day needed to decode a review
 * card's raw `due`. We reconstruct a due date from the card's modification time plus
 * its interval, which preserves ordering and avoids making every pulled card due now.
 */
function ankiDueIso(card: AnkiCardInfo, now: Date): string {
  if (card.queue === 0) {
    return now.toISOString();
  }
  const baseSeconds = card.mod > 0 ? card.mod : Math.floor(now.getTime() / 1000);
  const intervalDays = Math.max(0, card.interval);
  return new Date((baseSeconds + intervalDays * 86_400) * 1000).toISOString();
}

/** Convert one Anki card into a usable local schedule. */
export function ankiCardToFsrs(card: AnkiCardInfo, now: Date): FSRSCardData {
  return {
    due: ankiDueIso(card, now),
    // Anki gives an interval, not an FSRS stability; using the interval as the starting
    // stability is the least surprising bridge until the next local review.
    stability: Math.max(0, card.interval),
    difficulty: 5,
    scheduledDays: Math.max(0, card.interval),
    learningSteps: card.queue === 1 || card.queue === 3 ? 1 : 0,
    reps: Math.max(0, card.reps),
    lapses: Math.max(0, card.lapses),
    lastReview:
      card.queue === 0 || card.mod <= 0 ? null : new Date(card.mod * 1000).toISOString(),
    fsrsState: ankiFsrsState(card.queue),
  };
}

export interface SyncConflictInput {
  /** Latest Wordhord review timestamp for the card, ISO or null. */
  localReviewedAt: string | null;
  /** Anki card modification time (our review proxy), ISO or null. */
  ankiReviewedAt: string | null;
  localUpdatedAt: string;
  ankiUpdatedAt: string;
}

export interface SyncConflictDecision {
  /** Which side owns FSRS state; `none` keeps the local copy. */
  fsrs: 'local' | 'anki' | 'none';
  /** Which side owns card content (translations, context). */
  content: 'local' | 'anki';
  /** Both sides have review history, so one side's state was discarded. */
  conflict: boolean;
  /** The newest timestamps were equal; Anki wins ties by design. */
  tie: boolean;
}

function newest(
  local: string | null,
  anki: string | null,
): { winner: 'local' | 'anki' | 'none'; tie: boolean } {
  if (local === null && anki === null) {
    return { winner: 'none', tie: false };
  }
  if (local === null) {
    return { winner: 'anki', tie: false };
  }
  if (anki === null) {
    return { winner: 'local', tie: false };
  }
  if (local === anki) {
    return { winner: 'anki', tie: true };
  }
  return local > anki ? { winner: 'local', tie: false } : { winner: 'anki', tie: false };
}

/**
 * The single conflict rule (Phase 3 § A1.4): newest review timestamp owns FSRS state;
 * content is last-write-wins by `updatedAt`; ties go to Anki.
 */
export function resolveSyncConflict(input: SyncConflictInput): SyncConflictDecision {
  const review = newest(input.localReviewedAt, input.ankiReviewedAt);
  const content = newest(input.localUpdatedAt, input.ankiUpdatedAt);
  return {
    fsrs: review.winner,
    content: content.winner === 'anki' ? 'anki' : 'local',
    conflict: input.localReviewedAt !== null && input.ankiReviewedAt !== null,
    tie: review.tie || content.tie,
  };
}

/** Parse the note Back field back into ranked translations. */
export function parseAnkiBack(back: string): string[] {
  return back
    .split(';')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

/** Merge surface forms from both sides without duplicating normalized variants. */
export function mergeSurfaceForms(left: string[], right: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const form of [...left, ...right]) {
    const trimmed = form.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const key = normalizeTerm(trimmed);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(trimmed);
  }
  return merged;
}

export interface AnkiSyncSummary {
  pulled: number;
  pushed: number;
  updated: number;
  conflicts: number;
  orphans: number;
  finishedAt: string;
}
