import Dexie, { type Table } from 'dexie';
import type { LanguageProfile } from '../../core/domain/LanguageProfile';
import type { ReviewLog } from '../../core/domain/ReviewGrade';
import type { VocabCard } from '../../core/domain/VocabCard';

export const DATABASE_NAME = 'wordhord';

/**
 * Dexie schema v1 (context § 5.4). Later phases may only add versions; never mutate
 * version 1, or existing user data will not migrate.
 */
export class WordhordDatabase extends Dexie {
  profiles!: Table<LanguageProfile, string>;
  cards!: Table<VocabCard, string>;
  reviewLogs!: Table<ReviewLog, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      profiles: 'id, targetLang, active',
      // `&` marks the identity index unique: the DB, not application code, is the
      // authority on (languageProfileId, lemma, pos) collisions.
      cards:
        'id, languageProfileId, &[languageProfileId+lemma+pos], state, fsrs.due, updatedAt',
      reviewLogs: 'id, cardId, reviewedAt',
    });
  }
}

export function createDatabase(name?: string): WordhordDatabase {
  return new WordhordDatabase(name);
}
