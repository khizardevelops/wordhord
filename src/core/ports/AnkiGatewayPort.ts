import type { AnkiConnectionStatus, AnkiNoteInfo, NewAnkiNote } from '../domain/AnkiNote';

/** Outbound AnkiConnect port (context § 4). Background-only HTTP. */
export interface AnkiGatewayPort {
  ping(): Promise<AnkiConnectionStatus>;
  findNotes(deck: string, frontExact: string): Promise<number[]>;
  canAddNotes(deck: string, fronts: string[]): Promise<boolean[]>;
  addNotes(notes: NewAnkiNote[]): Promise<Array<number | null>>;
  notesInfo(ids: number[]): Promise<AnkiNoteInfo[]>;
  deckNames(): Promise<string[]>;
  /** True when the `WordhordBasic` note type exists in the user's collection. */
  hasNoteModel(): Promise<boolean>;
  /** Explicit, user-initiated note-type creation (never automatic). */
  createNoteModel(): Promise<void>;
}
