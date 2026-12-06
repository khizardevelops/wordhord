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
}

export type AnkiConnectionStatus = 'ok' | 'cors' | 'down' | 'unknown';
