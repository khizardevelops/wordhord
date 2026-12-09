/**
 * Extension settings (context § 5.5). Stored in `chrome.storage.local` only — never
 * `chrome.storage.sync`, because it may hold an API key.
 */

export interface ByokProviderConfig {
  kind: 'openai-compatible';
  /** User-facing label, e.g. "DeepSeek". */
  label: string;
  /** e.g. https://api.deepseek.com/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
  extraHeaders?: Record<string, string>;
}

export interface HighlightSettings {
  savedColor: string;
  dueColor: string;
  enabled: boolean;
}

/** Keyboard modifier that turns a selection into one phrase token. */
export type SelectionModifierKey = 'Alt' | 'Shift' | 'Control' | 'Meta';

export const SELECTION_MODIFIER_KEYS: readonly SelectionModifierKey[] = [
  'Alt',
  'Shift',
  'Control',
  'Meta',
];

export interface ExtensionSettings {
  activeProfileId: string | null;
  /** hostname -> enabled */
  siteToggles: Record<string, boolean>;
  highlight: HighlightSettings;
  byok: {
    translation: ByokProviderConfig | null;
    tts: ByokProviderConfig | null;
  };
  builtinTranslatorEnabled: boolean;
  /** Built-in speechSynthesis is the fallback TTS provider. */
  builtinTtsEnabled: boolean;
  /** Chosen `voiceURI`; null lets the browser pick the best matching voice. */
  ttsVoiceUri: string | null;
  /** Hold this key while selecting text to keep the whole selection as one phrase. */
  selectionModifierKey: SelectionModifierKey;
  /** Offline dictionary lookup preferences (Phase 4). */
  lexicon: {
    /** Use an installed pack before reaching for the network. */
    preferOffline: boolean;
  };
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  activeProfileId: null,
  siteToggles: {},
  highlight: {
    savedColor: 'rgba(250, 204, 21, 0.24)',
    dueColor: 'rgba(52, 211, 153, 0.24)',
    enabled: true,
  },
  byok: {
    translation: null,
    tts: null,
  },
  builtinTranslatorEnabled: true,
  builtinTtsEnabled: true,
  ttsVoiceUri: null,
  selectionModifierKey: 'Alt',
  lexicon: {
    // Signed off in Phase 4: offline results are the default once a pack is installed.
    preferOffline: true,
  },
};

export interface ByokProviderPreset {
  id: 'openai' | 'deepseek' | 'groq' | 'openrouter' | 'custom';
  label: string;
  baseUrl: string;
}

/**
 * Provider presets shown in the options dropdown. Presets deliberately carry no model ids:
 * model availability differs per account and provider catalogue, so the options page asks
 * the provider for `GET /models` with the user's key and offers only that answer.
 */
export const BYOK_PRESETS: readonly ByokProviderPreset[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'custom', label: 'Custom (OpenAI-compatible)', baseUrl: '' },
];

/**
 * Speech providers. Of the chat presets only OpenAI exposes an `/audio/speech` endpoint;
 * everything else is still reachable through Custom, but offering it would only produce a
 * predictable "unsupported" error.
 */
export const BYOK_TTS_PRESETS: readonly ByokProviderPreset[] = BYOK_PRESETS.filter(
  (preset) => preset.id === 'openai' || preset.id === 'custom',
);

const URL_PATTERN = /^https:\/\/[^\s/]+(?:\/[^\s]*)?$/;

export function isValidProviderBaseUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!URL_PATTERN.test(trimmed)) {
    return false;
  }
  try {
    new URL(trimmed);
    return true;
  } catch {
    return false;
  }
}

/** Origin permission pattern for a provider base URL, e.g. `https://api.deepseek.com/*`. */
export function providerOriginPattern(baseUrl: string): string | null {
  try {
    const url = new URL(baseUrl.trim());
    if (url.protocol !== 'https:') {
      return null;
    }
    return `${url.origin}/*`;
  } catch {
    return null;
  }
}

/** `sk-abcdef1234` -> `sk-…1234`, safe to render after the field loses focus. */
export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length === 0) {
    return '';
  }
  if (trimmed.length <= 8) {
    return '•'.repeat(trimmed.length);
  }
  const prefix = trimmed.slice(0, 3);
  const suffix = trimmed.slice(-4);
  return `${prefix}…${suffix}`;
}

export function mergeSettings(
  current: ExtensionSettings,
  patch: Partial<ExtensionSettings>,
): ExtensionSettings {
  return {
    ...current,
    ...patch,
    highlight: { ...current.highlight, ...patch.highlight },
    byok: {
      translation: patch.byok ? patch.byok.translation : current.byok.translation,
      tts: patch.byok ? patch.byok.tts : current.byok.tts,
    },
    siteToggles: { ...current.siteToggles, ...patch.siteToggles },
    lexicon: { ...current.lexicon, ...patch.lexicon },
  };
}
