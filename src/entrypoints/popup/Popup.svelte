<script lang="ts">
  import { onMount } from 'svelte';
  import { extensionApi } from '../../shared/browser';
  import type { AnkiStatusResponse, ScanStatusResponse, StatsResponse } from '../../shared/protocol';
  import { send } from '../content/messaging';
  import type { ExtensionSettings } from '../../core/domain/settings';
  import { DEFAULT_SETTINGS } from '../../core/domain/settings';

  let stats = $state<StatsResponse>({
    dueCount: 0,
    savedCount: 0,
    profileActive: false,
    profileTargetLang: null,
  });
  let settings = $state<ExtensionSettings>(DEFAULT_SETTINGS);
  let anki = $state<AnkiStatusResponse>({ status: 'unknown', noteModelPresent: false });
  let scanStatus = $state<ScanStatusResponse>({ status: 'not-scanned', matchCount: 0 });
  let hostname = $state('');
  let loading = $state(true);
  let error = $state<string | null>(null);

  onMount(async () => {
    const [tab] = await extensionApi().tabs.query({ active: true, currentWindow: true });
    if (tab?.url) {
      try {
        hostname = new URL(tab.url).hostname;
      } catch {
        hostname = '';
      }
    }

    const [statsResult, settingsResult, ankiResult, scanResult] = await Promise.all([
      send('GetStats', {}),
      send('GetSettings', {}),
      send('AnkiStatus', {}),
      tab?.id === undefined
        ? Promise.resolve(null)
        : send('GetScanStatus', { tabId: tab.id }),
    ]);

    if (statsResult.ok) stats = statsResult.value;
    else error = statsResult.error.message;

    if (settingsResult.ok) settings = settingsResult.value;
    if (ankiResult.ok) anki = ankiResult.value;
    if (scanResult?.ok) scanStatus = scanResult.value;

    loading = false;
  });

  const siteEnabled = $derived(hostname === '' || settings.siteToggles[hostname] !== false);

  async function toggleSite(): Promise<void> {
    if (hostname === '') {
      return;
    }
    const next = !siteEnabled;
    const result = await send('SetSettings', {
      patch: { siteToggles: { ...settings.siteToggles, [hostname]: next } },
    });
    if (result.ok) {
      settings = result.value;
    } else {
      error = result.error.message;
    }
  }

  function openDashboard(): void {
    void extensionApi().tabs.create({ url: extensionApi().runtime.getURL('dashboard.html') });
  }

  function openOptions(): void {
    void extensionApi().runtime.openOptionsPage();
  }

  const ankiLabel = $derived(
    anki.status === 'ok'
      ? anki.noteModelPresent
        ? 'Anki connected'
        : 'Anki note type missing'
      : anki.status === 'cors'
        ? 'Anki blocked (CORS)'
        : anki.status === 'down'
          ? 'Anki down'
          : 'Anki unknown',
  );
</script>

<main class="w-[360px] p-4">
  <header class="mb-3 flex items-center justify-between">
    <div>
      <h1 class="text-[15px] font-semibold tracking-tight">Wordhord</h1>
      <p class="glass-mono text-[11px] text-[var(--glass-text-muted)]">
        {#if stats.profileActive}
          {stats.profileTargetLang?.toUpperCase()} active
        {:else}
          no active profile
        {/if}
      </p>
    </div>
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="glass-focus rounded-md px-2 py-1 text-[11px] text-[var(--glass-text-muted)] hover:text-[var(--glass-text)]"
        onclick={openDashboard}
      >
        Dashboard
      </button>
      <button
        type="button"
        class="glass-focus rounded-md px-2 py-1 text-[11px] text-[var(--glass-text-muted)] hover:text-[var(--glass-text)]"
        onclick={openOptions}
      >
        Settings
      </button>
    </div>
  </header>

  {#if error}
    <p class="mb-2 rounded-md bg-rose-500/10 px-2 py-1 text-[12px] text-rose-600 dark:text-rose-300">
      {error}
    </p>
  {/if}

  {#if loading}
    <p class="glass-mono text-[12px] text-[var(--glass-text-muted)]">loading…</p>
  {:else}
    <div class="mb-3 grid grid-cols-2 gap-2">
      <div class="glass-surface p-2">
        <p class="glass-mono text-[18px] font-semibold">{stats.dueCount}</p>
        <p class="text-[11px] text-[var(--glass-text-muted)]">due now</p>
      </div>
      <div class="glass-surface p-2">
        <p class="glass-mono text-[18px] font-semibold">{stats.savedCount}</p>
        <p class="text-[11px] text-[var(--glass-text-muted)]">saved words</p>
      </div>
    </div>

    {#if hostname}
      <button
        type="button"
        class="glass-surface glass-focus mb-2 flex w-full items-center justify-between px-2 py-1.5 text-left"
        aria-pressed={siteEnabled}
        onclick={toggleSite}
        disabled={!stats.profileActive}
      >
        <span class="truncate text-[12px]">{hostname}</span>
        <span
          class="glass-mono ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] {siteEnabled
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            : 'bg-black/10 text-[var(--glass-text-muted)]'}"
        >
          {siteEnabled ? 'on' : 'off'}
        </span>
      </button>
    {/if}

    <button
      type="button"
      class="glass-surface glass-focus mb-2 flex w-full items-center justify-between px-2 py-1.5 text-left"
      onclick={openOptions}
    >
      <span class="text-[12px]">{ankiLabel}</span>
      <span
        class="h-2 w-2 rounded-full"
        class:bg-emerald-500={anki.status === 'ok' && anki.noteModelPresent}
        class:bg-amber-500={anki.status === 'ok' && !anki.noteModelPresent}
        class:bg-rose-500={anki.status === 'cors' || anki.status === 'down'}
        class:bg-slate-400={anki.status === 'unknown'}
      ></span>
    </button>

    <p class="text-[11px] text-[var(--glass-text-muted)]">
      {#if scanStatus.status === 'too-large'}
        Page too large — not scanned.
      {:else if scanStatus.status === 'highlights-unsupported'}
        This browser cannot paint highlights; translation still works.
      {:else if scanStatus.status === 'disabled' && !stats.profileActive}
        Add a language profile to start scanning.
      {:else if scanStatus.status === 'disabled'}
        Scanning is off for this site.
      {:else if scanStatus.status === 'not-scanned'}
        Not scanned yet — reload the page.
      {:else}
        {scanStatus.matchCount} highlighted word{scanStatus.matchCount === 1 ? '' : 's'} on this page.
      {/if}
    </p>
  {/if}
</main>
