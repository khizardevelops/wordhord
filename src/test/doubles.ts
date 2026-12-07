import type { AnkiGatewayPort } from '../core/ports/AnkiGatewayPort';
import type { ProfileRepositoryPort } from '../core/ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../core/ports/VocabRepositoryPort';
import type {
  AnkiCardInfo,
  AnkiNoteInfo,
  AnkiConnectionStatus,
  NewAnkiNote,
} from '../core/domain/AnkiNote';
import type { ExportBlob, ImportMode, ImportSummary } from '../core/domain/ExportBlob';
import { EXPORT_FORMAT, EXPORT_VERSION } from '../core/domain/ExportBlob';
import type { LanguageProfile } from '../core/domain/LanguageProfile';
import type { ReviewLog } from '../core/domain/ReviewGrade';
import type { VocabCard } from '../core/domain/VocabCard';
import type { AnkiPushResult } from '../shared/protocol';
import type { AnkiPushPort } from '../core/ports/AnkiPushPort';
import { DuplicateCardError } from '../adapters/persistence/errors';
import { identityKey } from '../core/domain/identity';

export class InMemoryVocabRepository implements VocabRepositoryPort {
  readonly cards = new Map<string, VocabCard>();
  readonly logs: ReviewLog[] = [];

  async getCard(id: string): Promise<VocabCard | null> {
    return this.cards.get(id) ?? null;
  }

  async findCardByIdentity(
    languageProfileId: string,
    lemma: string,
    pos: string,
  ): Promise<VocabCard | null> {
    const key = identityKey(languageProfileId, lemma, pos as VocabCard['pos']);
    for (const card of this.cards.values()) {
      if (identityKey(card.languageProfileId, card.lemma, card.pos) === key) {
        return card;
      }
    }
    return null;
  }

  async listCards(languageProfileId: string): Promise<VocabCard[]> {
    return [...this.cards.values()].filter(
      (card) => card.languageProfileId === languageProfileId,
    );
  }

  async dueCards(languageProfileId: string, now: Date): Promise<VocabCard[]> {
    const nowIso = now.toISOString();
    return (await this.listCards(languageProfileId))
      .filter((card) => card.fsrs.due <= nowIso)
      .sort((a, b) => a.fsrs.due.localeCompare(b.fsrs.due));
  }

  async putCard(card: VocabCard): Promise<void> {
    for (const [id, existing] of this.cards) {
      if (id === card.id) continue;
      if (
        identityKey(existing.languageProfileId, existing.lemma, existing.pos) ===
        identityKey(card.languageProfileId, card.lemma, card.pos)
      ) {
        throw new DuplicateCardError(identityKey(card.languageProfileId, card.lemma, card.pos));
      }
    }
    this.cards.set(card.id, card);
  }

  async deleteCard(id: string): Promise<void> {
    this.cards.delete(id);
  }

  async listReviewLogs(cardId: string): Promise<ReviewLog[]> {
    return this.logs.filter((log) => log.cardId === cardId);
  }

  async listAllReviewLogs(languageProfileId: string): Promise<ReviewLog[]> {
    const ids = new Set(
      [...this.cards.values()]
        .filter((card) => card.languageProfileId === languageProfileId)
        .map((card) => card.id),
    );
    return this.logs.filter((log) => ids.has(log.cardId));
  }

  async appendReviewLog(log: ReviewLog): Promise<void> {
    this.logs.push(log);
  }

  async getAllBlobs(): Promise<ExportBlob> {
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      profiles: [],
      cards: [...this.cards.values()],
      reviewLogs: [...this.logs],
    };
  }

  async replaceAllFromBlob(blob: ExportBlob): Promise<void> {
    this.cards.clear();
    for (const card of blob.cards) {
      this.cards.set(card.id, card);
    }
  }

  async mergeFromBlob(blob: ExportBlob, mode: ImportMode): Promise<ImportSummary> {
    let updated = 0;
    let skipped = 0;
    for (const card of blob.cards) {
      const current = this.cards.get(card.id);
      if (current && mode === 'skip') {
        skipped += 1;
        continue;
      }
      if (current) {
        updated += 1;
      }
      this.cards.set(card.id, card);
    }
    const knownLogs = new Set(this.logs.map((log) => log.id));
    for (const log of blob.reviewLogs) {
      if (!knownLogs.has(log.id)) {
        this.logs.push(log);
      }
    }
    return { cards: blob.cards.length, profiles: blob.profiles.length, skipped, updated };
  }

  async eraseAll(): Promise<void> {
    this.cards.clear();
    this.logs.length = 0;
  }
}

export class InMemoryProfileRepository implements ProfileRepositoryPort {
  readonly profiles = new Map<string, LanguageProfile>();

  async listProfiles(): Promise<LanguageProfile[]> {
    return [...this.profiles.values()];
  }

  async getProfile(id: string): Promise<LanguageProfile | null> {
    return this.profiles.get(id) ?? null;
  }

  async getActiveProfile(): Promise<LanguageProfile | null> {
    return [...this.profiles.values()].find((profile) => profile.active) ?? null;
  }

  async putProfile(profile: LanguageProfile): Promise<void> {
    if (profile.active) {
      for (const [id, existing] of this.profiles) {
        if (id !== profile.id) {
          this.profiles.set(id, { ...existing, active: false });
        }
      }
    }
    this.profiles.set(profile.id, profile);
  }

  async setActiveProfile(id: string): Promise<LanguageProfile> {
    const target = this.profiles.get(id);
    if (!target) {
      throw new Error(`Unknown language profile: ${id}`);
    }
    for (const [existingId, existing] of this.profiles) {
      this.profiles.set(existingId, { ...existing, active: existingId === id });
    }
    return { ...target, active: true };
  }

