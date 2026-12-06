import type { LanguageProfile } from './LanguageProfile';
import type { ReviewLog } from './ReviewGrade';
import type { VocabCard } from './VocabCard';

export const EXPORT_FORMAT = 'wordhord-export';
export const EXPORT_VERSION = 1;

export type ImportMode = 'overwrite' | 'merge' | 'skip';

export interface ImportSummary {
  cards: number;
  profiles: number;
  /** Rows ignored because the mode or a newer local copy won. */
  skipped: number;
  /** Existing rows replaced by the imported copy. */
  updated: number;
}

/** Full on-device dataset, used for backup/restore in v1 and sync in v3. */
export interface ExportBlob {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  profiles: LanguageProfile[];
  cards: VocabCard[];
  reviewLogs: ReviewLog[];
}
