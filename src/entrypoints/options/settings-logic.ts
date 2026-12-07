import {
  BYOK_PRESETS,
  isValidProviderBaseUrl,
  maskApiKey,
  type ByokProviderConfig,
  type ByokProviderPreset,
} from '../../core/domain/settings';
import { isValidLanguageTag } from '../../core/domain/LanguageProfile';

/**
 * API-key field state machine.
 *
 * The saved key is never rendered in full. Entering edit mode clears the draft so the
 * plaintext never round-trips through the DOM after a blur, and leaving edit mode either
 * keeps the saved key (empty draft) or adopts the new one.
 */
export interface ApiKeyFieldState {
  editing: boolean;
  draft: string;
  /** Masked display string for the saved key, e.g. `sk-…abcd`. */
  masked: string;
  hasSavedKey: boolean;
}

export function emptyApiKeyField(savedKey = ''): ApiKeyFieldState {
  return {
    editing: false,
    draft: '',
    masked: savedKey ? maskApiKey(savedKey) : '',
    hasSavedKey: savedKey.length > 0,
  };
}

export function beginApiKeyEdit(field: ApiKeyFieldState): ApiKeyFieldState {
  return { ...field, editing: true, draft: '' };
}

export function updateApiKeyDraft(field: ApiKeyFieldState, draft: string): ApiKeyFieldState {
  return { ...field, draft };
}

/** Returns the state plus the key that should be persisted. */
export function commitApiKeyEdit(
  field: ApiKeyFieldState,
  savedKey: string,
): { field: ApiKeyFieldState; key: string } {
  const key = field.draft.trim().length > 0 ? field.draft.trim() : savedKey;
  return { field: emptyApiKeyField(key), key };
}

export function cancelApiKeyEdit(field: ApiKeyFieldState, savedKey: string): ApiKeyFieldState {
  return emptyApiKeyField(savedKey);
}

export function apiKeyDisplayValue(field: ApiKeyFieldState): string {
  return field.editing ? field.draft : field.masked;
}

export interface ByokFormInput {
  label: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export type ByokFieldErrors = Partial<Record<keyof ByokFormInput, string>>;

export function validateByokForm(input: ByokFormInput): {
  valid: boolean;
  errors: ByokFieldErrors;
} {
  const errors: ByokFieldErrors = {};

  if (input.label.trim().length === 0) {
    errors.label = 'Give the provider a name';
  }
  if (!isValidProviderBaseUrl(input.baseUrl)) {
    errors.baseUrl = 'Use an https:// base URL, e.g. https://api.deepseek.com/v1';
  }
  if (input.model.trim().length === 0) {
    errors.model = 'Load models with your key, then pick one';
  }
  if (input.apiKey.trim().length === 0) {
    errors.apiKey = 'Paste your API key';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function findPreset(id: string): ByokProviderPreset | undefined {
  return BYOK_PRESETS.find((preset) => preset.id === id);
}

/**
 * Applies a preset's label and base URL, keeping the user's key. The model is left empty on
 * purpose: only the provider's own `/models` answer is trustworthy, so the options page
 * fills it from that list.
 */
export function applyPreset(
  presetId: string,
  current: Pick<ByokProviderConfig, 'apiKey' | 'label' | 'extraHeaders'>,
): ByokProviderConfig | null {
  const preset = findPreset(presetId);
  if (!preset || preset.id === 'custom') {
    return null;
  }
  return {
    kind: 'openai-compatible',
    label: preset.label,
    baseUrl: preset.baseUrl,
    apiKey: current.apiKey,
    model: '',
    ...(current.extraHeaders ? { extraHeaders: current.extraHeaders } : {}),
  };
}

export function buildByokConfig(input: ByokFormInput): ByokProviderConfig {
  return {
    kind: 'openai-compatible',
    label: input.label.trim(),
    baseUrl: input.baseUrl.trim().replace(/\/+$/, ''),
    apiKey: input.apiKey.trim(),
    model: input.model.trim(),
  };
}

export interface ProfileFormInput {
  targetLang: string;
  nativeLang: string;
  ankiDeck: string;
}

export function validateProfileForm(input: ProfileFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof ProfileFormInput, string>>;
} {
  const errors: Partial<Record<keyof ProfileFormInput, string>> = {};

  if (!isValidLanguageTag(input.targetLang)) {
    errors.targetLang = 'Use a BCP-47 tag, e.g. es, de, zh-Hant';
  }
  if (!isValidLanguageTag(input.nativeLang)) {
    errors.nativeLang = 'Use a BCP-47 tag, e.g. en, fr';
  }
  if (input.targetLang.trim().toLowerCase() === input.nativeLang.trim().toLowerCase()) {
    errors.nativeLang = 'Native language must differ from the language you are learning';
  }
  if (input.ankiDeck.trim().length === 0) {
    errors.ankiDeck = 'Deck name is required';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/** `#facc15` + 0.24 -> `rgba(250, 204, 21, 0.24)`, matching the design tokens. */
export function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '').trim();
  const normalized =
    value.length === 3
      ? value
          .split('')
          .map((char) => `${char}${char}`)
          .join('')
      : value;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return `rgba(0, 0, 0, ${alpha})`;
  }
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** Best-effort conversion of an `rgba(...)` token back to `#rrggbb` for a color input. */
export function rgbaToHex(value: string): string {
  const match = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (!match) {
    return '#facc15';
  }
  const hex = [match[1], match[2], match[3]]
    .map((part) =>
      Number.parseInt(part ?? '0', 10)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
  return `#${hex}`;
}

export function corsSnippet(extensionOrigin: string): string {
  return JSON.stringify({ webCorsOriginList: [extensionOrigin] }, null, 2);
}

export function createModelSnippet(): string {
  return JSON.stringify(
    {
      action: 'createModel',
      version: 6,
      params: {
        modelName: 'WordhordBasic',
        inOrderFields: ['Front', 'Back', 'ContextSentence', 'SourceURL', 'PartOfSpeech'],
        isCloze: false,
      },
    },
    null,
    2,
  );
}
