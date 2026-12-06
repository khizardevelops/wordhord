import type { LanguageProfile } from '../../core/domain/LanguageProfile';
import type { ProfileRepositoryPort } from '../../core/ports/ProfileRepositoryPort';
import type { WordhordDatabase } from './db';

export class DexieProfileRepository implements ProfileRepositoryPort {
  constructor(private readonly db: WordhordDatabase) {}

  async listProfiles(): Promise<LanguageProfile[]> {
    const profiles = await this.db.profiles.toArray();
    return profiles.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getProfile(id: string): Promise<LanguageProfile | null> {
    return (await this.db.profiles.get(id)) ?? null;
  }

  async getActiveProfile(): Promise<LanguageProfile | null> {
    const active = await this.db.profiles.where('active').equals(1).first();
    if (active) {
      return active;
    }
    // Dexie stores booleans as 0/1 in indexes, but a plain toArray filter is resilient
    // to any value shape written by older versions.
    const all = await this.db.profiles.toArray();
    return all.find((profile) => profile.active) ?? null;
  }

  async putProfile(profile: LanguageProfile): Promise<void> {
    await this.db.profiles.put(profile);
  }

  async setActiveProfile(id: string): Promise<LanguageProfile> {
    return this.db.transaction('rw', this.db.profiles, async () => {
      const target = await this.db.profiles.get(id);
      if (!target) {
        throw new Error(`Unknown language profile: ${id}`);
      }

      const all = await this.db.profiles.toArray();
      await this.db.profiles.bulkPut(
        all.map((profile) => ({ ...profile, active: profile.id === id })),
      );

      return { ...target, active: true };
    });
  }

  async deleteProfile(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.profiles, this.db.cards, this.db.reviewLogs, async () => {
      const cardIds = (await this.db.cards.where('languageProfileId').equals(id).toArray()).map(
        (card) => card.id,
      );
      await this.db.cards.bulkDelete(cardIds);
      for (const cardId of cardIds) {
        await this.db.reviewLogs.where('cardId').equals(cardId).delete();
      }
      await this.db.profiles.delete(id);
    });
  }
}
