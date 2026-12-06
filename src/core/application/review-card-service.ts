import { previewReview, submitReview } from '../domain/cardState';
import type { ReviewGrade } from '../domain/ReviewGrade';
import type { ProfileRepositoryPort } from '../ports/ProfileRepositoryPort';
import type { VocabRepositoryPort } from '../ports/VocabRepositoryPort';
import { appError, err, ok, type AppError, type Result } from '../../shared/result';
import type {
  CardView,
  ReviewCardResponse,
  StatsResponse,
} from '../../shared/protocol';

export interface ReviewCardDeps {
  cards: VocabRepositoryPort;
  profiles: ProfileRepositoryPort;
  now?: () => Date;
}

export class ReviewCardService {
  private readonly now: () => Date;

  constructor(private readonly deps: ReviewCardDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async cardView(cardId: string): Promise<Result<CardView, AppError>> {
    const card = await this.deps.cards.getCard(cardId);
    if (!card) {
      return err(appError('not-found', 'That card no longer exists'));
    }
    return ok({ card, previews: previewReview(card, this.now()) });
  }

  async review(cardId: string, grade: ReviewGrade): Promise<Result<ReviewCardResponse, AppError>> {
    const card = await this.deps.cards.getCard(cardId);
    if (!card) {
      return err(appError('not-found', 'That card no longer exists'));
    }

    const submission = submitReview(card, grade, this.now(), 'inline');
    if (!submission.ok) {
      return submission;
    }

    await this.deps.cards.putCard(submission.value.card);
    await this.deps.cards.appendReviewLog(submission.value.log);

    return ok({
      state: submission.value.card.state,
      due: submission.value.card.fsrs.due,
      intervalDays: submission.value.log.scheduledIntervalDays,
    });
  }

  async deleteCard(cardId: string): Promise<Result<{ deleted: true }, AppError>> {
    const card = await this.deps.cards.getCard(cardId);
    if (!card) {
      return err(appError('not-found', 'That card no longer exists'));
    }
    await this.deps.cards.deleteCard(cardId);
    return ok({ deleted: true });
  }

  async stats(): Promise<Result<StatsResponse, AppError>> {
    const profile = await this.deps.profiles.getActiveProfile();
    if (!profile) {
      return ok({
        dueCount: 0,
        savedCount: 0,
        profileActive: false,
        profileTargetLang: null,
      });
    }

    const [due, all] = await Promise.all([
      this.deps.cards.dueCards(profile.id, this.now()),
      this.deps.cards.listCards(profile.id),
    ]);

    return ok({
      dueCount: due.length,
      savedCount: all.length,
      profileActive: true,
      profileTargetLang: profile.targetLang,
    });
  }
}
