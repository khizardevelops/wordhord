<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../core/domain/LanguageProfile';
  import {
    DEFAULT_PROFILE_SYNC,
    defaultAnkiDeck,
    syncConfigFor,
    type ProfileSyncConfig,
  } from '../../core/domain/LanguageProfile';
  import {
    BYOK_PRESETS,
    DEFAULT_SETTINGS,
    isValidProviderBaseUrl,
    providerOriginPattern,
    type ByokProviderConfig,
    type ExtensionSettings,
  } from '../../core/domain/settings';
  import type { AnkiStatusResponse } from '../../shared/protocol';
  import type { ExportBlob } from '../../core/domain/ExportBlob';
  import { downloadFile } from '../../shared/download';
  import { extensionApi, extensionOrigin } from '../../shared/browser';
  import { send } from '../content/messaging';
  import TtsSettings from './TtsSettings.svelte';
  import { LANGUAGE_OPTIONS } from './language-options';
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
    hexToRgba,
    rgbaToHex,
    updateApiKeyDraft,
    validateByokForm,
    validateProfileForm,
    type ByokFieldErrors,
  } from './settings-logic';

  let settings = $state<ExtensionSettings>(DEFAULT_SETTINGS);
  let profiles = $state<LanguageProfile[]>([]);
  let anki = $state<AnkiStatusResponse>({ status: 'unknown', noteModelPresent: false });
  let loading = $state(true);
  let globalError = $state<string | null>(null);
  let status = $state<Record<string, string>>({});
  let busy = $state<Record<string, boolean>>({});

  let profileForm = $state({ targetLang: 'es', nativeLang: 'en', ankiDeck: defaultAnkiDeck('es') });
  let profileErrors = $state<Record<string, string | undefined>>({});

  const savedByok = $derived(settings.byok.translation);
  // Seeded with the DeepSeek preset; onMount overwrites everything from saved settings.
  let byokPreset = $state('deepseek');
  let byokLabel = $state('DeepSeek');
  let byokBaseUrl = $state('https://api.deepseek.com/v1');
  let byokModel = $state('');
  let keyField = $state(emptyApiKeyField());
  let byokErrors = $state<ByokFieldErrors>({});
  let fetchedModels = $state<string[]>([]);

  let deckDraft = $state('');
  let syncConfig = $state<ProfileSyncConfig>({ ...DEFAULT_PROFILE_SYNC });
  let savedHex = $state('#facc15');
  let dueHex = $state('#34d399');
  let importPreview = $state<ExportBlob | null>(null);
  let importError = $state<string | null>(null);
  let pendingDeleteId = $state<string | null>(null);
  let revealKey = $state(false);

  const activeProfile = $derived(profiles.find((profile) => profile.active) ?? null);
  const activeProfileLabel = $derived(
    activeProfile
      ? `${activeProfile.targetLang.toUpperCase()} → ${activeProfile.nativeLang.toUpperCase()}`
      : 'No active profile',
  );
  const translationSummary = $derived(
    savedByok
      ? `${savedByok.label} · ${savedByok.model}`
      : 'No provider yet — browser translator only',
  );
  // Only the provider's own `/models` answer is offered: preset ids go stale per account.
  const byokModelSuggestions = $derived(fetchedModels);
  const byokModelIsKnown = $derived(
    byokModel.trim().length === 0 ||
      fetchedModels.length === 0 ||
      fetchedModels.includes(byokModel.trim()),
  );
  // `chrome-extension://…` on Chrome, `moz-extension://…` on Firefox (see shared/browser.ts).
  const ankiConnectOrigin = $derived(extensionOrigin());

  onMount(async () => {
    const [settingsResult, profilesResult, ankiResult] = await Promise.all([
      send('GetSettings', {}),
      send('GetProfiles', {}),
      send('AnkiStatus', {}),
    ]);

    if (settingsResult.ok) {
      settings = settingsResult.value;
      applySettingsToForms(settingsResult.value);
    } else {
      globalError = settingsResult.error.message;
    }
    if (profilesResult.ok) {
      profiles = profilesResult.value;
    }
    if (ankiResult.ok) {
      anki = ankiResult.value;
    }
    loading = false;
    void hydrateModels();
  });

  function applySettingsToForms(value: ExtensionSettings): void {
    const byok = value.byok.translation;
    if (byok) {
      byokLabel = byok.label;
      byokBaseUrl = byok.baseUrl;
      byokModel = byok.model;
      byokPreset = BYOK_PRESETS.find((preset) => preset.baseUrl === byok.baseUrl)?.id ?? 'custom';
    }
    keyField = emptyApiKeyField(byok?.apiKey ?? '');
    savedHex = rgbaToHex(value.highlight.savedColor);
    dueHex = rgbaToHex(value.highlight.dueColor);
  }

  $effect(() => {
    deckDraft = activeProfile?.ankiDeck ?? '';
    if (activeProfile) {
      syncConfig = syncConfigFor(activeProfile);
    }
  });

  function setStatus(section: string, message: string): void {
    status = { ...status, [section]: message };
  }

  function setBusy(section: string, value: boolean): void {
    busy = { ...busy, [section]: value };
  }

  async function saveSettings(patch: Partial<ExtensionSettings>, section: string): Promise<void> {
    const result = await send('SetSettings', { patch });
    if (result.ok) {
      settings = result.value;
      setStatus(section, 'Saved');
    } else {
      setStatus(section, result.error.message);
    }
  }

  async function copy(text: string, section: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(section, 'Copied to clipboard');
    } catch {
      setStatus(section, 'Copy failed — select the text manually');
    }
  }

  async function createProfile(): Promise<void> {
    const result = validateProfileForm(profileForm);
    profileErrors = result.errors;
    if (!result.valid) {
      return;
    }

    const response = await send('PutProfile', {
      targetLang: profileForm.targetLang.trim(),
      nativeLang: profileForm.nativeLang.trim(),
      ankiDeck: profileForm.ankiDeck.trim(),
      makeActive: true,
    });

    if (!response.ok) {
      profileErrors = { targetLang: response.error.message };
      return;
    }
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) {
      profiles = refreshed.value;
    }
    profileErrors = {};
    setStatus('profiles', 'Profile created and activated');
  }

  async function activateProfile(id: string): Promise<void> {
    const response = await send('SetActiveProfile', { id });
    if (!response.ok) {
      setStatus('profiles', response.error.message);
      return;
    }
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) profiles = refreshed.value;
    setStatus('profiles', 'Active profile updated');
  }

  async function removeProfile(id: string): Promise<void> {
    pendingDeleteId = null;
    const response = await send('DeleteProfile', { id });
    if (!response.ok) {
      setStatus('profiles', response.error.message);
      return;
    }
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) profiles = refreshed.value;
    setStatus('profiles', 'Profile deleted');
  }

  function startKeyEdit(): void {
    keyField = beginApiKeyEdit(keyField);
    revealKey = false;
  }

  function cancelKeyEdit(): void {
    keyField = cancelApiKeyEdit(keyField, savedByok?.apiKey ?? '');
    revealKey = false;
  }

  async function saveDeck(): Promise<void> {
    if (!activeProfile) {
      return;
    }
    const response = await send('PutProfile', {
      id: activeProfile.id,
      targetLang: activeProfile.targetLang,
      nativeLang: activeProfile.nativeLang,
      ankiDeck: deckDraft,
    });
    if (!response.ok) {
      setStatus('anki', response.error.message);
      return;
    }
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) profiles = refreshed.value;
    setStatus('anki', 'Deck saved');
  }

  async function saveSync(patch: Partial<ProfileSyncConfig>): Promise<void> {
    if (!activeProfile) {
      return;
    }
    const next = { ...syncConfig, ...patch };
    syncConfig = next;
    const response = await send('PutProfile', {
      id: activeProfile.id,
      targetLang: activeProfile.targetLang,
      nativeLang: activeProfile.nativeLang,
      ankiDeck: activeProfile.ankiDeck,
      sync: next,
    });
    if (!response.ok) {
      setStatus('anki', response.error.message);
      return;
    }
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) profiles = refreshed.value;
    setStatus('anki', 'Sync settings saved');
  }

  async function syncNow(): Promise<void> {
    if (!activeProfile) {
      return;
    }
    setBusy('anki', true);
    const response = await send('SyncAnki', { profileId: activeProfile.id });
    setBusy('anki', false);
    if (!response.ok) {
      setStatus('anki', response.error.message);
      return;
    }
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) profiles = refreshed.value;
    const summary = response.value;
    setStatus(
      'anki',
      `Synced: ${summary.pulled} pulled, ${summary.pushed} pushed, ${summary.updated} updated, ${summary.conflicts} conflicts, ${summary.orphans} orphaned`,
    );
  }

  function formatSyncTime(value: string | null | undefined): string {
    if (!value) {
      return 'never';
    }
    return new Date(value).toLocaleString();
  }

  async function ensurePermission(baseUrl: string): Promise<string | null> {
    const pattern = providerOriginPattern(baseUrl);
    if (!pattern) {
      return null;
    }
    try {
      const granted = await extensionApi().permissions.request({ origins: [pattern] });
      return granted ? null : `Wordhord needs permission for ${pattern} to reach this provider`;
    } catch {
      return 'Chrome refused the permission request';
    }
  }

  async function saveByok(): Promise<void> {
    const config = buildByokConfig({
      label: byokLabel,
      baseUrl: byokBaseUrl,
      model: byokModel,
      apiKey: keyField.editing ? keyField.draft : (savedByok?.apiKey ?? ''),
    });
    const validation = validateByokForm(config);
    byokErrors = validation.errors;
    if (!validation.valid) {
      return;
    }

    const permissionError = await ensurePermission(config.baseUrl);
    if (permissionError) {
      byokErrors = { baseUrl: permissionError };
      return;
    }

    const committed = commitApiKeyEdit(keyField, savedByok?.apiKey ?? '');
    keyField = committed.field;

    const response = await send('SetSettings', {
      patch: {
        byok: { translation: { ...config, apiKey: committed.key }, tts: settings.byok.tts },
      },
    });
    if (!response.ok) {
      byokErrors = { apiKey: response.error.message };
      return;
    }
    settings = response.value;
    applySettingsToForms(response.value);
    revealKey = false;
    setStatus('byok', 'Provider saved');
    if (fetchedModels.length === 0) {
      void hydrateModels();
    }
  }

  function providerKey(): string {
    return keyField.editing ? keyField.draft : (savedByok?.apiKey ?? '');
  }

  async function hasOriginPermission(baseUrl: string): Promise<boolean> {
    const pattern = providerOriginPattern(baseUrl);
    if (!pattern) {
      return false;
    }
    try {
      return await extensionApi().permissions.contains({ origins: [pattern] });
    } catch {
      return false;
    }
  }

  /**
   * Loads the provider's model list without a permission prompt, for page load and after a
   * save — `permissions.request` needs a user gesture, so these paths only read.
   */
  async function hydrateModels(): Promise<void> {
    const saved = savedByok;
    if (!saved || saved.apiKey.trim().length === 0 || saved.baseUrl !== byokBaseUrl) {
      return;
    }
    if (!(await hasOriginPermission(saved.baseUrl))) {
      return;
    }
    await loadModels({ quiet: true });
  }

  /**
   * Asks the provider for `GET /models` with the configured key. That answer — not a
   * hardcoded preset list — is the only source of model suggestions.
   */
  async function loadModels(options: { quiet?: boolean } = {}): Promise<void> {
    const quiet = options.quiet === true;
    const apiKey = providerKey();
    const config = buildByokConfig({
      label: byokLabel,
      baseUrl: byokBaseUrl,
      model: '',
      apiKey,
    });
    if (!isValidProviderBaseUrl(config.baseUrl)) {
      if (!quiet) {
        byokErrors = { baseUrl: 'Enter a valid https base URL first' };
      }
      return;
    }
    if (apiKey.trim().length === 0) {
      if (!quiet) {
        byokErrors = { apiKey: 'Add an API key, then load the models it can reach' };
      }
      return;
    }

    if (quiet) {
      if (!(await hasOriginPermission(config.baseUrl))) {
        return;
      }
    } else {
      const permissionError = await ensurePermission(config.baseUrl);
      if (permissionError) {
        byokErrors = { baseUrl: permissionError };
        return;
      }
    }

    setBusy('models', true);
    const response = await send('ListProviderModels', { config });
    setBusy('models', false);
    if (!response.ok) {
      if (!quiet) {
        setStatus('byok', response.error.message);
      }
      return;
    }
    fetchedModels = response.value.models;
    if (fetchedModels.length === 0) {
      setStatus('byok', `${config.label} returned no chat models`);
      return;
    }
    if (!fetchedModels.includes(byokModel.trim())) {
      byokModel = fetchedModels[0]!;
    }
    setStatus('byok', `Loaded ${fetchedModels.length} models — model set to ${byokModel}`);
  }

  async function testByok(): Promise<void> {
    const config: ByokProviderConfig = buildByokConfig({
      label: byokLabel,
      baseUrl: byokBaseUrl,
      model: byokModel,
      apiKey: keyField.editing ? keyField.draft : (savedByok?.apiKey ?? ''),
    });
    if (!isValidProviderBaseUrl(config.baseUrl) || config.apiKey.length === 0) {
      byokErrors = { apiKey: 'Fill in a valid https base URL and API key first' };
      return;
    }
    setBusy('byok', true);
    const response = await send('TestByokTranslation', { config });
    setBusy('byok', false);
    setStatus('byok', response.ok ? response.value.message : response.error.message);
  }

  async function testAnki(): Promise<void> {
    setBusy('anki', true);
    const response = await send('AnkiStatus', {});
    setBusy('anki', false);
    if (!response.ok) {
      setStatus('anki', response.error.message);
      return;
    }
    anki = response.value;
    setStatus(
      'anki',
      response.value.status === 'ok'
        ? response.value.noteModelPresent
          ? 'Connected, note type present'
          : 'Connected, but the WordhordBasic note type is missing'
        : `Anki status: ${response.value.status}`,
    );
  }

  async function createNoteModel(): Promise<void> {
    setBusy('anki', true);
    const response = await send('CreateAnkiNoteModel', {});
    setBusy('anki', false);
    setStatus('anki', response.ok ? 'Note type created' : response.error.message);
    if (response.ok) {
      await testAnki();
    }
  }

  async function exportData(): Promise<void> {
    setBusy('data', true);
    const response = await send('ExportData', {});
    setBusy('data', false);
    if (!response.ok) {
      setStatus('data', response.error.message);
      return;
    }

    downloadFile(
      JSON.stringify(response.value, null, 2),
      `wordhord-export-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json',
    );
    setStatus('data', `Exported ${response.value.cards.length} cards`);
  }

  async function readImportFile(event: Event): Promise<void> {
    importError = null;
    importPreview = null;
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as ExportBlob;
      if (
        parsed.format !== 'wordhord-export' ||
        !Array.isArray(parsed.cards) ||
        !Array.isArray(parsed.profiles)
      ) {
        importError = 'That file is not a Wordhord export';
        return;
      }
      importPreview = parsed;
    } catch {
      importError = 'That file is not valid JSON';
    }
  }

  async function confirmImport(): Promise<void> {
    if (!importPreview) {
      return;
    }
    setBusy('data', true);
    const response = await send('ImportData', { blob: importPreview });
    setBusy('data', false);
    if (!response.ok) {
      setStatus('data', response.error.message);
      return;
    }
    importPreview = null;
    const [settingsResult, profilesResult] = await Promise.all([
      send('GetSettings', {}),
      send('GetProfiles', {}),
    ]);
    if (settingsResult.ok) settings = settingsResult.value;
    if (profilesResult.ok) profiles = profilesResult.value;
    setStatus('data', 'Import complete');
  }

  function onPresetChange(event: Event): void {
    const id = (event.currentTarget as HTMLSelectElement).value;
    byokPreset = id;
    const applied = applyPreset(id, { apiKey: providerKey(), label: byokLabel });
    fetchedModels = [];
    byokErrors = {};
    if (applied) {
      byokLabel = applied.label;
      byokBaseUrl = applied.baseUrl;
    } else {
      byokLabel = 'Custom';
      byokBaseUrl = '';
    }
    byokModel = '';
    // Safe to re-read only for the provider whose key and permission are already saved.
    void hydrateModels();
  }

  function onSavedColor(event: Event): void {
    const hex = (event.currentTarget as HTMLInputElement).value;
    savedHex = hex;
    void saveSettings(
      { highlight: { ...settings.highlight, savedColor: hexToRgba(hex, 0.24) } },
      'highlights',
    );
  }

  function onDueColor(event: Event): void {
    const hex = (event.currentTarget as HTMLInputElement).value;
    dueHex = hex;
    void saveSettings(
      { highlight: { ...settings.highlight, dueColor: hexToRgba(hex, 0.24) } },
      'highlights',
    );
  }
</script>

<main class="mx-auto max-w-3xl px-6 py-10">
  <header class="mb-6">
    <h1 class="text-2xl font-semibold tracking-tight">Wordhord settings</h1>
    <p class="text-[13px] text-[var(--glass-text-muted)]">
      Local-first. Nothing leaves this device unless you configure a provider and ask for a
      translation.
    </p>
  </header>

  <nav
    aria-label="Settings sections"
    class="sticky top-0 z-20 -mx-6 mb-6 flex flex-wrap items-center gap-1 border-y border-[var(--glass-border)] bg-[var(--glass-bg)] px-6 py-2 text-[12px] backdrop-blur"
  >
    <span class="glass-mono mr-auto text-[11px] text-[var(--glass-text-muted)]">
      {activeProfileLabel}
    </span>
    <a
      class="glass-focus rounded-md px-2 py-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
      href="#profiles"
    >
      Profiles
    </a>
    <a
      class="glass-focus rounded-md px-2 py-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
      href="#translation"
    >
      Translation
    </a>
    <a
      class="glass-focus rounded-md px-2 py-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
      href="#anki"
    >
      Anki
    </a>
    <a
      class="glass-focus rounded-md px-2 py-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
      href="#highlights"
    >
      Highlights
    </a>
    <a
      class="glass-focus rounded-md px-2 py-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
      href="#speech"
    >
      Speech
    </a>
    <a
      class="glass-focus rounded-md px-2 py-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
      href="#data"
    >
      Data
    </a>
  </nav>

  <datalist id="language-options">
    {#each LANGUAGE_OPTIONS as language (language.code)}
      <option value={language.code}>{language.label}</option>
    {/each}
  </datalist>
  <datalist id="anki-decks">
    {#each anki.decks ?? [] as deck (deck)}
      <option value={deck}></option>
    {/each}
  </datalist>

  {#if globalError}
    <p
      class="mb-4 rounded-lg bg-rose-500/10 px-3 py-2 text-[13px] text-rose-600 dark:text-rose-300"
    >
      {globalError}
    </p>
  {/if}

  {#if loading}
    <p class="glass-mono text-[13px]">loading…</p>
  {:else}
    <section id="profiles" class="glass-surface mb-6 scroll-mt-24 p-4">
      <h2 class="mb-1 text-[15px] font-semibold">Language profiles</h2>
      <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
        Each profile pairs one language you are learning with your native language and an Anki deck.
        The active profile drives scanning, review and sync.
      </p>
      <ul class="mb-4 space-y-2">
        {#each profiles as profile (profile.id)}
          <li
            class="flex items-center justify-between gap-2 rounded-lg border border-[var(--glass-border)] px-3 py-2"
          >
            <div>
              <p class="text-[13px] font-medium">
                {profile.targetLang.toUpperCase()} → {profile.nativeLang.toUpperCase()}
                {#if profile.active}
                  <span
                    class="glass-mono ml-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300"
                  >
                    active
                  </span>
                {/if}
              </p>
              <p class="glass-mono text-[11px] text-[var(--glass-text-muted)]">
                {profile.ankiDeck}
              </p>
            </div>
            <div class="flex items-center gap-1">
              {#if pendingDeleteId === profile.id}
                <span class="text-[11px] text-[var(--glass-text-muted)]">Delete this profile?</span>
                <button
                  type="button"
                  class="glass-focus rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white"
                  onclick={() => removeProfile(profile.id)}
                >
                  Delete
                </button>
                <button
                  type="button"
                  class="glass-focus rounded-md border border-[var(--glass-border)] px-2 py-1 text-[11px]"
                  onclick={() => (pendingDeleteId = null)}
                >
                  Cancel
                </button>
              {:else}
                {#if !profile.active}
                  <button
                    type="button"
                    class="glass-focus rounded-md border border-[var(--glass-border)] px-2 py-1 text-[11px]"
                    onclick={() => activateProfile(profile.id)}
                  >
                    Activate
                  </button>
                {/if}
                <button
                  type="button"
                  class="glass-focus rounded-md px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-500/10"
                  onclick={() => (pendingDeleteId = profile.id)}
                >
                  Delete
                </button>
              {/if}
            </div>
          </li>
        {:else}
          <li class="text-[12px] text-[var(--glass-text-muted)]">
            No profiles yet — create your first one below.
          </li>
        {/each}
      </ul>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label class="text-[11px] text-[var(--glass-text-muted)]">
          Learning
          <input
            class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
            list="language-options"
            bind:value={profileForm.targetLang}
            placeholder="es"
          />
          {#if profileErrors.targetLang}
            <span class="text-[11px] text-rose-600">{profileErrors.targetLang}</span>
          {/if}
        </label>
        <label class="text-[11px] text-[var(--glass-text-muted)]">
          Native
          <input
            class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
            list="language-options"
            bind:value={profileForm.nativeLang}
            placeholder="en"
          />
          {#if profileErrors.nativeLang}
            <span class="text-[11px] text-rose-600">{profileErrors.nativeLang}</span>
          {/if}
        </label>
        <label class="text-[11px] text-[var(--glass-text-muted)]">
          Anki deck
          <input
            class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
            list="anki-decks"
            bind:value={profileForm.ankiDeck}
            placeholder="LanguageImmersion::es"
          />
          {#if profileErrors.ankiDeck}
            <span class="text-[11px] text-rose-600">{profileErrors.ankiDeck}</span>
          {/if}
        </label>
      </div>
      <div class="mt-3 flex items-center gap-2">
        <button
          type="button"
          class="glass-focus rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-semibold text-white"
          onclick={createProfile}
        >
          Create profile
        </button>
        <span class="text-[11px] text-[var(--glass-text-muted)]">{status.profiles ?? ''}</span>
      </div>
    </section>

    <section id="translation" class="glass-surface mb-6 scroll-mt-24 p-4">
      <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-[15px] font-semibold">Translation</h2>
        <span
          class="glass-mono rounded-full border border-[var(--glass-border)] px-2 py-0.5 text-[10px] text-[var(--glass-text-muted)]"
        >
          {translationSummary}
        </span>
      </div>
      <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
        The browser translator works with no setup. Add a key when you want dictionary-style senses
        from a model you choose.
      </p>

      <label class="mb-3 flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={settings.builtinTranslatorEnabled}
          onchange={(event) =>
            saveSettings(
              { builtinTranslatorEnabled: (event.currentTarget as HTMLInputElement).checked },
              'byok',
            )}
        />
        Use the browser's built-in translator when available
      </label>

      <div class="rounded-lg border border-[var(--glass-border)] p-3">
        <h3 class="mb-1 text-[13px] font-medium">Bring your own key</h3>
        <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
          OpenAI, DeepSeek, Groq, OpenRouter or any OpenAI-compatible endpoint. The key is stored
          locally in this browser profile and only sent to the provider you configure.
        </p>

        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label class="text-[11px] text-[var(--glass-text-muted)]">
            Provider
            <select
              class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
              value={byokPreset}
              onchange={onPresetChange}
            >
              {#each BYOK_PRESETS as preset (preset.id)}
                <option value={preset.id}>{preset.label}</option>
              {/each}
            </select>
          </label>

          {#if byokPreset === 'custom'}
            <label class="text-[11px] text-[var(--glass-text-muted)]">
              Provider name
              <input
                class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
                bind:value={byokLabel}
              />
              {#if byokErrors.label}<span class="text-[11px] text-rose-600">
                  {byokErrors.label}
                </span>{/if}
            </label>

            <label class="text-[11px] text-[var(--glass-text-muted)]">
              Base URL
              <input
                class="glass-focus mt-1 w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
                bind:value={byokBaseUrl}
                placeholder="https://api.example.com/v1"
              />
              {#if byokErrors.baseUrl}<span class="text-[11px] text-rose-600">
                  {byokErrors.baseUrl}
                </span>{/if}
            </label>
          {:else}
            <div class="text-[11px] text-[var(--glass-text-muted)] sm:col-span-2">
              Endpoint
              <p
                class="glass-mono mt-1 truncate rounded-md border border-[var(--glass-border)] px-2 py-1 text-[12px]"
              >
                {byokBaseUrl}
              </p>
            </div>
          {/if}

          <label class="text-[11px] text-[var(--glass-text-muted)] sm:col-span-2">
            Model
            <div class="mt-1 flex gap-1">
              <input
                class="glass-focus w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
                list="byok-models"
                bind:value={byokModel}
                placeholder="Choose or type a model id"
              />
              <button
                type="button"
                class="glass-focus shrink-0 rounded-md border border-[var(--glass-border)] px-2 text-[11px]"
                disabled={busy.models === true}
                onclick={() => void loadModels()}
              >
                {busy.models
                  ? 'Loading…'
                  : byokModelSuggestions.length > 0
                    ? 'Refresh'
                    : 'Load models'}
              </button>
            </div>
            <datalist id="byok-models">
              {#each byokModelSuggestions as modelId (modelId)}
                <option value={modelId}></option>
              {/each}
            </datalist>
            <span class="mt-1 block text-[10px] text-[var(--glass-text-muted)]">
              The list is fetched from the provider's <span class="glass-mono">/models</span>
              with your key — nothing is hardcoded. Load it once, then pick.
            </span>
            {#if !byokModelIsKnown}
              <span class="block text-[11px] text-amber-600">
                “{byokModel}” is not in the provider's list — pick one from the list.
              </span>
            {/if}
            {#if byokErrors.model}<span class="text-[11px] text-rose-600">
                {byokErrors.model}
              </span>{/if}
            {#if byokErrors.baseUrl}<span class="block text-[11px] text-rose-600">
                {byokErrors.baseUrl}
              </span>{/if}
          </label>

          <label class="text-[11px] text-[var(--glass-text-muted)] sm:col-span-2">
            API key
            <div class="mt-1 flex gap-1">
              {#if keyField.editing}
                <input
                  class="glass-focus w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
                  type={revealKey ? 'text' : 'password'}
                  autocomplete="off"
                  value={keyField.draft}
                  placeholder="paste key"
                  oninput={(event) =>
                    (keyField = updateApiKeyDraft(
                      keyField,
                      (event.currentTarget as HTMLInputElement).value,
                    ))}
                />
                <button
                  type="button"
                  class="glass-focus rounded-md border border-[var(--glass-border)] px-2 text-[11px]"
                  aria-pressed={revealKey}
                  onclick={() => (revealKey = !revealKey)}
                >
                  {revealKey ? 'Hide' : 'Show'}
                </button>
                <button
                  type="button"
                  class="glass-focus rounded-md border border-[var(--glass-border)] px-2 text-[11px]"
                  onclick={cancelKeyEdit}
                >
                  Cancel
                </button>
              {:else}
                <input
                  class="glass-focus w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
                  readonly
                  value={apiKeyDisplayValue(keyField)}
                  placeholder="not configured"
                />
                <button
                  type="button"
                  class="glass-focus rounded-md border border-[var(--glass-border)] px-2 text-[11px]"
                  onclick={startKeyEdit}
                >
                  {keyField.hasSavedKey ? 'Replace' : 'Add'}
                </button>
              {/if}
            </div>
            {#if byokErrors.apiKey}<span class="text-[11px] text-rose-600">
                {byokErrors.apiKey}
              </span>{/if}
          </label>
        </div>

        <div class="mt-3 flex items-center gap-2">
          <button
            type="button"
            class="glass-focus rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-semibold text-white"
            onclick={saveByok}
          >
            Save provider
          </button>
          <button
            type="button"
            class="glass-focus rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-[12px]"
            disabled={busy.byok === true}
            onclick={testByok}
          >
            Test connection
          </button>
          <span class="text-[11px] text-[var(--glass-text-muted)]">{status.byok ?? ''}</span>
        </div>
      </div>
    </section>

    <section id="anki" class="glass-surface mb-6 scroll-mt-24 p-4">
      <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-[15px] font-semibold">Anki</h2>
        <span
          class="glass-mono rounded-full border border-[var(--glass-border)] px-2 py-0.5 text-[10px] text-[var(--glass-text-muted)]"
        >
          {anki.status}
        </span>
      </div>
      <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
        Desktop Anki must be open with AnkiConnect installed. Wordhord talks to it on
        <span class="glass-mono">127.0.0.1:8765</span>. Deck fields suggest the decks Anki reports
        after a successful connection test.
      </p>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label class="text-[11px] text-[var(--glass-text-muted)]">
          Deck for the active profile
          <div class="mt-1 flex gap-1">
            <input
              class="glass-focus w-full rounded-md border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[13px]"
              list="anki-decks"
              bind:value={deckDraft}
              disabled={!activeProfile}
            />
            <button
              type="button"
              class="glass-focus rounded-md border border-[var(--glass-border)] px-2 text-[11px]"
              onclick={saveDeck}
              disabled={!activeProfile}
            >
              Save
            </button>
          </div>
        </label>
        <div class="flex items-end gap-2">
          <button
            type="button"
            class="glass-focus rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-[12px]"
            disabled={busy.anki === true}
            onclick={testAnki}
          >
            Test connection
          </button>
          {#if anki.status === 'ok' && !anki.noteModelPresent}
            <button
              type="button"
              class="glass-focus rounded-lg bg-amber-500 px-3 py-1.5 text-[12px] font-semibold text-black"
              disabled={busy.anki === true}
              onclick={createNoteModel}
            >
              Create WordhordBasic note type
            </button>
          {/if}
        </div>
      </div>

      <p class="mt-2 text-[11px] text-[var(--glass-text-muted)]">{status.anki ?? ''}</p>

      <div class="mt-3 rounded-lg border border-[var(--glass-border)] p-3">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-[13px] font-medium">Two-way sync</h3>
          <span class="glass-mono text-[11px] text-[var(--glass-text-muted)]">
            Last sync: {formatSyncTime(activeProfile?.lastSyncedAt)}
          </span>
        </div>
        <div class="flex flex-col gap-2 text-[12px]">
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={syncConfig.pull}
              disabled={!activeProfile}
              onchange={(event) =>
                saveSync({ pull: (event.currentTarget as HTMLInputElement).checked })}
            />
            Pull notes and review state from Anki
          </label>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={syncConfig.pushGrades}
              disabled={!activeProfile}
              onchange={(event) =>
                saveSync({ pushGrades: (event.currentTarget as HTMLInputElement).checked })}
            />
            Push Wordhord content and review metadata to Anki
          </label>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={syncConfig.adoptSchedule}
              disabled={!activeProfile}
              onchange={(event) =>
                saveSync({ adoptSchedule: (event.currentTarget as HTMLInputElement).checked })}
            />
            Let Wordhord's schedule overwrite Anki's due and interval
          </label>
        </div>
        <p class="mt-2 text-[11px] text-[var(--glass-text-muted)]">
          By default Anki keeps ownership of its own intervals: Wordhord updates note content and
          never invents review timestamps. The last option is the only path that changes Anki's
          scheduler, and it asks for this explicit consent.
        </p>
        <div class="mt-2 flex items-center gap-2">
          <button
            type="button"
            class="glass-focus rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-semibold text-white"
            disabled={busy.anki === true || !activeProfile}
            onclick={syncNow}
          >
            {busy.anki ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>

      {#if anki.status === 'cors'}
        <div class="mt-3 rounded-lg bg-amber-500/10 p-3">
          <p class="mb-1 text-[12px] font-medium">Anki is blocking the extension</p>
          <p class="mb-2 text-[11px] text-[var(--glass-text-muted)]">
            Add this origin to AnkiConnect's <code>webCorsOriginList</code>, then restart Anki.
          </p>
          <pre class="glass-mono overflow-auto rounded-md bg-black/10 p-2 text-[11px]">{corsSnippet(
              ankiConnectOrigin,
            )}</pre>
          <button
            type="button"
            class="glass-focus mt-2 rounded-md border border-[var(--glass-border)] px-2 py-1 text-[11px]"
            onclick={() => copy(corsSnippet(ankiConnectOrigin), 'anki')}
          >
            Copy snippet
          </button>
        </div>
      {/if}

      {#if anki.status === 'ok' && !anki.noteModelPresent}
        <div class="mt-3 rounded-lg bg-amber-500/10 p-3">
          <p class="mb-1 text-[12px] font-medium">The WordhordBasic note type is missing</p>
          <p class="mb-2 text-[11px] text-[var(--glass-text-muted)]">
            Create it with the button above, or paste this into AnkiConnect yourself.
          </p>
          <pre
            class="glass-mono overflow-auto rounded-md bg-black/10 p-2 text-[11px]">{createModelSnippet()}</pre>
          <button
            type="button"
            class="glass-focus mt-2 rounded-md border border-[var(--glass-border)] px-2 py-1 text-[11px]"
            onclick={() => copy(createModelSnippet(), 'anki')}
          >
            Copy JSON
          </button>
        </div>
      {/if}
    </section>

    <section id="highlights" class="glass-surface mb-6 scroll-mt-24 p-4">
      <h2 class="mb-1 text-[15px] font-semibold">Highlights</h2>
      <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
        Translucent colors keep the page readable while marking saved and due words.
      </p>
      <label class="mb-3 flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={settings.highlight.enabled}
          onchange={(event) =>
            saveSettings(
              {
                highlight: {
                  ...settings.highlight,
                  enabled: (event.currentTarget as HTMLInputElement).checked,
                },
              },
              'highlights',
            )}
        />
        Highlight saved words on pages
      </label>

      <div class="flex flex-wrap items-center gap-4">
        <label class="flex items-center gap-2 text-[11px] text-[var(--glass-text-muted)]">
          Saved (not due)
          <input
            type="color"
            class="h-7 w-10 rounded border border-[var(--glass-border)] bg-transparent"
            value={savedHex}
            onchange={onSavedColor}
          />
        </label>
        <label class="flex items-center gap-2 text-[11px] text-[var(--glass-text-muted)]">
          Due for review
          <input
            type="color"
            class="h-7 w-10 rounded border border-[var(--glass-border)] bg-transparent"
            value={dueHex}
            onchange={onDueColor}
          />
        </label>
        <span class="text-[11px] text-[var(--glass-text-muted)]">{status.highlights ?? ''}</span>
      </div>
    </section>

    <TtsSettings />

    <section id="data" class="glass-surface scroll-mt-24 p-4">
      <h2 class="mb-1 text-[15px] font-semibold">Data</h2>
      <p class="mb-3 text-[11px] text-[var(--glass-text-muted)]">
        Back up before big changes. Importing replaces everything currently stored; the export file
        includes your cards, profiles and settings minus API keys.
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="glass-focus rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-[12px]"
          disabled={busy.data === true}
          onclick={exportData}
        >
          Export all data (JSON)
        </button>

        <label
          class="glass-focus cursor-pointer rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-[12px]"
        >
          Choose import file
          <input
            type="file"
            accept="application/json,.json"
            class="hidden"
            onchange={readImportFile}
          />
        </label>
        <span class="text-[11px] text-[var(--glass-text-muted)]">{status.data ?? ''}</span>
      </div>

      {#if importError}
        <p class="mt-2 text-[11px] text-rose-600">{importError}</p>
      {/if}

      {#if importPreview}
        <div class="mt-3 rounded-lg bg-amber-500/10 p-3">
          <p class="mb-2 text-[12px]">
            Import {importPreview.cards.length} cards and {importPreview.profiles.length} profiles? This
            replaces everything currently stored.
          </p>
          <div class="flex gap-2">
            <button
              type="button"
              class="glass-focus rounded-md bg-rose-600 px-3 py-1.5 text-[12px] font-semibold text-white"
              disabled={busy.data === true}
              onclick={confirmImport}
            >
              Replace my data
            </button>
            <button
              type="button"
              class="glass-focus rounded-md border border-[var(--glass-border)] px-3 py-1.5 text-[12px]"
              onclick={() => (importPreview = null)}
            >
              Cancel
            </button>
          </div>
        </div>
      {/if}
    </section>
  {/if}
</main>
