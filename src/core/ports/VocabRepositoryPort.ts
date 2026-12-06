import type { ExportBlob } from '../domain/ExportBlob';
import type { ReviewLog } from '../domain/ReviewGrade';
import type { VocabCard } from '../domain/VocabCard';

/** Outbound persistence port (context § 4). Implemented by the Dexie adapter. */
export interface VocabRepositoryPort {
  getCard(id: string): Promise<VocabCard | null>;
  findCardByIdentity(
    languageProfileId: string,
    lemma: string,
    pos: string,
  ): Promise<VocabCard | null>;
  listCards(languageProfileId: string): Promise<VocabCard[]>;
  dueCards(languageProfileId: string, now: Date): Promise<VocabCard[]>;
  putCard(card: VocabCard): Promise<void>;
  deleteCard(id: string): Promise<void>;
  listReviewLogs(cardId: string): Promise<ReviewLog[]>;
  appendReviewLog(log: ReviewLog): Promise<void>;
  /** v3 sync support */
  getAllBlobs(): Promise<ExportBlob>;
  /** v3 sync support */
  replaceAllFromBlob(blob: ExportBlob): Promise<void>;
}
