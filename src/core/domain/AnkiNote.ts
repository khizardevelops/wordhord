import type { Pos } from './VocabCard';

export const ANKI_MODEL_NAME = 'WordhordBasic';

export const ANKI_MODEL_FIELDS = [
  'Front',
  'Back',
  'ContextSentence',
  'SourceURL',
  'PartOfSpeech',
] as const;

export interface NewAnkiNote {
  deck: string;
  /** Identity front, e.g. `bank (noun)`. */
  front: string;
  back: string;
  contextSentence: string;
  sourceUrl: string;
  pos: Pos;
}

export interface AnkiNoteInfo {
  noteId: number;
  front: string;
  back: string;
  contextSentence: string;
  sourceUrl: string;
  partOfSpeech: string;
  /** Card ids belonging to the note; our model has exactly one. */
  cards: number[];
  tags: string[];
}

/**
 * The subset of AnkiConnect `cardsInfo` the sync engine needs. `mod` is the card's
 * modification timestamp in Unix seconds and is our proxy for its latest review time
 * (AnkiConnect does not expose the revlog timestamp in `cardsInfo`).
 */
export interface AnkiCardInfo {
  cardId: number;
  noteId: number;
  deckName: string;
  queue: number;
  type: number;
  due: number;
  interval: number;
  reps: number;
  lapses: number;
  mod: number;
}

export type AnkiConnectionStatus = 'ok' | 'cors' | 'down' | 'unknown';
