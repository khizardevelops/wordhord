import type {
  AnkiCardInfo,
  AnkiConnectionStatus,
  AnkiNoteInfo,
  NewAnkiNote,
} from '../domain/AnkiNote';

/** Outbound AnkiConnect port (context § 4). Background-only HTTP. */
export interface AnkiGatewayPort {
  ping(): Promise<AnkiConnectionStatus>;
  findNotes(deck: string, frontExact: string): Promise<number[]>;
  /** Every note id in a deck, used by the full/incremental sync pass. */
  findNotesInDeck(deck: string): Promise<number[]>;
  canAddNotes(deck: string, fronts: string[]): Promise<boolean[]>;
  addNotes(notes: NewAnkiNote[]): Promise<Array<number | null>>;
  notesInfo(ids: number[]): Promise<AnkiNoteInfo[]>;
  cardsInfo(ids: number[]): Promise<AnkiCardInfo[]>;
  /** Replace the content fields of one existing note (never creates a review). */
  updateNoteFields(noteId: number, fields: Record<string, string>): Promise<void>;
  /** Add tags to existing notes; idempotent on Anki's side. */
  addNoteTags(noteIds: number[], tags: string[]): Promise<void>;
  /** Opt-in only: overwrite a card's Anki due/interval with Wordhord's schedule. */
  setSpecificValueOfCard(cardId: number, keys: string[], newValues: string[]): Promise<void>;
  deckNames(): Promise<string[]>;
  /** True when the `WordhordBasic` note type exists in the user's collection. */
  hasNoteModel(): Promise<boolean>;
  /** Explicit, user-initiated note-type creation (never automatic). */
  createNoteModel(): Promise<void>;
}
