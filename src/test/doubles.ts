import type { AnkiGatewayPort } from '../core/ports/AnkiGatewayPort';
import type { ProfileRepositoryPort } from '../core/ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../core/ports/VocabRepositoryPort';
import type { AnkiNoteInfo, AnkiConnectionStatus, NewAnkiNote } from '../core/domain/AnkiNote';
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

export class FakeAnkiGateway implements AnkiGatewayPort {
  status: AnkiConnectionStatus = 'ok';
  modelPresent = true;
  readonly notes: NewAnkiNote[] = [];
  nextNoteId = 1000;

  async ping(): Promise<AnkiConnectionStatus> {
    return this.status;
  }

  async findNotes(_deck: string, frontExact: string): Promise<number[]> {
    const index = this.notes.findIndex((note) => note.front === frontExact);
    return index === -1 ? [] : [this.nextNoteId + index];
  }

  async canAddNotes(_deck: string, fronts: string[]): Promise<boolean[]> {
    return fronts.map(() => this.modelPresent);
  }

  async addNotes(notes: NewAnkiNote[]): Promise<Array<number | null>> {
    if (this.status !== 'ok' || !this.modelPresent) {
      return notes.map(() => null);
    }
    return notes.map((note) => {
      this.notes.push(note);
      this.nextNoteId += 1;
      return this.nextNoteId;
    });
  }

  async notesInfo(_ids: number[]): Promise<AnkiNoteInfo[]> {
    return [];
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