  async deleteProfile(id: string): Promise<void> {
    this.profiles.delete(id);
  }
}

export interface FakeAnkiRecord {
  note: NewAnkiNote;
  tags: string[];
}

export class FakeAnkiGateway implements AnkiGatewayPort {
  status: AnkiConnectionStatus = 'ok';
  modelPresent = true;
  readonly records = new Map<number, FakeAnkiRecord>();
  readonly schedules = new Map<number, AnkiCardInfo>();
  readonly updateCalls: Array<{ noteId: number; fields: Record<string, string> }> = [];
  readonly tagCalls: Array<{ noteIds: number[]; tags: string[] }> = [];
  readonly scheduleCalls: Array<{ cardId: number; keys: string[]; newValues: string[] }> = [];
  nextNoteId = 1000;

  get notes(): NewAnkiNote[] {
    return [...this.records.values()].map((record) => record.note);
  }

  seedNote(
    note: NewAnkiNote,
    overrides: Partial<AnkiCardInfo> = {},
    noteId = (this.nextNoteId += 1),
  ): { noteId: number; cardId: number } {
    const cardId = overrides.cardId ?? noteId;
    this.records.set(noteId, { note, tags: [] });
    this.schedules.set(cardId, {
      cardId,
      noteId,
      deckName: note.deck,
      queue: 2,
      type: 2,
      due: 0,
      interval: 6,
      reps: 1,
      lapses: 0,
      mod: 1_700_000_000,
      ...overrides,
    });
    return { noteId, cardId };
  }

  async ping(): Promise<AnkiConnectionStatus> {
    return this.status;
  }

  async findNotes(deck: string, frontExact: string): Promise<number[]> {
    return [...this.records.entries()]
      .filter(([, record]) => record.note.deck === deck && record.note.front === frontExact)
      .map(([noteId]) => noteId);
  }

  async findNotesInDeck(deck: string): Promise<number[]> {
    return [...this.records.entries()]
      .filter(([, record]) => record.note.deck === deck)
      .map(([noteId]) => noteId);
  }

  async canAddNotes(_deck: string, fronts: string[]): Promise<boolean[]> {
    return fronts.map(() => this.modelPresent);
  }

  async addNotes(notes: NewAnkiNote[]): Promise<Array<number | null>> {
    if (this.status !== 'ok' || !this.modelPresent) {
      return notes.map(() => null);
    }
    return notes.map((note) => {
      const noteId = this.seedNote(note, {
        queue: 0,
        type: 0,
        interval: 0,
        reps: 0,
        due: 0,
        mod: 0,
      }).noteId;
      return noteId;
    });
  }

  async notesInfo(ids: number[]): Promise<AnkiNoteInfo[]> {
    return ids.flatMap((noteId) => {
      const record = this.records.get(noteId);
      if (!record) {
        return [];
      }
      const cards = [...this.schedules.values()]
        .filter((schedule) => schedule.noteId === noteId)
        .map((schedule) => schedule.cardId);
      return [
        {
          noteId,
          front: record.note.front,
          back: record.note.back,
          contextSentence: record.note.contextSentence,
          sourceUrl: record.note.sourceUrl,
          partOfSpeech: record.note.pos,
          cards,
          tags: [...record.tags],
        },
      ];
    });
  }

  async cardsInfo(ids: number[]): Promise<AnkiCardInfo[]> {
    return ids.flatMap((cardId) => {
      const schedule = this.schedules.get(cardId);
      return schedule ? [schedule] : [];
    });
  }

  async updateNoteFields(noteId: number, fields: Record<string, string>): Promise<void> {
    this.updateCalls.push({ noteId, fields });
    const record = this.records.get(noteId);
    if (!record) {
      return;
    }
    record.note = {
      ...record.note,
      front: fields.Front ?? record.note.front,
      back: fields.Back ?? record.note.back,
      contextSentence: fields.ContextSentence ?? record.note.contextSentence,
      sourceUrl: fields.SourceURL ?? record.note.sourceUrl,
    };
  }

  async addNoteTags(noteIds: number[], tags: string[]): Promise<void> {
    this.tagCalls.push({ noteIds, tags });
    for (const noteId of noteIds) {
      const record = this.records.get(noteId);
      if (record) {
        record.tags = [...new Set([...record.tags, ...tags])];
      }
    }
  }

  async setSpecificValueOfCard(
    cardId: number,
    keys: string[],
    newValues: string[],
  ): Promise<void> {
    this.scheduleCalls.push({ cardId, keys, newValues });
    const schedule = this.schedules.get(cardId);
    if (schedule) {
      const next = { ...schedule } as unknown as Record<string, unknown>;
      keys.forEach((key, index) => {
        next[key] = newValues[index];
      });
      this.schedules.set(cardId, next as unknown as AnkiCardInfo);
    }
  }

  async deckNames(): Promise<string[]> {
    return ['LanguageImmersion::es'];
  }

  async hasNoteModel(): Promise<boolean> {
    return this.modelPresent;
  }

  async createNoteModel(): Promise<void> {
    this.modelPresent = true;
  }
}

/** Records pushes and reports a configurable outcome. */
export class RecordingAnkiPush implements AnkiPushPort {
  readonly calls: VocabCard[] = [];

  constructor(private readonly outcome: AnkiPushResult = 'pushed') {}

  async pushCard(card: VocabCard): Promise<AnkiPushResult> {
    this.calls.push(card);
    return this.outcome;
  }
}
