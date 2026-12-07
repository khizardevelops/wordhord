import {
  DEFAULT_SETTINGS,
  mergeSettings,
  type ExtensionSettings,
} from '../../core/domain/settings';
import type { SettingsPort } from '../../core/ports/SettingsPort';
import { extensionApi } from '../../shared/browser';
import { StorageUnavailableError } from '../persistence/errors';

export const SETTINGS_STORAGE_KEY = 'wordhord:settings';

/**
 * Settings live in `chrome.storage.local` only. `chrome.storage.sync` is never used:
 * it may hold a BYOK API key, and sync would replicate it to Google's servers.
 */
export class ChromeStorageSettingsAdapter implements SettingsPort {
  async get(): Promise<ExtensionSettings> {
    try {
      const stored = await extensionApi().storage.local.get(SETTINGS_STORAGE_KEY);
      const raw = stored[SETTINGS_STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
      return mergeSettings(DEFAULT_SETTINGS, raw ?? {});
    } catch (cause) {
      throw new StorageUnavailableError(cause);
    }
  }

  async reset(): Promise<ExtensionSettings> {
    try {
      await extensionApi().storage.local.set({ [SETTINGS_STORAGE_KEY]: DEFAULT_SETTINGS });
    } catch (cause) {
      throw new StorageUnavailableError(cause);
    }
    return DEFAULT_SETTINGS;
  }

  async set(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
    const current = await this.get();
    const next = mergeSettings(current, patch);
    try {
      await extensionApi().storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
    } catch (cause) {
      throw new StorageUnavailableError(cause);
    }
    return next;
  }
}
