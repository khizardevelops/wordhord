<script lang="ts">
  import { onMount } from 'svelte';
  import type { ByokProviderConfig, ExtensionSettings } from '../../core/domain/settings';
  import {
    BYOK_TTS_PRESETS,
    DEFAULT_SETTINGS,
    providerOriginPattern,
  } from '../../core/domain/settings';
  import { extensionApi } from '../../shared/browser';
  import { send } from '../content/messaging';
  import { speak } from '../../ui/speak';
  import { toast } from '../../ui/toast.svelte';
  import GlassInput from '../../ui/components/GlassInput.svelte';
  import GlassSelect from '../../ui/components/GlassSelect.svelte';
  import HairlineButton from '../../ui/components/HairlineButton.svelte';
  import PickCard from '../../ui/components/PickCard.svelte';
  import SettingRow from '../../ui/components/SettingRow.svelte';
  import ToggleSwitch from '../../ui/components/ToggleSwitch.svelte';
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
  let revealKey = $state(false);
  let byokRevealed = $state(false);
  let testPill = $state<{ tone: 'ok' | 'warn' | 'err'; label: string } | null>(null);

  const TTS_MODELS: Record<string, readonly string[]> = {
    openai: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'],
    custom: [],
  };
  const modelSuggestions = $derived(
    Array.from(new Set([...(TTS_MODELS[presetId] ?? []), ...(model ? [model] : [])])),
  );
  const savedTts = $derived(settings.byok.tts);
  const byokSelected = $derived(Boolean(savedTts) || byokRevealed);
  const presetOptions = $derived(
    BYOK_TTS_PRESETS.map((preset) => ({ value: preset.id, label: preset.label })),
  );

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
        presetId =
          BYOK_TTS_PRESETS.find((preset) => preset.baseUrl === byok.baseUrl)?.id ?? 'custom';
        keyField = emptyApiKeyField(byok.apiKey);
        byokRevealed = true;
      }
    }
    const active = profilesResult.ok
      ? (profilesResult.value.find((profile) => profile.active) ?? null)
      : null;
    if (active) {
      targetLang = active.targetLang;
      testText =
        active.targetLang === 'es' ? 'Hola, esta es una prueba de voz.' : 'This is a voice test.';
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

  function setStatus(message: string, tone: 'ok' | 'err' = 'ok'): void {
    status = message;
    if (message) {
      toast(message, tone);
    }
  }

  async function saveBuiltin(): Promise<void> {
    const result = await send('SetSettings', {
      patch: { builtinTtsEnabled: builtinEnabled, ttsVoiceUri: voiceUri === '' ? null : voiceUri },
    });
    if (result.ok) {
      settings = result.value;
      setStatus('Speech settings saved');
    } else {
      setStatus(result.error.message, 'err');
    }
  }

  async function chooseBuiltin(): Promise<void> {
    builtinEnabled = true;
    byokRevealed = false;
    await saveBuiltin();
  }

  function chooseByok(): void {
    byokRevealed = true;
  }

  function onPresetChange(event: Event): void {
    presetId = (event.currentTarget as HTMLSelectElement).value;
    const applied = applyPreset(presetId, {
      apiKey: keyField.hasSavedKey ? keyField.masked : '',
      label,
      extraHeaders: savedTts?.extraHeaders,
    });
    revealKey = false;
    testPill = null;
    if (applied) {
      label = applied.label;
      baseUrl = applied.baseUrl;
      // Presets carry no model ids; speech uses its own audio-model defaults.
      model = TTS_MODELS[presetId]?.[0] ?? applied.model;
    } else {
      label = 'Custom';
      baseUrl = '';
      model = '';
    }
  }

  async function saveByok(): Promise<void> {
    const committed = commitApiKeyEdit(keyField, savedTts?.apiKey ?? '');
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
        const granted = await extensionApi().permissions.request({ origins: [pattern] });
        if (!granted) {
          errors = { baseUrl: `Wordhord needs permission for ${pattern}` };
          return;
        }
      } catch {
        errors = { baseUrl: 'The browser refused the permission request' };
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
      revealKey = false;
      setStatus(`${config.label} saved for speech`);
    } else {
      setStatus(result.error.message, 'err');
    }
  }

  async function speakTest(): Promise<void> {
    busy = true;
    testPill = { tone: 'warn', label: 'Speaking…' };
    const start = performance.now();
    try {
      const provider = await speak(testText, targetLang, voiceUri === '' ? null : voiceUri);
      const ms = Math.max(1, Math.round(performance.now() - start));
      testPill = { tone: 'ok', label: `${provider} · ${ms} ms` };
      status = `Spoken by ${provider}`;
    } catch (cause) {
      testPill = { tone: 'err', label: 'Failed' };
      status = cause instanceof Error ? cause.message : 'Speech test failed';
    } finally {
      busy = false;
    }
  }
