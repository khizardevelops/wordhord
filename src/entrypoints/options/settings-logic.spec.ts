import { describe, expect, it } from 'vitest';
import {
  apiKeyDisplayValue,
  applyPreset,
  beginApiKeyEdit,
  buildByokConfig,
  cancelApiKeyEdit,
  commitApiKeyEdit,
  corsSnippet,
  createModelSnippet,
  emptyApiKeyField,
  findPreset,
  hexToRgba,
  rgbaToHex,
  updateApiKeyDraft,
  validateByokForm,
  validateProfileForm,
} from './settings-logic';
import { BYOK_PRESETS, BYOK_TTS_PRESETS } from '../../core/domain/settings';

describe('API key field state machine', () => {
  it('shows the saved key masked and never the plaintext', () => {
    const field = emptyApiKeyField('sk-abcdefgh1234');
    expect(field.editing).toBe(false);
    expect(apiKeyDisplayValue(field)).toBe('sk-…1234');
    expect(field.draft).toBe('');
  });

  it('clears the draft when editing starts', () => {
    const field = beginApiKeyEdit(emptyApiKeyField('sk-abcdefgh1234'));
    expect(field.editing).toBe(true);
    expect(field.draft).toBe('');
    expect(apiKeyDisplayValue(field)).toBe('');
  });

  it('commits a new key and re-masks it', () => {
    let field = beginApiKeyEdit(emptyApiKeyField('sk-old'));
    field = updateApiKeyDraft(field, ' sk-new-key-9999 ');

    const committed = commitApiKeyEdit(field, 'sk-old');
    expect(committed.key).toBe('sk-new-key-9999');
    expect(committed.field.editing).toBe(false);
    expect(committed.field.masked).toBe('sk-…9999');
  });

  it('keeps the saved key when the draft is left empty', () => {
    const field = beginApiKeyEdit(emptyApiKeyField('sk-keep-me-1234'));
    const committed = commitApiKeyEdit(field, 'sk-keep-me-1234');
    expect(committed.key).toBe('sk-keep-me-1234');
  });

  it('cancels back to the masked saved key', () => {
    const field = updateApiKeyDraft(beginApiKeyEdit(emptyApiKeyField('sk-keep-1234')), 'typing');
    expect(apiKeyDisplayValue(cancelApiKeyEdit(field, 'sk-keep-1234'))).toBe('sk-…1234');
  });
});

describe('validateByokForm', () => {
  it('accepts a complete https form', () => {
    const result = validateByokForm({
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      apiKey: 'sk-123',
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual({});
  });

  it('rejects http, missing model, missing label and missing key', () => {
    const result = validateByokForm({
      label: ' ',
      baseUrl: 'http://insecure.test/v1',
      model: '',
      apiKey: '',
    });

    expect(result.valid).toBe(false);
    expect(Object.keys(result.errors).sort()).toEqual(['apiKey', 'baseUrl', 'label', 'model']);
  });
});

describe('provider presets', () => {
  it('maps every preset id to a base URL', () => {
    expect(BYOK_PRESETS.map((preset) => preset.id)).toEqual([
      'openai',
      'deepseek',
      'groq',
      'openrouter',
      'custom',
    ]);
    expect(findPreset('deepseek')?.baseUrl).toBe('https://api.deepseek.com/v1');
    expect(findPreset('groq')?.baseUrl).toBe('https://api.groq.com/openai/v1');
    expect(findPreset('openrouter')?.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(findPreset('nope')).toBeUndefined();
  });

  it('carries no hardcoded model ids, because they differ per account', () => {
    for (const preset of BYOK_PRESETS) {
      expect(Object.keys(preset).sort()).toEqual(['baseUrl', 'id', 'label']);
    }
  });

  it('keeps chat-only Groq out of the speech dropdown', () => {
    expect(BYOK_TTS_PRESETS.map((preset) => preset.id)).not.toContain('groq');
  });

  it('applies a preset while keeping the API key, leaving the model to the provider list', () => {
    const config = applyPreset('openai', { apiKey: 'sk-kept', label: 'x' });
    expect(config).toMatchObject({
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: '',
      apiKey: 'sk-kept',
    });
  });

  it('returns null for the custom preset so the user input is untouched', () => {
    expect(applyPreset('custom', { apiKey: 'k', label: 'l' })).toBeNull();
  });

  it('builds a trimmed config with a trailing slash removed', () => {
    expect(
      buildByokConfig({
        label: ' Mine ',
        baseUrl: 'https://llm.example.com/v1/',
        model: ' m1 ',
        apiKey: ' sk-1 ',
      }),
    ).toMatchObject({
      label: 'Mine',
      baseUrl: 'https://llm.example.com/v1',
      model: 'm1',
      apiKey: 'sk-1',
    });
  });
});

describe('validateProfileForm', () => {
  const base = { targetLang: 'es', nativeLang: 'en', ankiDeck: 'LanguageImmersion::es' };

  it('accepts a valid profile, including region subtags', () => {
    expect(validateProfileForm(base).valid).toBe(true);
    expect(validateProfileForm({ ...base, targetLang: 'zh-Hant' }).valid).toBe(true);
  });

  it('rejects identical languages and bad tags', () => {
    const same = validateProfileForm({ ...base, nativeLang: 'es' });
    const badTag = validateProfileForm({ ...base, targetLang: 'spanish!' });
    const emptyDeck = validateProfileForm({ ...base, ankiDeck: ' ' });

    expect(same.valid).toBe(false);
    expect(badTag.errors.targetLang).toBeDefined();
    expect(emptyDeck.errors.ankiDeck).toBeDefined();
  });
});

describe('color helpers', () => {
  it('converts hex to rgba and back', () => {
    expect(hexToRgba('#facc15', 0.24)).toBe('rgba(250, 204, 21, 0.24)');
    expect(hexToRgba('34d399', 0.5)).toBe('rgba(52, 211, 153, 0.5)');
    expect(rgbaToHex('rgba(250, 204, 21, 0.24)')).toBe('#facc15');
    expect(rgbaToHex('not-a-color')).toBe('#facc15');
  });
});

describe('copy snippets', () => {
  it('builds the AnkiConnect CORS snippet', () => {
    expect(JSON.parse(corsSnippet('chrome-extension://abc'))).toEqual({
      webCorsOriginList: ['chrome-extension://abc'],
    });
  });

  it('builds the createModel snippet with the Wordhord fields', () => {
    const parsed = JSON.parse(createModelSnippet()) as {
      action: string;
      params: { modelName: string; inOrderFields: string[] };
    };
    expect(parsed.action).toBe('createModel');
    expect(parsed.params.modelName).toBe('WordhordBasic');
    expect(parsed.params.inOrderFields).toContain('ContextSentence');
  });
});
