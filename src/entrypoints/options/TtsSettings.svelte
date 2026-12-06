<script lang="ts">
  import { onMount } from 'svelte';
  import type { ByokProviderConfig, ExtensionSettings } from '../../core/domain/settings';
  import {
    BYOK_PRESETS,
    DEFAULT_SETTINGS,
    providerOriginPattern,
  } from '../../core/domain/settings';
  import { send } from '../content/messaging';
  import { speak } from '../../ui/speak';
  import GlassInput from '../../ui/components/GlassInput.svelte';
  import GlassSelect from '../../ui/components/GlassSelect.svelte';
  import HairlineButton from '../../ui/components/HairlineButton.svelte';
  import {
    apiKeyDisplayValue,
    applyPreset,
    beginApiKeyEdit,
    buildByokConfig,
    cancelApiKeyEdit,
    commitApiKeyEdit,
    emptyApiKeyField,
    validateByokForm,
    type ByokFieldErrors,
  } from './settings-logic';

  let settings = $state<ExtensionSettings>(DEFAULT_SETTINGS);
  let voices = $state<SpeechSynthesisVoice[]>([]);
  let targetLang = $state('es');
  let voiceUri = $state('');
  let builtinEnabled = $state(true);
  let testText = $state('Hola, esta es una prueba de voz.');
  let status = $state('');
  let busy = $state(false);

  let presetId = $state('openai');
  let label = $state('OpenAI');
  let baseUrl = $state('https://api.openai.com/v1');
  let model = $state('gpt-4o-mini-tts');
  let keyField = $state(emptyApiKeyField());
  let errors = $state<ByokFieldErrors>({});

  onMount(async () => {
    const [settingsResult, profilesResult] = await Promise.all([
      send('GetSettings', {}),
      send('GetProfiles', {}),
    ]);
    if (settingsResult.ok) {
      settings = settingsResult.value;
      builtinEnabled = settings.builtinTtsEnabled;
      voiceUri = settings.ttsVoiceUri ?? '';
      const byok = settings.byok.tts;
      if (byok) {
        label = byok.label;
        baseUrl = byok.baseUrl;
        model = byok.model;
        presetId = BYOK_PRESETS.find((preset) => preset.baseUrl === byok.baseUrl)?.id ?? 'custom';
        keyField = emptyApiKeyField(byok.apiKey);
      }
    }
    const active = profilesResult.ok
      ? (profilesResult.value.find((profile) => profile.active) ?? null)
      : null;
    if (active) {
      targetLang = active.targetLang;
      testText = active.targetLang === 'es' ? 'Hola, esta es una prueba de voz.' : 'This is a voice test.';
    }
    await loadVoices();
  });

  async function loadVoices(): Promise<void> {
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
      return;
    }
    const apply = () => {
      voices = window.speechSynthesis.getVoices();
    };
    apply();
    if (voices.length === 0) {
      window.speechSynthesis.addEventListener('voiceschanged', apply, { once: true });
    }
  }

  const voiceOptions = $derived([
    { value: '', label: 'Automatic (best match)' },
    ...voices.map((voice) => ({
      value: voice.voiceURI,
      label: `${voice.name} — ${voice.lang}`,
    })),
  ]);

  async function saveBuiltin(): Promise<void> {
    const result = await send('SetSettings', {
      patch: { builtinTtsEnabled: builtinEnabled, ttsVoiceUri: voiceUri === '' ? null : voiceUri },
    });
    status = result.ok ? 'Speech settings saved' : result.error.message;
  }

  async function onPresetChange(event: Event): Promise<void> {
    presetId = (event.currentTarget as HTMLSelectElement).value;
    const applied = applyPreset(presetId, {
      apiKey: keyField.hasSavedKey ? keyField.masked : '',
      label,
      extraHeaders: settings.byok.tts?.extraHeaders,
    });
    if (applied) {
      label = applied.label;
      baseUrl = applied.baseUrl;
      model = applied.model;
    }
  }

  async function saveByok(): Promise<void> {
    const committed = commitApiKeyEdit(keyField, settings.byok.tts?.apiKey ?? '');
    keyField = committed.field;
    const input = { label, baseUrl, model, apiKey: committed.key };
    const validation = validateByokForm(input);
    errors = validation.errors;
    if (!validation.valid) {
      return;
    }

    const pattern = providerOriginPattern(baseUrl);
    if (pattern) {
      try {
        await chrome.permissions.request({ origins: [pattern] });
      } catch {
        errors = { baseUrl: 'Chrome refused the permission request' };
        return;
      }
    }

    const config: ByokProviderConfig = buildByokConfig(input);
    busy = true;
    const result = await send('SetSettings', {
      patch: {
        byok: { translation: settings.byok.translation, tts: config },
      },
    });
    busy = false;
    if (result.ok) {
      settings = result.value;
      status = `${config.label} saved for speech`;
    } else {
      status = result.error.message;
    }
  }

  async function test(): Promise<void> {
    busy = true;
    status = '';
    try {
      const provider = await speak(testText, targetLang, voiceUri === '' ? null : voiceUri);
      status = `Spoken by ${provider}`;
    } catch (cause) {
      status = cause instanceof Error ? cause.message : 'Speech test failed';
    } finally {
      busy = false;
    }
  }

  function maskedKeyLabel(): string {
    return apiKeyDisplayValue(keyField);
  }
