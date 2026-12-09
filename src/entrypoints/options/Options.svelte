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
    SELECTION_MODIFIER_KEYS,
    isValidProviderBaseUrl,
    providerOriginPattern,
    type ByokProviderConfig,
    type ExtensionSettings,
    type SelectionModifierKey,
  } from '../../core/domain/settings';
  import type { AnkiStatusResponse, AnkiSyncSummary } from '../../shared/protocol';
  import { extensionApi, extensionOrigin } from '../../shared/browser';
  import { send } from '../content/messaging';
  import TtsSettings from './TtsSettings.svelte';
  import { LANGUAGE_OPTIONS } from './language-options';
  import {
    formatBytes,
    prepareBuiltinTranslator,
    readBuiltinAvailability,
    type BuiltinAvailability,
    type BuiltinDownload,
    type BuiltinDownloadProgress,
  } from './builtin-translator';
  import {
    downloadPack,
    fetchPackManifest,
    installPackFromBytes,
    PackError,
    type PackDownloadProgress,
  } from '../../core/lexicon/download';
  import { findPack, type PackManifest } from '../../core/lexicon/manifest';
  import { PACK_RELEASE_BASE_URL, isPackReleaseConfigured } from '../../core/lexicon/release';
  import type { InstalledPack } from '../../core/lexicon/pack-store';
  import { IndexedDbLexiconPackStore } from '../../adapters/lexicon/indexeddb-pack-store';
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
  import HairlineButton from '../../ui/components/HairlineButton.svelte';
  import GlassInput from '../../ui/components/GlassInput.svelte';
  import GlassSelect from '../../ui/components/GlassSelect.svelte';
  import ModelPicker from '../../ui/components/ModelPicker.svelte';
  import PickCard from '../../ui/components/PickCard.svelte';
  import SettingRow from '../../ui/components/SettingRow.svelte';
  import ToggleSwitch from '../../ui/components/ToggleSwitch.svelte';
  import Modal from '../../ui/components/Modal.svelte';
  import Snippet from '../../ui/components/Snippet.svelte';
  import ThemeToggle from '../../ui/components/ThemeToggle.svelte';
  import ToastHost from '../../ui/components/ToastHost.svelte';
  import { toast } from '../../ui/toast.svelte';

  type Panel = 'profiles' | 'translation' | 'anki' | 'highlights' | 'speech' | 'data';

  const NAV: { id: Panel; label: string; group: 'Configuration' | 'Your data'; icon: string }[] = [
    {
      id: 'profiles',
      label: 'Profiles',
      group: 'Configuration',
      icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M9 7a4 4 0 1 0 0 .01',
    },
    {
      id: 'translation',
      label: 'Translation',
      group: 'Configuration',
      icon: 'm5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1m14 20-5-10-5 10M14 18h6',
    },
    {
      id: 'anki',
      label: 'Anki',
      group: 'Configuration',
      icon: 'm17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3',
    },
    {
      id: 'highlights',
      label: 'Highlights',
      group: 'Configuration',
      icon: 'm9 11-6 6v3h9l3-3m7-8-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4Z',
    },
    {
      id: 'speech',
      label: 'Speech',
      group: 'Configuration',
      icon: 'M11 5 6 9H2v6h4l5 4V5ZM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14',
    },
    {
      id: 'data',
      label: 'Data',
      group: 'Your data',
      icon: 'M2 3h20v5H2zM4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4',
    },
  ];

  let panel = $state<Panel>('profiles');
  let version = $state('');
  let settings = $state<ExtensionSettings>(DEFAULT_SETTINGS);
  let profiles = $state<LanguageProfile[]>([]);
  let counts = $state<Record<string, number>>({});
  let anki = $state<AnkiStatusResponse>({ status: 'unknown', noteModelPresent: false });
  let ankiPingMs = $state<number | null>(null);
  let loading = $state(true);
  let globalError = $state<string | null>(null);
  let status = $state<Record<string, string>>({});
  let busy = $state<Record<string, boolean>>({});

  function setBusy(section: string, value: boolean): void {
    busy = { ...busy, [section]: value };
  }

  let profileForm = $state({ targetLang: 'es', nativeLang: 'en', ankiDeck: defaultAnkiDeck('es') });
  let profileErrors = $state<Record<string, string | undefined>>({});
  let profileModal = $state(false);
  let editingProfileId = $state<string | null>(null);
  let modalMode = $state<'form' | 'delete'>('form');

  const savedByok = $derived(settings.byok.translation);
  // Seeded with the DeepSeek preset; onMount overwrites everything from saved settings.
  let byokPreset = $state('deepseek');
  let byokLabel = $state('DeepSeek');
  let byokBaseUrl = $state('https://api.deepseek.com/v1');
  let byokModel = $state('');
  let keyField = $state(emptyApiKeyField());
  let byokErrors = $state<ByokFieldErrors>({});
  let byokRevealed = $state(false);
  let revealKey = $state(false);
  let fetchedModels = $state<string[]>([]);
  let modelsLoading = $state(false);
  let modelsError = $state<string | null>(null);
  let testPill = $state<{ tone: 'ok' | 'warn' | 'err'; label: string } | null>(null);

  // ---------------------------------------------------- builtin translator (Solution C)
  let builtinStatus = $state<BuiltinAvailability>({ state: 'unsupported' });
  let builtinChecking = $state(false);
  let builtinDownloading = $state(false);
  let builtinProgress = $state<BuiltinDownloadProgress | null>(null);
  let builtinError = $state<string | null>(null);
  let builtinHandle: BuiltinDownload | null = null;
  let builtinRequestId = 0;

  // ---------------------------------------------------- offline dictionaries (Phase 4)
  const packStore = new IndexedDbLexiconPackStore();
  let packManifest = $state<PackManifest | null>(null);
  let packManifestError = $state<string | null>(null);
  let packInstalled = $state<InstalledPack | null>(null);
  let packChecking = $state(false);
  let packAction = $state<'download' | 'install' | 'remove' | null>(null);
  let packProgress = $state<PackDownloadProgress | null>(null);
  let packError = $state<string | null>(null);
  let packFileInput = $state<HTMLInputElement | null>(null);
  let packController: AbortController | null = null;

  const MODIFIER_LABELS: Record<SelectionModifierKey, string> = {
    Alt: 'Alt / Option',
    Shift: 'Shift',
    Control: 'Ctrl',
    Meta: 'Cmd / Meta',
  };
  const MODIFIER_OPTIONS = SELECTION_MODIFIER_KEYS.map((key) => ({
    value: key,
    label: MODIFIER_LABELS[key],
  }));

  let deckDraft = $state('');
  let syncConfig = $state<ProfileSyncConfig>({ ...DEFAULT_PROFILE_SYNC });
  let savedHex = $state('#facc15');
  let dueHex = $state('#34d399');

  const activeProfile = $derived(profiles.find((profile) => profile.active) ?? null);
  const translationSummary = $derived(
    savedByok ? `${savedByok.label} · ${savedByok.model}` : 'Browser translator only',
  );
  // Only the provider's own `/models` answer is offered: preset ids go stale per account.
  // The saved model is kept selectable after a refresh if the provider stopped listing it.
  const byokModelOptions = $derived.by(() => {
    const values = [...fetchedModels];
    const current = byokModel.trim();
    if (values.length > 0 && current.length > 0 && !values.includes(current)) {
      values.unshift(current);
    }
    return values.map((value) => ({ value, label: value }));
  });
  const byokSelected = $derived(Boolean(savedByok) || byokRevealed);
  // `chrome-extension://…` on Chrome, `moz-extension://…` on Firefox (see shared/browser.ts).
  const ankiConnectOrigin = $derived(extensionOrigin());
  const presetOptions = $derived(
    BYOK_PRESETS.map((preset) => ({ value: preset.id, label: preset.label })),
  );

  function languageLabel(code: string): string {
    return LANGUAGE_OPTIONS.find((language) => language.code === code)?.label ?? code.toUpperCase();
  }

  const builtinPair = $derived(
    activeProfile
      ? `${languageLabel(activeProfile.targetLang)} → ${languageLabel(activeProfile.nativeLang)}`
      : '',
  );
  const builtinStateLabel = $derived.by(() => {
    if (!settings.builtinTranslatorEnabled) return 'off';
    if (builtinChecking) return 'checking';
    if (builtinDownloading) return 'downloading';
    switch (builtinStatus.state) {
      case 'available':
        return 'ready';
      case 'downloadable':
        return 'not installed';
      case 'downloading':
        return 'downloading';
      case 'unsupported':
        return 'unsupported';
      default:
        return 'unavailable';
    }
  });
  const builtinTone = $derived(
    !settings.builtinTranslatorEnabled || builtinChecking
      ? 'accent'
      : builtinStatus.state === 'available'
        ? 'ok'
        : builtinStatus.state === 'downloadable' || builtinStatus.state === 'downloading'
          ? 'warn'
          : 'err',
  );
  const builtinPercent = $derived(
    builtinProgress?.fraction != null ? Math.round(builtinProgress.fraction * 100) : null,
  );
  const builtinProgressLabel = $derived.by(() => {
    if (!builtinProgress) {
      return 'starting…';
    }
    const parts = [formatBytes(builtinProgress.loaded)];
    if (builtinProgress.total > 0) {
      parts.push(`of ${formatBytes(builtinProgress.total)}`);
    }
    if (builtinPercent != null) {
      parts.push(`· ${builtinPercent}%`);
    }
    return parts.join(' ');
  });

  $effect(() => {
    const profile = activeProfile;
    const enabled = settings.builtinTranslatorEnabled;
    void refreshBuiltinStatus(profile?.targetLang ?? '', profile?.nativeLang ?? '', enabled);
  });

  // ---------------------------------------------------- offline dictionaries (Phase 4)

  const packPair = $derived(
    activeProfile ? `${activeProfile.targetLang}-${activeProfile.nativeLang}` : '',
  );
  const packEntry = $derived(
    packPair.length > 0 && packManifest ? (findPack(packManifest, packPair) ?? null) : null,
  );
  const packStatusLabel = $derived.by(() => {
    if (packAction === 'download') return 'downloading';
    if (packAction === 'install') return 'installing';
    if (packAction === 'remove') return 'removing';
    if (packPair.length === 0) return 'no profile';
    if (packInstalled) return 'installed';
    if (packChecking) return 'checking';
    if (packManifestError) return 'catalogue unavailable';
    if (packEntry) return 'not installed';
    return 'no pack';
  });
  const packTone = $derived.by(() => {
    if (packAction || packChecking) return 'warn';
    if (packInstalled) return 'ok';
    if (packManifestError) return 'err';
    return '';
  });
  const packPercent = $derived(
    packProgress?.fraction != null ? Math.round(packProgress.fraction * 100) : null,
  );
  const packUpdateAvailable = $derived(
    Boolean(packInstalled && packEntry && packEntry.version !== packInstalled.version),
  );

  let lastPackPair = '';
  $effect(() => {
    const pair = packPair;
    if (pair === lastPackPair) {
      return;
    }
    lastPackPair = pair;
    void refreshPackState();
  });

  async function refreshPackState(): Promise<void> {
    const pair = packPair;
    if (pair.length === 0) {
      packManifest = null;
      packManifestError = null;
      packInstalled = null;
      return;
    }
    try {
      packInstalled = await packStore.get(pair);
    } catch {
      packInstalled = null;
    }
    if (!isPackReleaseConfigured()) {
      packManifest = null;
      packManifestError =
        'Pack downloads are not configured in this build. Install a pack file instead.';
      return;
    }
    packChecking = true;
    try {
      const manifest = await fetchPackManifest(PACK_RELEASE_BASE_URL);
      if (packPair === pair) {
        packManifest = manifest;
        packManifestError = null;
      }
    } catch (cause) {
      if (packPair === pair) {
        packManifest = null;
        packManifestError = packErrorMessage(cause);
      }
    } finally {
      packChecking = false;
    }
  }

  async function ensurePackPermission(): Promise<string | null> {
    const origin = 'https://github.com/*';
    try {
      if (await extensionApi().permissions.contains({ origins: [origin] })) {
        return null;
      }
    } catch {
      /* fall through to the request */
    }
    try {
      const granted = await extensionApi().permissions.request({ origins: [origin] });
      return granted ? null : 'Wordhord needs permission for github.com to download packs';
    } catch {
      return 'Chrome refused the permission request';
    }
  }

  async function installPack(): Promise<void> {
    const entry = packEntry;
    const pair = packPair;
    if (!entry || pair.length === 0 || packAction) {
      return;
    }
    const permissionError = await ensurePackPermission();
    if (permissionError) {
      packError = permissionError;
      toast(permissionError, 'err');
      return;
    }

    packAction = 'download';
    packError = null;
    packProgress = { loaded: 0, total: entry.bytes, fraction: 0 };
    packController = new AbortController();
    try {
      const installed = await downloadPack({
        entry,
        baseUrl: PACK_RELEASE_BASE_URL,
        store: packStore,
        signal: packController.signal,
        onProgress: (progress) => {
          packProgress = progress;
        },
      });
      if (packPair === pair) {
        packInstalled = installed;
      }
      toast(`Installed the ${pair.toUpperCase()} offline dictionary`);
    } catch (cause) {
      if (cause instanceof PackError && cause.code === 'cancelled') {
        toast('Download cancelled');
      } else {
        const message = packErrorMessage(cause);
        packError = message;
        toast(message, 'err');
      }
    } finally {
      packAction = null;
      packController = null;
      packProgress = null;
    }
  }

  function cancelPackDownload(): void {
    packController?.abort();
  }

  async function removePack(): Promise<void> {
    const pair = packPair;
    if (pair.length === 0 || packAction) {
      return;
    }
    packAction = 'remove';
    packError = null;
    try {
      await packStore.remove(pair);
      if (packPair === pair) {
        packInstalled = null;
      }
      toast('Offline dictionary removed');
    } catch (cause) {
      const message = packErrorMessage(cause);
      packError = message;
      toast(message, 'err');
    } finally {
      packAction = null;
    }
  }

  function triggerPackFilePick(): void {
    packFileInput?.click();
  }

  async function installPackFromFileInput(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const pair = packPair;
    if (!file || pair.length === 0 || packAction) {
      return;
    }
    packAction = 'install';
    packError = null;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const installed = await installPackFromBytes({
        bytes,
        store: packStore,
        expectedPair: pair,
      });
      if (packPair === pair) {
        packInstalled = installed;
      }
      toast(`Installed ${file.name}`);
    } catch (cause) {
      const message = packErrorMessage(cause);
      packError = message;
      toast(message, 'err');
    } finally {
      packAction = null;
    }
  }

  function packErrorMessage(cause: unknown): string {
    return cause instanceof Error ? cause.message : 'Something went wrong.';
  }

  async function refreshBuiltinStatus(
    sourceLang: string,
    targetLang: string,
    enabled: boolean,
  ): Promise<void> {
    const requestId = ++builtinRequestId;
    builtinChecking = false;
    builtinError = null;
    if (!enabled) {
      builtinStatus = {
        state: 'unavailable',
        reason: 'Browser built-in translation is turned off.',
      };
      return;
    }
    if (sourceLang.length === 0 || targetLang.length === 0) {
      builtinStatus = {
        state: 'unavailable',
        reason: 'Add a language profile to check this pair.',
      };
      return;
    }
    builtinChecking = true;
    const result = await readBuiltinAvailability(sourceLang, targetLang);
    if (requestId !== builtinRequestId) {
      return;
    }
    builtinStatus = result;
    builtinChecking = false;
  }

  async function downloadBuiltinModel(): Promise<void> {
    const profile = activeProfile;
    if (!profile || builtinDownloading) {
      return;
    }
    builtinError = null;
    builtinDownloading = true;
    builtinProgress = { loaded: 0, total: 0, fraction: null };
    const handle = prepareBuiltinTranslator(profile.targetLang, profile.nativeLang, (progress) => {
      builtinProgress = progress;
    });
    builtinHandle = handle;
    try {
      const instance = await handle.result;
      // The model is installed now; the background creates its own instance on demand.
      instance.destroy();
      builtinStatus = { state: 'available' };
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The model download failed.';
      if (message !== 'Download cancelled') {
        builtinError = message;
      }
      builtinStatus = { state: 'downloadable' };
    } finally {
      builtinDownloading = false;
      builtinProgress = null;
      builtinHandle = null;
    }
  }

  function cancelBuiltinDownload(): void {
    builtinHandle?.cancel();
  }

  function checkBuiltinAgain(): void {
    const profile = activeProfile;
    void refreshBuiltinStatus(
      profile?.targetLang ?? '',
      profile?.nativeLang ?? '',
      settings.builtinTranslatorEnabled,
    );
  }

  function focusOfflineDictionary(): void {
    document
      .getElementById('offline-dictionary')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  onMount(async () => {
    try {
      version = extensionApi().runtime.getManifest().version;
    } catch {
      version = '';
    }

    const [settingsResult, profilesResult, ankiResult] = await Promise.all([
      send('GetSettings', {}),
      send('GetProfiles', {}),
      (async () => {
        const start = performance.now();
        const response = await send('AnkiStatus', {});
        if (response.ok) {
          ankiPingMs = Math.max(1, Math.round(performance.now() - start));
        }
        return response;
      })(),
    ]);

    if (settingsResult.ok) {
      settings = settingsResult.value;
      applySettingsToForms(settingsResult.value);
    } else {
      globalError = settingsResult.error.message;
    }
    if (profilesResult.ok) {
      profiles = profilesResult.value;
      void refreshCounts();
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
      byokRevealed = true;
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

  async function refreshProfiles(): Promise<void> {
    const refreshed = await send('GetProfiles', {});
    if (refreshed.ok) {
      profiles = refreshed.value;
      void refreshCounts();
    }
  }

  async function refreshCounts(): Promise<void> {
    const next: Record<string, number> = {};
    await Promise.all(
      profiles.map(async (profile) => {
        const response = await send('ListCards', { profileId: profile.id });
        if (response.ok) {
          next[profile.id] = response.value.length;
        }
      }),
    );
    counts = next;
  }

  function setStatus(section: string, message: string): void {
    status = { ...status, [section]: message };
  }

  async function saveSettings(patch: Partial<ExtensionSettings>, section: string): Promise<void> {
    const result = await send('SetSettings', { patch });
    if (result.ok) {
      settings = result.value;
      setStatus(section, 'Saved');
      toast('Saved');
    } else {
      setStatus(section, result.error.message);
    }
  }

  // ------------------------------------------------------------ profiles

  function openAddProfile(): void {
    editingProfileId = null;
    modalMode = 'form';
    profileErrors = {};
    profileForm = {
      targetLang: 'es',
      nativeLang: 'en',
      ankiDeck: defaultAnkiDeck('es'),
    };
    profileModal = true;
  }

  function openEditProfile(profile: LanguageProfile): void {
    editingProfileId = profile.id;
    modalMode = 'form';
    profileErrors = {};
    profileForm = {
      targetLang: profile.targetLang,
      nativeLang: profile.nativeLang,
      ankiDeck: profile.ankiDeck,
    };
    profileModal = true;
  }

  function closeProfileModal(): void {
    profileModal = false;
    modalMode = 'form';
    profileErrors = {};
  }

  async function saveProfile(): Promise<void> {
    const result = validateProfileForm(profileForm);
    profileErrors = result.errors;
    if (!result.valid) {
      return;
    }

    const response = await send('PutProfile', {
      id: editingProfileId ?? undefined,
      targetLang: profileForm.targetLang.trim(),
      nativeLang: profileForm.nativeLang.trim(),
      ankiDeck: profileForm.ankiDeck.trim(),
      makeActive: editingProfileId ? undefined : true,
    });

    if (!response.ok) {
      profileErrors = { targetLang: response.error.message };
      return;
    }
    await refreshProfiles();
    closeProfileModal();
    toast(editingProfileId ? 'Profile updated' : 'Profile created and activated');
  }

  async function activateProfile(id: string): Promise<void> {
    const response = await send('SetActiveProfile', { id });
    if (!response.ok) {
      toast(response.error.message, 'err');
      return;
    }
    await refreshProfiles();
    toast('Active profile updated');
  }

  async function removeProfile(): Promise<void> {
    if (!editingProfileId) {
      return;
    }
    const response = await send('DeleteProfile', { id: editingProfileId });
    if (!response.ok) {
      toast(response.error.message, 'err');
      return;
    }
    await refreshProfiles();
    closeProfileModal();
    toast('Profile deleted');
  }

  // ------------------------------------------------------------ translation (BYOK)

  function startKeyEdit(): void {
    keyField = beginApiKeyEdit(keyField);
  }

  function cancelKeyEdit(): void {
    keyField = cancelApiKeyEdit(keyField, savedByok?.apiKey ?? '');
  }

  async function ensurePermission(baseUrl: string): Promise<string | null> {
    const pattern = providerOriginPattern(baseUrl);
    if (!pattern) {
      return null;
    }
    // Do not re-prompt (or risk a refusal) for an origin the extension already holds.
    try {
      if (await extensionApi().permissions.contains({ origins: [pattern] })) {
        return null;
      }
    } catch {
      /* fall through to the request */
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
    setStatus('byok', 'Provider saved');
    toast('Provider saved');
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
    // Show the fetching state immediately instead of flashing the empty prompt.
    modelsLoading = true;
    if (!(await hasOriginPermission(saved.baseUrl))) {
      modelsLoading = false;
      return;
    }
    try {
      await loadModels({ quiet: true });
    } finally {
      modelsLoading = false;
    }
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
      modelsError = 'Enter a valid https base URL first';
      if (!quiet) {
        byokErrors = { baseUrl: modelsError };
      }
      return;
    }
    if (apiKey.trim().length === 0) {
      modelsError = 'Add an API key, then fetch the models it can reach';
      if (!quiet) {
        byokErrors = { apiKey: modelsError };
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
        modelsError = permissionError;
        byokErrors = { baseUrl: permissionError };
        return;
      }
    }

    modelsLoading = true;
    modelsError = null;
    setBusy('models', true);
    const response = await send('ListProviderModels', { config });
    setBusy('models', false);
    modelsLoading = false;
    if (!response.ok) {
      modelsError = response.error.message;
      if (!quiet) {
        setStatus('byok', response.error.message);
      }
      return;
    }
    fetchedModels = response.value.models;
    if (fetchedModels.length === 0) {
      modelsError = `${config.label} returned no chat models`;
      setStatus('byok', modelsError);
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
    testPill = { tone: 'warn', label: 'Testing…' };
    const start = performance.now();
    const response = await send('TestByokTranslation', { config });
    const ms = Math.max(1, Math.round(performance.now() - start));
    setBusy('byok', false);
    if (response.ok) {
      testPill = { tone: 'ok', label: `Connected · ${ms} ms` };
      setStatus('byok', response.value.message);
    } else {
      testPill = { tone: 'err', label: 'Failed' };
      setStatus('byok', response.error.message);
    }
  }

  function onPresetChange(id: string): void {
    byokPreset = id;
    const applied = applyPreset(id, { apiKey: providerKey(), label: byokLabel });
    fetchedModels = [];
    modelsError = null;
    modelsLoading = false;
    byokErrors = {};
    testPill = null;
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

  // ------------------------------------------------------------ anki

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
    await refreshProfiles();
    setStatus('anki', 'Deck saved');
    toast('Deck saved');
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
    await refreshProfiles();
    setStatus('anki', 'Sync settings saved');
    toast('Sync settings saved');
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
    await refreshProfiles();
    const summary: AnkiSyncSummary = response.value;
    setStatus(
      'anki',
      `Synced: ${summary.pulled} pulled, ${summary.pushed} pushed, ${summary.updated} updated,` +
        ` ${summary.conflicts} conflicts, ${summary.orphans} orphaned`,
    );
  }

  function formatSyncTime(value: string | null | undefined): string {
    if (!value) {
      return 'never';
    }
    return new Date(value).toLocaleString();
  }

  async function testAnki(): Promise<void> {
    setBusy('anki', true);
    const start = performance.now();
    const response = await send('AnkiStatus', {});
    const ms = Math.max(1, Math.round(performance.now() - start));
    setBusy('anki', false);
    if (!response.ok) {
      setStatus('anki', response.error.message);
      return;
    }
    anki = response.value;
    ankiPingMs = response.value.status === 'ok' ? ms : null;
  }

  async function createNoteModel(): Promise<void> {
    setBusy('anki', true);
    const response = await send('CreateAnkiNoteModel', {});
    setBusy('anki', false);
    if (!response.ok) {
      setStatus('anki', response.error.message);
      return;
    }
    setStatus('anki', 'Note type created');
    toast('Note type created');
    await testAnki();
  }

  // ------------------------------------------------------------ highlights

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

  // ------------------------------------------------------------ data

  function openDashboard(): void {
    window.open(extensionApi().runtime.getURL('dashboard.html'), '_blank');
  }

  $effect(() => {
    // The pill instance is drawn once per result; nothing else to do.
    return () => {
      if (testPill?.tone === 'warn') {
        testPill = null;
      }
    };
  });
</script>

<svelte:head>
  <title>Wordhord — settings</title>
</svelte:head>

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

<div class="shell">
  <header class="topbar">
    <div class="brand">
      <span class="mark">W</span>
      <span>Wordhord</span>
      <span class="sub">settings</span>
    </div>
    <div class="spacer"></div>
    <div class="topbar-actions">
      <ThemeToggle />
    </div>
  </header>

  {#if globalError}
    <p class="pill err mb-4" role="alert"><span class="dot"></span>{globalError}</p>
  {/if}

  {#if loading}
    <div class="card pad">
      <p class="mono text-[13px] text-[var(--fg-muted)]">loading…</p>
    </div>
  {:else}
    <div class="settings-body">
      <aside class="card sidenav" aria-label="Settings sections">
        {#each ['Configuration', 'Your data'] as group (group)}
          <div class="group-label">{group}</div>
          {#each NAV.filter((entry) => entry.group === group) as entry (entry.id)}
            <button
              type="button"
              class:active={panel === entry.id}
              aria-current={panel === entry.id ? 'page' : undefined}
              onclick={() => (panel = entry.id)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d={entry.icon}></path>
              </svg>
              {entry.label}
            </button>
          {/each}
        {/each}
        <div class="foot">
          <p>
            <strong>Local-first.</strong>
            Nothing leaves this device.
          </p>
          <p class="mono">wordhord {version}</p>
        </div>
      </aside>

      <main class="min-w-0">
        <!-- ================================================== Profiles -->
        <section
          class="panel"
          class:active={panel === 'profiles'}
          aria-label="Profiles"
          data-panel="profiles"
        >
          <div class="section-head">
            <h2>Profiles</h2>
            <span class="hint">one learning language, one native language, one Anki deck</span>
          </div>

          {#if profiles.length === 0}
            <div class="card pad">
              <p class="text-[13px] text-[var(--fg-muted)]">
                No profiles yet — add your first language to start scanning pages.
              </p>
            </div>
          {:else}
            {#each profiles as profile (profile.id)}
              <div class="profile-row" class:active={profile.active}>
                <span class="flag">{profile.targetLang.slice(0, 2).toUpperCase()}</span>
                <div class="meta">
                  <p class="langs">
                    {languageLabel(profile.targetLang)} → {languageLabel(profile.nativeLang)}
                    {#if profile.active}
                      <span class="pill accent"><span class="dot"></span>active</span>
                    {/if}
                  </p>
                  <p class="deck">
                    {profile.ankiDeck}
                    {#if counts[profile.id] !== undefined}
                      · {counts[profile.id]}
                      {counts[profile.id] === 1 ? 'word' : 'words'}
                    {/if}
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  {#if !profile.active}
                    <HairlineButton
                      variant="ghost"
                      size="sm"
                      onclick={() => activateProfile(profile.id)}
                    >
                      Activate
                    </HairlineButton>
                  {/if}
                  <HairlineButton size="sm" onclick={() => openEditProfile(profile)}>
                    Edit
                  </HairlineButton>
                </div>
              </div>
            {/each}
          {/if}

          <HairlineButton variant="primary" class="mt-3" onclick={openAddProfile}>
            Add language
          </HairlineButton>
        </section>

        <!-- ================================================== Translation -->
        <section
          class="panel"
          class:active={panel === 'translation'}
          aria-label="Translation"
          data-panel="translation"
        >
          <div class="section-head">
            <h2>Translation</h2>
            <span class="pill mono">{translationSummary}</span>
          </div>

          <div class="pick-grid">
            <PickCard
              selected={settings.builtinTranslatorEnabled}
              title="Browser built-in"
              description="Chrome's on-device translator. No setup, no key — works whenever the browser supports the pair."
              onselect={() =>
                saveSettings(
                  { builtinTranslatorEnabled: !settings.builtinTranslatorEnabled },
                  'byok',
                )}
            >
              <span class="pill mono">free</span>
              <span class="pill mono">on-device</span>
            </PickCard>
            <PickCard
              selected={byokSelected}
              title="Bring your own key"
              description="Any OpenAI-compatible chat endpoint. Dictionary-style senses from a model you choose."
              onselect={() => {
                byokRevealed = true;
              }}
            >
              <span class="pill mono">senses + POS</span>
              <span class="pill mono">key stays local</span>
            </PickCard>
          </div>

          <div class="card pad mt-4" id="builtin-translator-card">
            <div class="section-head">
              <h2 class="text-[14px]">Browser translator model</h2>
              <span class="pill mono {builtinTone}">
                <span class="dot"></span>{builtinStateLabel}
              </span>
            </div>

            {#if !settings.builtinTranslatorEnabled}
              <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                The browser built-in translator is turned off. Turn it on above to install a model,
                or keep using a BYOK provider.
              </p>
            {:else if builtinChecking}
              <p class="mt-1 text-[12.5px] text-[var(--fg-muted)]">
                Checking the model for {builtinPair}…
              </p>
            {:else if builtinStatus.state === 'available'}
              <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                Ready for {builtinPair}. Chrome downloaded this on-device model and can remove it;
                translations never leave your device.
              </p>
            {:else if builtinStatus.state === 'downloadable'}
              <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                Chrome will download the {builtinPair} model from Google, usually tens of MB. The download
                is managed by Chrome and can be removed later. Translation runs on your device.
              </p>
              {#if !builtinDownloading}
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <HairlineButton variant="primary" size="sm" onclick={downloadBuiltinModel}>
                    Download model
                  </HairlineButton>
                  <HairlineButton size="sm" onclick={checkBuiltinAgain}>Check again</HairlineButton>
                </div>
              {/if}
            {:else if builtinStatus.state === 'downloading'}
              <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                Chrome is already downloading the {builtinPair} model. This card updates when it finishes.
              </p>
            {:else if builtinStatus.state === 'unsupported'}
              <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                {builtinStatus.reason ??
                  'This browser does not expose the built-in Translator API.'}
                Use a BYOK provider, or the offline dictionary packs in development.
              </p>
              <div class="mt-3">
                <HairlineButton size="sm" onclick={focusOfflineDictionary}>
                  See offline dictionary options
                </HairlineButton>
              </div>
            {:else}
              <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                {builtinStatus.reason ?? `Chrome has no built-in model for ${builtinPair}.`}
                Try a BYOK provider instead.
              </p>
            {/if}

            {#if builtinDownloading}
              <div class="mt-3">
                <div class="flex items-center justify-between gap-2 text-[11.5px]">
                  <span class="text-[var(--fg-muted)]">{builtinProgressLabel}</span>
                  <HairlineButton size="sm" onclick={cancelBuiltinDownload}>Cancel</HairlineButton>
                </div>
                <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--glass-inset)]">
                  <div
                    class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                    style={`width: ${builtinPercent ?? 0}%`}
                  ></div>
                </div>
              </div>
            {/if}

            {#if builtinError}
              <p class="mt-2 text-[11.5px] text-[var(--danger)]">{builtinError}</p>
            {/if}
          </div>

          {#if byokSelected}
            <div class="card pad mt-4">
              <h3 class="text-[14px] font-bold">Provider</h3>
              <p class="mt-1 text-[11.5px] text-[var(--fg-faint)]">
                OpenAI, DeepSeek, Groq, OpenRouter or any OpenAI-compatible endpoint.
              </p>

              <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <GlassSelect
                  label="Provider"
                  value={byokPreset}
                  options={presetOptions}
                  onchange={onPresetChange}
                />

                {#if byokPreset === 'custom'}
                  <GlassInput label="Provider name" bind:value={byokLabel} />
                  <GlassInput
                    label="Base URL"
                    mono
                    bind:value={byokBaseUrl}
                    placeholder="https://api.example.com/v1"
                  />
                  {#if byokErrors.baseUrl}
                    <p class="text-[11.5px] text-[var(--danger)] sm:col-span-2">
                      {byokErrors.baseUrl}
                    </p>
                  {/if}
                {:else}
                  <div class="sm:col-span-2">
                    <p class="field-label">Endpoint</p>
                    <p
                      class="mono truncate rounded-lg bg-[var(--glass-inset)] px-3 py-2 text-[12px]"
                    >
                      {byokBaseUrl}
                    </p>
                  </div>
                {/if}

                <div class="sm:col-span-2">
                  <ModelPicker
                    label="Model"
                    bind:value={byokModel}
                    onchange={(value) => (byokModel = value)}
                    options={byokModelOptions}
                    loading={modelsLoading || busy.models === true}
                    error={modelsError}
                    emptyLabel={`Fetch ${byokLabel}'s model list to choose a model.`}
                    fetchLabel="Fetch models"
                    onfetch={() => void loadModels()}
                    hint={`Read live from ${byokLabel}'s /models answer for your key — nothing is hardcoded and no id is typed.`}
                  />
                  {#if byokErrors.model}
                    <span class="mt-1 block text-[11.5px] text-[var(--danger)]">
                      {byokErrors.model}
                    </span>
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
                            (keyField = updateApiKeyDraft(
                              keyField,
                              (event.currentTarget as HTMLInputElement).value,
                            ))}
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
                        <HairlineButton size="sm" class="shrink-0" onclick={startKeyEdit}>
                          {keyField.hasSavedKey ? 'Replace' : 'Add'}
                        </HairlineButton>
                      {/if}
                    </div>
                    {#if byokErrors.apiKey}
                      <span class="text-[11.5px] text-[var(--danger)]">{byokErrors.apiKey}</span>
                    {/if}
                  </label>
                  <p class="mono mt-2 text-[10.5px] text-[var(--fg-faint)]">
                    stored only in this browser's local storage, sent only to the provider you
                    configure, and never included in exports
                  </p>
                </div>
              </div>

              <div class="mt-4 flex flex-wrap items-center gap-2">
                <HairlineButton variant="primary" onclick={saveByok}>Save provider</HairlineButton>
                <HairlineButton disabled={busy.byok === true} onclick={testByok}>
                  Test connection
                </HairlineButton>
                {#if testPill}
                  <span
                    class="pill {testPill.tone === 'warn'
                      ? 'warn'
                      : testPill.tone === 'err'
                        ? 'err'
                        : 'ok'} mono"
                  >
                    <span class="dot"></span>{testPill.label}
                  </span>
                {/if}
              </div>
              {#if status.byok}
                <p class="mt-2 text-[11.5px] text-[var(--fg-muted)]">{status.byok}</p>
              {/if}
            </div>
          {/if}

          <div class="card pad mt-4">
            <div class="section-head">
              <h2 class="text-[14px]">Page selection</h2>
              <span class="hint">one gesture for multi-word cards</span>
            </div>
            <div class="grid items-start gap-3 sm:grid-cols-2">
              <GlassSelect
                label="Modifier key"
                value={settings.selectionModifierKey ?? 'Alt'}
                options={MODIFIER_OPTIONS}
                onchange={(value) =>
                  saveSettings(
                    { selectionModifierKey: value as SelectionModifierKey },
                    'selection',
                  )}
              />
              <p class="text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                Hold this key while selecting text to keep the whole phrase as one token, saved with
                part of speech <span class="mono">phrase</span>. Without the key, selecting a single
                word still snaps to the longest saved phrase around it, and a plain click looks the
                word up in place.
              </p>
            </div>
          </div>

          <div class="card pad mt-4">
            <div class="section-head">
              <h2 class="text-[14px]">How a word gets translated</h2>
              <span class="hint">the fallback chain, first answer wins</span>
            </div>
            <div class="kv">
              <span class="k">
                <span class="mono mr-2 text-[var(--fg-faint)]">1</span>BYOK provider
              </span>
              <span class="v mono">
                {savedByok ? `${savedByok.label} · ${savedByok.model}` : 'not configured'}
              </span>
            </div>
            <div class="kv">
              <span class="k">
                <span class="mono mr-2 text-[var(--fg-faint)]">2</span>
                Browser built-in
              </span>
              <span class="v mono">
                {settings.builtinTranslatorEnabled ? builtinStateLabel : 'off'}
              </span>
            </div>
            <div class="kv">
              <span class="k">
                <span class="mono mr-2 text-[var(--fg-faint)]">3</span>
                Offline dictionary
              </span>
              <span class="v mono">{packStatusLabel}</span>
            </div>
            <div class="kv">
              <span class="k">
                <span class="mono mr-2 text-[var(--fg-faint)]">4</span>
                Open in Google Translate
              </span>
              <span class="v mono">always offered</span>
            </div>
          </div>

          <div class="card pad mt-4" id="offline-dictionary">
            <div class="section-head">
              <h2 class="text-[14px]">Discovery data</h2>
              <span class="pill mono {packTone}">
                <span class="dot"></span>{packStatusLabel}
              </span>
            </div>
            <p class="mt-1 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
              Wiktionary packs add senses, parts of speech and examples to the lookup fallback
              chain. They install once per browser and work offline; the first pack is Spanish →
              English, with French, German and Russian to follow.
            </p>

            {#if packPair.length === 0}
              <p class="mt-3 text-[12.5px] text-[var(--fg-muted)]">
                Add a language profile to choose a pack.
              </p>
            {:else}
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <span class="pill mono">{packPair.toUpperCase()}</span>
                {#if packEntry}
                  <span class="pill mono">{formatBytes(packEntry.bytes)}</span>
                  <span class="pill mono">{packEntry.lemmaCount.toLocaleString()} lemmas</span>
                  <span class="pill mono">v{packEntry.version}</span>
                {/if}
                {#if packInstalled}
                  <span class="pill mono ok">installed {formatBytes(packInstalled.bytes)}</span>
                {/if}
              </div>

              {#if packChecking}
                <p class="mt-3 text-[12.5px] text-[var(--fg-muted)]">
                  Checking the pack catalogue…
                </p>
              {:else if packManifestError}
                <p class="mt-3 text-[12.5px] text-[var(--fg-muted)]">{packManifestError}</p>
              {:else if !packEntry}
                <p class="mt-3 text-[12.5px] text-[var(--fg-muted)]">
                  No {packPair.toUpperCase()} pack is published yet.
                </p>
              {:else}
                <p class="mt-3 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
                  {#if packInstalled}
                    Lookups prefer this pack before the network.
                    {#if packUpdateAvailable}An update is available.{/if}
                  {:else}
                    Download the {packPair.toUpperCase()} pack to make lookups work with zero network
                    and no key.
                  {/if}
                </p>
              {/if}

              {#if packError}
                <p class="pill err mt-3" role="alert"><span class="dot"></span>{packError}</p>
              {/if}

              {#if packAction}
                <div class="mt-3">
                  <div class="flex items-center justify-between gap-2 text-[11.5px]">
                    <span class="text-[var(--fg-muted)]">
                      {packAction === 'download'
                        ? 'Downloading'
                        : packAction === 'install'
                          ? 'Installing'
                          : 'Removing'}…
                    </span>
                    {#if packProgress}
                      <span class="mono text-[var(--fg-faint)]">
                        {formatBytes(packProgress.loaded)}{packProgress.total > 0
                          ? ` of ${formatBytes(packProgress.total)}`
                          : ''}{packPercent != null ? ` · ${packPercent}%` : ''}
                      </span>
                    {/if}
                  </div>
                  {#if packAction === 'download'}
                    <div
                      class="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--glass-inset)]"
                    >
                      <div
                        class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                        style={`width: ${packPercent ?? 0}%`}
                      ></div>
                    </div>
                  {/if}
                </div>
              {/if}

              <div class="mt-4 flex flex-wrap gap-2">
                {#if packAction === 'download'}
                  <HairlineButton variant="ghost" onclick={cancelPackDownload}>
                    Cancel
                  </HairlineButton>
                {:else if packEntry && !packAction}
                  <HairlineButton variant="primary" onclick={installPack}>
                    {packInstalled ? 'Update pack' : 'Install pack'}
                  </HairlineButton>
                {/if}
                {#if packInstalled && !packAction}
                  <HairlineButton variant="ghost" onclick={removePack}>Remove</HairlineButton>
                {/if}
                {#if !packAction}
                  <HairlineButton variant="ghost" onclick={triggerPackFilePick}>
                    Install from file…
                  </HairlineButton>
                {/if}
              </div>
              <input
                bind:this={packFileInput}
                type="file"
                accept=".gz,application/gzip"
                class="hidden"
                onchange={installPackFromFileInput}
              />
              <p class="mt-3 text-[11.5px] leading-relaxed text-[var(--fg-faint)]">
                Packs are CC BY-SA 4.0 data from Wiktionary and Tatoeba; the source NOTICE ships
                with each pack.
              </p>
            {/if}
          </div>
        </section>

        <!-- ================================================== Anki -->
        <section class="panel" class:active={panel === 'anki'} aria-label="Anki" data-panel="anki">
          <div class="section-head">
            <h2>Anki</h2>
            <span class="hint">
              desktop Anki with AnkiConnect on
              <span class="mono">127.0.0.1:8765</span>
            </span>
          </div>

          <div class="card pad">
            <div class="flex flex-wrap items-center gap-3">
              <span
                class="pill {anki.status === 'ok'
                  ? 'ok'
                  : anki.status === 'cors'
                    ? 'warn'
                    : anki.status === 'down'
                      ? 'err'
                      : ''}"
              >
                <span class="dot"></span>{anki.status}
              </span>
              <span class="mono text-[11px] text-[var(--fg-muted)]">
                {anki.status === 'ok'
                  ? `${ankiPingMs ?? '—'} ms · ${anki.decks?.length ?? 0} decks · note type ${anki.noteModelPresent ? 'present' : 'missing'}`
                  : 'Anki is unreachable from this browser'}
              </span>
              <span class="spacer"></span>
              <HairlineButton size="sm" disabled={busy.anki === true} onclick={testAnki}>
                Re-test
              </HairlineButton>
              {#if anki.status === 'ok' && !anki.noteModelPresent}
                <HairlineButton size="sm" disabled={busy.anki === true} onclick={createNoteModel}>
                  Create note type
                </HairlineButton>
              {/if}
              <HairlineButton
                variant="primary"
                size="sm"
                disabled={busy.anki === true || !activeProfile}
                onclick={syncNow}
              >
                {busy.anki ? 'Syncing…' : 'Sync now'}
              </HairlineButton>
            </div>

            <div class="kv mt-2">
              <span class="k">Last sync</span>
              <span class="v mono">{formatSyncTime(activeProfile?.lastSyncedAt)}</span>
            </div>
            <div class="kv">
              <span class="k">Note type</span>
              <span class="v mono">
                {#if anki.status === 'ok' && anki.noteModelPresent}
                  <span class="text-[var(--ok)]">WordhordBasic present</span>
                {:else if anki.status === 'ok'}
                  <span class="text-[var(--danger)]">WordhordBasic missing</span>
                {:else}
                  check after connecting
                {/if}
              </span>
            </div>
            <div class="kv">
              <span class="k">
                Deck for {activeProfile
                  ? `${languageLabel(activeProfile.targetLang)}`
                  : 'this profile'}
              </span>
              <span class="v flex items-center justify-end gap-2">
                <input
                  class="input glass-focus w-44"
                  list="anki-decks"
                  bind:value={deckDraft}
                  disabled={!activeProfile}
                />
                <HairlineButton size="sm" disabled={!activeProfile} onclick={saveDeck}>
                  Save
                </HairlineButton>
              </span>
            </div>
            {#if status.anki}
              <p class="mt-2 text-[11.5px] text-[var(--fg-muted)]">{status.anki}</p>
            {/if}
          </div>

          <div class="card pad mt-4">
            <div class="section-head">
              <h2 class="text-[14px]">Two-way sync</h2>
              <span class="hint">who owns what in Anki</span>
            </div>
            <SettingRow
              title="Pull reviews"
              description="Anki notes tagged wordhord are linked or created as cards. When Anki reviewed a note
                more recently, its FSRS state is adopted — latest review wins, ties go to Anki."
            >
              <ToggleSwitch
                checked={syncConfig.pull}
                disabled={!activeProfile}
                ariaLabel="Pull notes and review state from Anki"
                onchange={(checked) => void saveSync({ pull: checked })}
              />
            </SettingRow>
            <SettingRow
              title="Push grades"
              description="Content updates and review metadata are written into Anki notes — new cards go out
                with addNotes, later saves update note fields. Wordhord never invents review timestamps."
            >
              <ToggleSwitch
                checked={syncConfig.pushGrades}
                disabled={!activeProfile}
                ariaLabel="Push Wordhord content and review metadata to Anki"
                onchange={(checked) => void saveSync({ pushGrades: checked })}
              />
            </SettingRow>
            <SettingRow
              title="Adopt Wordhord's schedule"
              description="The only path that changes Anki's own scheduler: writes Wordhord's due date and
                interval through setSpecificValueOfCard. Off by default — Anki keeps its intervals."
            >
              <ToggleSwitch
                checked={syncConfig.adoptSchedule}
                disabled={!activeProfile}
                ariaLabel="Let Wordhord's schedule overwrite Anki's due and interval"
                onchange={(checked) => void saveSync({ adoptSchedule: checked })}
              />
            </SettingRow>
          </div>

          <details class="card pad mt-4">
            <summary class="cursor-pointer text-[13.5px] font-semibold glass-focus">
              Connection trouble?
            </summary>
            <p class="mt-2 text-[12px] text-[var(--fg-muted)]">
              Anki desktop must be running, with AnkiConnect installed. If Anki is up but the status
              says
              <span class="mono">cors</span>, add this origin to AnkiConnect's
              <span class="mono">webCorsOriginList</span>
              and restart Anki.
            </p>
            <div class="mt-2">
              <Snippet code={corsSnippet(ankiConnectOrigin)} />
            </div>
            {#if anki.status === 'ok' && !anki.noteModelPresent}
              <p class="mt-3 text-[12px] text-[var(--fg-muted)]">
                The WordhordBasic note type is still missing — create it above, or paste this into
                AnkiConnect yourself.
              </p>
              <div class="mt-2">
                <Snippet code={createModelSnippet()} />
              </div>
            {/if}
          </details>
        </section>

        <!-- ================================================== Highlights -->
        <section
          class="panel"
          class:active={panel === 'highlights'}
          aria-label="Highlights"
          data-panel="highlights"
        >
          <div class="section-head">
            <h2>Highlights</h2>
            <span class="hint">what saved and due words look like on a page</span>
          </div>

          <div class="card pad">
            <p class="hl-preview">
              El informe era
              <span class="hl-saved" style="background: {settings.highlight.savedColor};">
                sorprendente
              </span>, pero
              <span class="hl-due" style="background: {settings.highlight.dueColor};">correr</span>
              cada mañana sigue costando.
            </p>
            <p class="mt-2 text-[11px] text-[var(--fg-faint)]">
              Live preview — the same rgba values the content script paints with
              <span class="mono">::highlight()</span>.
            </p>

            <div class="swatch-row">
              <label class="swatch">
                <input
                  class="swatch-input"
                  type="color"
                  value={savedHex}
                  aria-label="Saved word highlight color"
                  disabled={!settings.highlight.enabled}
                  onchange={onSavedColor}
                />
                <span class="min-w-0">
                  <span class="block text-[12px] font-semibold">Saved words</span>
                  <span class="mono block truncate text-[10.5px] text-[var(--fg-faint)]">
                    {settings.highlight.savedColor}
                  </span>
                </span>
              </label>
              <label class="swatch">
                <input
                  class="swatch-input"
                  type="color"
                  value={dueHex}
                  aria-label="Due word highlight color"
                  disabled={!settings.highlight.enabled}
                  onchange={onDueColor}
                />
                <span class="min-w-0">
                  <span class="block text-[12px] font-semibold">Due words</span>
                  <span class="mono block truncate text-[10.5px] text-[var(--fg-faint)]">
                    {settings.highlight.dueColor}
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div class="card pad mt-4">
            <SettingRow
              title="Highlight saved words on pages"
              description="Words you saved are underlined amber, words due for review are underlined emerald.
                Pages already scanned repaint on reload."
            >
              <ToggleSwitch
                checked={settings.highlight.enabled}
                ariaLabel="Highlight saved words on pages"
                onchange={(checked) =>
                  saveSettings(
                    {
                      highlight: {
                        ...settings.highlight,
                        enabled: checked,
                      },
                    },
                    'highlights',
                  )}
              />
            </SettingRow>
          </div>
        </section>

        <!-- ================================================== Speech -->
        <section
          class="panel"
          class:active={panel === 'speech'}
          aria-label="Speech"
          data-panel="speech"
        >
          <div class="section-head">
            <h2>Speech</h2>
            <span class="hint">
              built-in voices, or any OpenAI-compatible
              <span class="mono">/audio/speech</span> endpoint
            </span>
          </div>
          <TtsSettings />
        </section>

        <!-- ================================================== Data -->
        <section class="panel" class:active={panel === 'data'} aria-label="Data" data-panel="data">
          <div class="card pad mx-auto mt-8 max-w-[460px] text-center">
            <h2 class="text-[16.5px] font-bold">Backup lives on the dashboard</h2>
            <p class="mt-2 text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
              Export your collection as JSON or an Anki-ready
              <span class="mono">.apkg</span>, import with a dry-run diff, review the danger zone —
              all next to the collection it belongs to.
            </p>
            <div class="mt-3 flex flex-wrap items-center justify-center gap-2">
              <span class="pill mono">JSON + .apkg</span>
              <span class="pill mono">dry-run import</span>
              <span class="pill mono">keys never exported</span>
            </div>
            <div class="mt-4">
              <HairlineButton variant="primary" onclick={openDashboard}>
                Open the dashboard
              </HairlineButton>
            </div>
          </div>
        </section>
      </main>
    </div>
  {/if}
</div>

<Modal
  open={profileModal}
  title={modalMode === 'delete'
    ? 'Delete this profile?'
    : editingProfileId
      ? 'Edit language profile'
      : 'Add a language'}
  subtitle={modalMode === 'delete'
    ? `Deleting ${
        editingProfileId
          ? languageLabel(
              profiles.find((profile) => profile.id === editingProfileId)?.targetLang ?? '',
            )
          : ''
      } is immediate.`
    : 'One language you are learning, your native language, and the Anki deck it syncs to.'}
  onclose={closeProfileModal}
>
  {#if modalMode === 'delete'}
    <p class="text-[13px] text-[var(--fg-muted)]">
      Cards already saved under this profile stay in your collection; this only removes the profile
      configuration.
    </p>
    <div class="actions">
      <span class="spacer"></span>
      <HairlineButton variant="ghost" onclick={() => (modalMode = 'form')}>Back</HairlineButton>
      <HairlineButton variant="danger" onclick={removeProfile}>Delete profile</HairlineButton>
    </div>
  {:else}
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label class="field">
        <span>Learning</span>
        <input
          class="input mono glass-focus"
          list="language-options"
          bind:value={profileForm.targetLang}
          placeholder="es"
        />
        {#if profileErrors.targetLang}
          <span class="text-[11.5px] text-[var(--danger)]">{profileErrors.targetLang}</span>
        {/if}
      </label>
      <label class="field">
        <span>Native</span>
        <input
          class="input mono glass-focus"
          list="language-options"
          bind:value={profileForm.nativeLang}
          placeholder="en"
        />
        {#if profileErrors.nativeLang}
          <span class="text-[11.5px] text-[var(--danger)]">{profileErrors.nativeLang}</span>
        {/if}
      </label>
      <div class="field sm:col-span-2">
        <span>Anki deck</span>
        <GlassInput
          mono
          list="anki-decks"
          bind:value={profileForm.ankiDeck}
          placeholder="LanguageImmersion::es"
        />
        {#if profileErrors.ankiDeck}
          <span class="text-[11.5px] text-[var(--danger)]">{profileErrors.ankiDeck}</span>
        {/if}
      </div>
    </div>
    <div class="actions">
      {#if editingProfileId}
        <HairlineButton variant="danger" onclick={() => (modalMode = 'delete')}>
          Delete…
        </HairlineButton>
      {/if}
      <span class="spacer"></span>
      <HairlineButton variant="ghost" onclick={closeProfileModal}>Cancel</HairlineButton>
      <HairlineButton variant="primary" onclick={saveProfile}>
        {editingProfileId ? 'Save changes' : 'Create profile'}
      </HairlineButton>
    </div>
  {/if}
</Modal>

<ToastHost />
