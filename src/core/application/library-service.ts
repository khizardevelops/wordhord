import type { ReviewLog } from '../domain/ReviewGrade';
import type { Pos, VocabCard } from '../domain/VocabCard';
import { isPos } from '../domain/VocabCard';
import type { ProfileRepositoryPort } from '../ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../ports/VocabRepositoryPort';
import { appError, err, ok, type AppError, type Result } from '../../shared/result';
import type { ImportMode, ImportSummary, ExportBlob } from '../domain/ExportBlob';

export interface UpdateCardPatch {
  translations?: string[];
  pos?: Pos;
  senseNote?: string | null;
  sentence?: string;
}

/**
 * Collection reads/writes for the dashboard. The dashboard is a driving adapter: it calls
 * these through the background message API and never touches Dexie itself.
 */
export class LibraryService {
  constructor(
    private readonly cards: VocabRepositoryPort,
    private readonly profiles: ProfileRepositoryPort,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listCards(profileId?: string): Promise<Result<VocabCard[], AppError>> {
    const profile = profileId
      ? await this.profiles.getProfile(profileId)
      : await this.profiles.getActiveProfile();
    if (!profile) {
      return ok([]);
    }
    return ok(await this.cards.listCards(profile.id));
  }

  async listReviewLogs(): Promise<Result<ReviewLog[], AppError>> {
    const profile = await this.profiles.getActiveProfile();
    if (!profile) {
      return ok([]);
    }
    return ok(await this.cards.listAllReviewLogs(profile.id));
  }

  async updateCard(
    cardId: string,
    patch: UpdateCardPatch,
  ): Promise<Result<VocabCard, AppError>> {
    const card = await this.cards.getCard(cardId);
    if (!card) {
      return err(appError('not-found', 'That card no longer exists'));
    }

    if (patch.translations) {
      const translations = patch.translations.map((value) => value.trim()).filter(Boolean);
      if (translations.length === 0) {
        return err(appError('invalid-input', 'Keep at least one translation'));
      }
      card.translations = translations;
    }
    if (patch.pos !== undefined) {
      if (!isPos(patch.pos)) {
        return err(appError('invalid-input', 'Unknown part of speech'));
      }
      card.pos = patch.pos;
    }
    if (patch.senseNote !== undefined) {
      if (patch.senseNote === null || patch.senseNote.trim() === '') {
        delete card.senseNote;
      } else {
        card.senseNote = patch.senseNote.trim();
      }
    }
    if (patch.sentence !== undefined) {
      card.context = { ...card.context, sentence: patch.sentence.trim() };
    }
    card.updatedAt = this.now().toISOString();

    try {
      await this.cards.putCard(card);
    } catch {
      return err(
        appError('duplicate-card', 'Another card already uses that word and part of speech'),
      );
    }
    return ok(card);
  }

  async deleteCards(cardIds: string[]): Promise<Result<{ deleted: number }, AppError>> {
    let deleted = 0;
    for (const cardId of cardIds) {
      const card = await this.cards.getCard(cardId);
      if (card) {
        await this.cards.deleteCard(cardId);
        deleted += 1;
      }
    }
    return ok({ deleted });
  }

  async importBlob(blob: ExportBlob, mode: ImportMode): Promise<Result<ImportSummary, AppError>> {
    return ok(await this.cards.mergeFromBlob(blob, mode));
  }

  async eraseAll(): Promise<Result<{ erased: true }, AppError>> {
    await this.cards.eraseAll();
    return ok({ erased: true as const });
  }
}