</script>

<section class="glass-surface mb-6 p-4">
  <h2 class="mb-3 text-[15px] font-semibold">Speech</h2>

  <label class="mb-3 flex items-center gap-2 text-[13px]">
    <input
      type="checkbox"
      checked={builtinEnabled}
      onchange={(event) => {
        builtinEnabled = (event.currentTarget as HTMLInputElement).checked;
        void saveBuiltin();
      }}
    />
    Use the browser's built-in voice when no provider answers
  </label>

  <div class="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
    <GlassSelect label="Voice" bind:value={voiceUri} options={voiceOptions} />
    <GlassInput label="Test phrase" bind:value={testText} />
  </div>
  <div class="mb-3 flex flex-wrap items-center gap-2">
    <HairlineButton disabled={busy} onclick={test}>Speak test phrase</HairlineButton>
    <HairlineButton disabled={busy} onclick={saveBuiltin}>Save voice</HairlineButton>
    <span data-tts-status class="text-[11px] text-[var(--glass-text-muted)]">{status}</span>
  </div>

  <div class="rounded-lg border border-[var(--glass-border)] p-3">
    <h3 class="mb-2 text-[13px] font-medium">Bring your own speech provider</h3>
    <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
      Any OpenAI-compatible <span class="glass-mono">/audio/speech</span> endpoint. Chat-only
      providers such as DeepSeek and OpenRouter do not serve audio and will be reported as
      unsupported — that is a provider limit, not a Wordhord bug. The key stays in this browser
      profile.
    </p>

    <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label class="text-[11px] text-[var(--glass-text-muted)]">
        Provider
        <select
          class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
          value={presetId}
          onchange={onPresetChange}
        >
          {#each BYOK_PRESETS as preset (preset.id)}
            <option value={preset.id}>{preset.label}</option>
          {/each}
        </select>
      </label>

      <GlassInput label="Label" bind:value={label} />

      <GlassInput label="Base URL" bind:value={baseUrl} placeholder="https://api.openai.com/v1" />
      <GlassInput label="Model" bind:value={model} placeholder="gpt-4o-mini-tts" />

      <label class="text-[11px] text-[var(--glass-text-muted)] sm:col-span-2">
        API key
        <div class="mt-1 flex gap-1">
          {#if keyField.editing}
            <input
              class="glass-focus w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
              type="password"
              autocomplete="off"
              value={keyField.draft}
              oninput={(event) =>
                (keyField = { ...keyField, draft: (event.currentTarget as HTMLInputElement).value })}
            />
          {:else}
            <input
              class="glass-focus w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
              value={maskedKeyLabel() || 'No key saved'}
              readonly
            />
          {/if}
          <button
            type="button"
            class="glass-focus rounded-md border border-[var(--glass-border)] px-2 py-1 text-[12px]"
            onclick={() =>
              (keyField = keyField.editing
                ? cancelApiKeyEdit(keyField, settings.byok.tts?.apiKey ?? '')
                : beginApiKeyEdit(keyField))}
          >
            {keyField.editing ? 'Cancel' : 'Change'}
          </button>
        </div>
        {#if errors.apiKey}<span class="text-[11px] text-rose-600">{errors.apiKey}</span>{/if}
      </label>
    </div>

    {#each Object.entries(errors) as [field, message] (field)}
      {#if field !== 'apiKey' && message}
        <p class="mt-1 text-[11px] text-rose-600">{message}</p>
      {/if}
    {/each}

    <div class="mt-3">
      <HairlineButton variant="primary" disabled={busy} onclick={saveByok}>
        Save speech provider
      </HairlineButton>
    </div>
  </div>
</section>
