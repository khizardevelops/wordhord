import type { LanguageProfile } from '../domain/LanguageProfile';

/** Outbound persistence port for language profiles. */
export interface ProfileRepositoryPort {
  listProfiles(): Promise<LanguageProfile[]>;
  getProfile(id: string): Promise<LanguageProfile | null>;
  getActiveProfile(): Promise<LanguageProfile | null>;
  putProfile(profile: LanguageProfile): Promise<void>;
  /** Marks exactly one profile active, clearing the flag on all others. */
  setActiveProfile(id: string): Promise<LanguageProfile>;
  deleteProfile(id: string): Promise<void>;
}
