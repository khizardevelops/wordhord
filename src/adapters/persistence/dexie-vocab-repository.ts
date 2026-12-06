import type { ExportBlob } from '../../core/domain/ExportBlob';
import { EXPORT_FORMAT, EXPORT_VERSION } from '../../core/domain/ExportBlob';
import type { ReviewLog } from '../../core/domain/ReviewGrade';
import type { VocabCard } from '../../core/domain/VocabCard';
import type { VocabRepositoryPort } from '../../core/ports/VocabRepositoryPort';
import { identityKey } from '../../core/domain/identity';
import type { WordhordDatabase } from './db';
import { DuplicateCardError, StorageUnavailableError } from './errors';

function isConstraintError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === 'ConstraintError';
}

/**
 * Dexie implementation of `VocabRepositoryPort`. Identity uniqueness is enforced by the
 * `[languageProfileId+lemma+pos]` compound unique index, and surfaced as a typed
 * `DuplicateCardError` so callers never have to sniff Dexie's error names.
 */
export class DexieVocabRepository implements VocabRepositoryPort {
  constructor(private readonly db: WordhordDatabase) {}

  async getCard(id: string): Promise<VocabCard | null> {
    return (await this.db.cards.get(id)) ?? null;
  }

  async findCardByIdentity(
    languageProfileId: string,
    lemma: string,
    pos: string,
  ): Promise<VocabCard | null> {
    const card = await this.db.cards
      .where('[languageProfileId+lemma+pos]')
      .equals([languageProfileId, lemma, pos])
      .first();
    return card ?? null;
  }

  async listCards(languageProfileId: string): Promise<VocabCard[]> {
    return this.db.cards.where('languageProfileId').equals(languageProfileId).toArray();
  }

  async dueCards(languageProfileId: string, now: Date): Promise<VocabCard[]> {
    // The schema keeps a single-column `fsrs.due` index, so the profile filter is applied
    // after the index scan; profile counts in v1 stay in the low thousands.
    const due = await this.db.cards
      .where('fsrs.due')
      .belowOrEqual(now.toISOString())
      .toArray();
    return due
      .filter((card) => card.languageProfileId === languageProfileId)
      .sort((a, b) => a.fsrs.due.localeCompare(b.fsrs.due));
  }

  async putCard(card: VocabCard): Promise<void> {
    try {
      await this.db.cards.put(card);
    } catch (cause) {
      if (isConstraintError(cause)) {
        throw new DuplicateCardError(identityKey(card.languageProfileId, card.lemma, card.pos));
      }
      if (cause instanceof Error && cause.name === 'DatabaseClosedError') {
        throw new StorageUnavailableError(cause);
      }
      throw cause;
    }
  }

  async deleteCard(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.cards, this.db.reviewLogs, async () => {
      await this.db.cards.delete(id);
      await this.db.reviewLogs.where('cardId').equals(id).delete();
    });
  }

  async listReviewLogs(cardId: string): Promise<ReviewLog[]> {
    const logs = await this.db.reviewLogs.where('cardId').equals(cardId).toArray();
    return logs.sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  }

  async appendReviewLog(log: ReviewLog): Promise<void> {
    await this.db.reviewLogs.add(log);
  }

  async getAllBlobs(): Promise<ExportBlob> {
    const [profiles, cards, reviewLogs] = await Promise.all([
      this.db.profiles.toArray(),
      this.db.cards.toArray(),
      this.db.reviewLogs.toArray(),
    ]);

    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      profiles,
      cards,
      reviewLogs,
    };
  }

  async replaceAllFromBlob(blob: ExportBlob): Promise<void> {
    await this.db.transaction('rw', this.db.profiles, this.db.cards, this.db.reviewLogs, async () => {
      await Promise.all([
        this.db.profiles.clear(),
        this.db.cards.clear(),
        this.db.reviewLogs.clear(),
      ]);
      await this.db.profiles.bulkAdd(blob.profiles);
      await this.db.cards.bulkAdd(blob.cards);
      await this.db.reviewLogs.bulkAdd(blob.reviewLogs);
    });
  }
}