</script>

<div class="flex flex-col gap-4">
  <div class="pick-grid">
    <PickCard
      selected={builtinEnabled}
      title="Browser voices"
      description="The voices already installed in this browser. No key, no request — the page speaks the word itself."
      onselect={chooseBuiltin}
    >
      <span class="pill mono">free</span>
      <span class="pill mono">{voices.length} installed</span>
    </PickCard>
    <PickCard
      selected={byokSelected}
      title="Bring your own key"
      description="Any OpenAI-compatible /audio/speech endpoint. Better voices, one key you control."
      onselect={chooseByok}
    >
      <span class="pill mono">{savedTts ? savedTts.label : 'not configured'}</span>
      <span class="pill mono">key stays local</span>
    </PickCard>
  </div>

  {#if byokSelected}
    <div class="card pad">
      <div class="section-head">
        <h2 class="text-[14px]">Speech provider</h2>
        <span class="hint">the key stays in this browser profile</span>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <GlassSelect
          label="Provider"
          value={presetId}
          options={presetOptions}
          onchange={onPresetChange}
        />

        {#if presetId === 'custom'}
          <GlassInput label="Provider name" bind:value={label} />
          <div class="sm:col-span-2">
            <GlassInput
              label="Base URL"
              mono
              bind:value={baseUrl}
              placeholder="https://api.example.com/v1"
            />
            {#if errors.baseUrl}
              <p class="mt-1 text-[11.5px] text-[var(--danger)]">{errors.baseUrl}</p>
            {/if}
          </div>
        {:else}
          <div class="sm:col-span-2">
            <p class="field-label">Endpoint</p>
            <p class="mono truncate rounded-lg bg-[var(--glass-inset)] px-3 py-2 text-[12px]">
              {baseUrl}
            </p>
          </div>
        {/if}

        <div class="sm:col-span-2">
          {#if presetId === 'custom'}
            <label class="field">
              <span>Model id</span>
              <input
                class="input mono glass-focus"
                list="tts-models"
                bind:value={model}
                placeholder="the audio model your endpoint serves"
              />
              <datalist id="tts-models">
                {#each modelSuggestions as modelId (modelId)}
                  <option value={modelId}></option>
                {/each}
              </datalist>
              <span class="text-[10.5px] text-[var(--fg-faint)]">
                Custom endpoints expose no model catalogue, so this one id is typed by hand.
              </span>
              {#if errors.model}
                <span class="block text-[11.5px] text-[var(--danger)]">{errors.model}</span>
              {/if}
            </label>
          {:else}
            <GlassSelect
              label="Model"
              value={model}
              options={modelSuggestions.map((modelId) => ({ value: modelId, label: modelId }))}
              onchange={(event) => (model = (event.currentTarget as HTMLSelectElement).value)}
            />
            <span class="mt-1 block text-[10.5px] text-[var(--fg-faint)]">
              An audio model, not a chat model — pick one your endpoint serves.
            </span>
            {#if errors.model}
              <span class="block text-[11.5px] text-[var(--danger)]">{errors.model}</span>
            {/if}
          {/if}
        </div>

        <div class="sm:col-span-2">
          <label class="field">
            <span>API key</span>
            <div class="flex gap-2">
              {#if keyField.editing}
                <input
                  class="input mono glass-focus"
                  type={revealKey ? 'text' : 'password'}
                  autocomplete="off"
                  value={keyField.draft}
                  placeholder="paste key"
                  oninput={(event) =>
                    (keyField = {
                      ...keyField,
                      draft: (event.currentTarget as HTMLInputElement).value,
                    })}
                />
                <HairlineButton
                  size="sm"
                  class="shrink-0"
                  ariaLabel={revealKey ? 'Hide the key' : 'Show the key'}
                  onclick={() => (revealKey = !revealKey)}
                >
                  {revealKey ? 'Hide' : 'Show'}
                </HairlineButton>
                <HairlineButton size="sm" class="shrink-0" onclick={cancelKeyEdit}>
                  Cancel
                </HairlineButton>
              {:else}
                <input
                  class="input mono glass-focus"
                  readonly
                  value={apiKeyDisplayValue(keyField)}
                  placeholder="not configured"
                />
                <HairlineButton
                  size="sm"
                  class="shrink-0"
                  onclick={() => (keyField = beginApiKeyEdit(keyField))}
                >
                  {keyField.hasSavedKey ? 'Replace' : 'Add'}
                </HairlineButton>
              {/if}
            </div>
            {#if errors.apiKey}
              <span class="text-[11.5px] text-[var(--danger)]">{errors.apiKey}</span>
            {/if}
          </label>
          <p class="mono mt-2 text-[10.5px] text-[var(--fg-faint)]">
            stored only in this browser's local storage, sent only to the provider you configure,
            and never included in exports
          </p>
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-2">
        <HairlineButton variant="primary" disabled={busy} onclick={saveByok}>
          Save speech provider
        </HairlineButton>
        <HairlineButton disabled={busy} onclick={speakTest}>
          Speak a test word
        </HairlineButton>
        {#if testPill}
          <span
            class={['pill', testPill.tone === 'warn' ? 'warn' : testPill.tone === 'err' ? 'err' : 'ok', 'mono'].join(' ')}
          >
            <span class="dot"></span>{testPill.label}
          </span>
        {/if}
      </div>
      <p class="mt-2 text-[11.5px] leading-relaxed text-[var(--fg-muted)]">
        Chat-only providers such as DeepSeek and OpenRouter do not serve
        <span class="mono">/audio/speech</span>; choosing one is reported as unsupported rather
        than silently falling back. The browser voice answers whenever no provider is configured.
      </p>
    </div>
  {/if}

  <div class="card pad">
    <div class="section-head">
      <h2 class="text-[14px]">Browser voice</h2>
      <span class="hint">used whenever no provider answers</span>
    </div>

    <SettingRow
      title="Speak with a browser voice"
      description="The built-in speech engine of whichever browser is running the extension. Voices are installed by the operating system."
    >
      <ToggleSwitch
        checked={builtinEnabled}
        ariaLabel="Use the browser's built-in voice as a fallback"
        onchange={(checked) => {
          builtinEnabled = checked;
          void saveBuiltin();
        }}
      />
    </SettingRow>

    <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <GlassSelect label="Voice" bind:value={voiceUri} options={voiceOptions} />
      <GlassInput label="Test phrase" bind:value={testText} />
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-2">
      <HairlineButton disabled={busy} onclick={speakTest}>
        Speak test phrase
      </HairlineButton>
      <HairlineButton disabled={busy} onclick={saveBuiltin}>Save voice</HairlineButton>
      {#if status}
        <span data-tts-status class="text-[11.5px] text-[var(--fg-muted)]">{status}</span>
      {/if}
    </div>

    {#if voices.length === 0}
      <p class="mt-2 text-[11.5px] text-[var(--warn)]">
        This browser has not reported any installed voices yet.
      </p>
    {/if}
  </div>
</div>
