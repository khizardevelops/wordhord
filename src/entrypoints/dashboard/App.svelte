<script lang="ts">
  import { onMount } from 'svelte';
  import { DEFAULT_SETTINGS, type ExtensionSettings } from '../../core/domain/settings';
  import type { LanguageProfile } from '../../core/domain/LanguageProfile';
  import { extensionApi } from '../../shared/browser';
  import { send } from '../content/messaging';
  import GlassCard from '../../ui/components/GlassCard.svelte';
  import GlassSelect from '../../ui/components/GlassSelect.svelte';
  import EmptyState from '../../ui/components/EmptyState.svelte';
  import HairlineButton from '../../ui/components/HairlineButton.svelte';
  import ThemeToggle from '../../ui/components/ThemeToggle.svelte';
  import ToastHost from '../../ui/components/ToastHost.svelte';
  import Review from './review/Review.svelte';
  import Collection from './collection/Collection.svelte';
  import Stats from './stats/Stats.svelte';
  import DataView from './data/Data.svelte';

  type Tab = 'review' | 'collection' | 'stats' | 'data';

  const TABS: { id: Tab; label: string }[] = [
    { id: 'review', label: 'Review' },
    { id: 'collection', label: 'Collection' },
    { id: 'stats', label: 'Statistics' },
    { id: 'data', label: 'Data' },
  ];

  let tab = $state<Tab>('review');
  let settings = $state<ExtensionSettings>(DEFAULT_SETTINGS);
  let profiles = $state<LanguageProfile[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  const activeProfile = $derived(profiles.find((profile) => profile.active) ?? null);
  const profileOptions = $derived(
    profiles.map((profile) => ({
      value: profile.id,
      label: `${profile.targetLang.toUpperCase()} → ${profile.nativeLang.toUpperCase()}`,
    })),
  );

  onMount(async () => {
    const [settingsResult, profilesResult] = await Promise.all([
      send('GetSettings', {}),
      send('GetProfiles', {}),
    ]);
    if (settingsResult.ok) {
      settings = settingsResult.value;
    }
    if (profilesResult.ok) {
      profiles = profilesResult.value;
    } else {
      error = profilesResult.error.message;
    }
    loading = false;
  });

  async function switchProfile(id: string): Promise<void> {
    const result = await send('SetActiveProfile', { id });
    if (!result.ok) {
      error = result.error.message;
      return;
    }
    profiles = profiles.map((profile) => ({ ...profile, active: profile.id === id }));
  }

  function openSettings(): void {
    void extensionApi().runtime.openOptionsPage();
  }
</script>

<svelte:head>
  <title>Wordhord — dashboard</title>
</svelte:head>

<div class="shell">
  <header class="topbar">
    <div class="brand">
      <span class="mark">W</span>
      <span>Wordhord</span>
      <span class="sub">
        {activeProfile ? `${activeProfile.targetLang} → ${activeProfile.nativeLang}` : 'no profile'}
      </span>
    </div>

    <div class="nav" role="tablist" aria-label="Dashboard views">
      {#each TABS as entry (entry.id)}
        <button
          type="button"
          role="tab"
          id={`tab-${entry.id}`}
          aria-selected={tab === entry.id}
          aria-controls={`panel-${entry.id}`}
          class={tab === entry.id ? 'active' : ''}
          onclick={() => (tab = entry.id)}
        >
          {entry.label}
        </button>
      {/each}
    </div>

    <div class="spacer"></div>

    <div class="topbar-actions">
      {#if profiles.length > 1}
        <div class="w-40">
          <GlassSelect
            ariaLabel="Active profile"
            value={activeProfile?.id ?? ''}
            options={profileOptions}
            onchange={(event) => switchProfile((event.currentTarget as HTMLSelectElement).value)}
          />
        </div>
      {/if}
      <button
        type="button"
        class="btn icon ghost glass-focus"
        aria-label="Open settings"
        title="Settings"
        onclick={openSettings}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3"></circle>
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"></path>
        </svg>
      </button>
      <ThemeToggle />
    </div>
  </header>

  {#if error}
    <p class="pill err mb-4" role="alert">{error}</p>
  {/if}

  {#if loading}
    <GlassCard>
      <p class="text-[13px] text-[var(--fg-muted)]">Loading dashboard…</p>
    </GlassCard>
  {:else if !activeProfile}
    <GlassCard>
      <EmptyState
        title="No language profile yet"
        description="Create a profile in Settings to start saving words and reviewing them here."
      >
        <HairlineButton variant="primary" onclick={openSettings}>Open settings</HairlineButton>
      </EmptyState>
    </GlassCard>
  {:else}
    <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {#key `${tab}-${activeProfile.id}`}
        {#if tab === 'review'}
          <Review profile={activeProfile} settings={settings} />
        {:else if tab === 'collection'}
          <Collection profile={activeProfile} settings={settings} />
        {:else if tab === 'stats'}
          <Stats profile={activeProfile} />
        {:else}
          <DataView profile={activeProfile} />
        {/if}
      {/key}
    </div>
  {/if}
</div>

<ToastHost />
