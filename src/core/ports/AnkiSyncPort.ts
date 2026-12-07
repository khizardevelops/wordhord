import type { AnkiSyncSummary } from '../domain/anki-sync';
import type { LanguageProfile } from '../domain/LanguageProfile';

/** Full two-way sync, implemented outside the hexagon so core stays adapter-free. */
export interface AnkiSyncPort {
  syncProfile(profile: LanguageProfile, now: Date): Promise<AnkiSyncSummary>;
}
