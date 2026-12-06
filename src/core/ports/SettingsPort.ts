import type { ExtensionSettings } from '../domain/settings';

/** Outbound settings port. Backed by `chrome.storage.local` in the extension. */
export interface SettingsPort {
  get(): Promise<ExtensionSettings>;
  /** Shallow-merge patch, returning the full settings afterwards. */
  set(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings>;
  /** Back to defaults (used by "erase all data"); also drops BYOK keys. */
  reset(): Promise<ExtensionSettings>;
}
