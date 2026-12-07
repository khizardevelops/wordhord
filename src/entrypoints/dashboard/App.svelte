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
  let Waves = $state<typeof import('../../ui/sveltebits/GradientWaves.svelte').default | null>(
    null,
  );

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

    // The canvas is decorative: load it after the shell is interactive.
    const module = await import('../../ui/sveltebits/GradientWaves.svelte');
    Waves = module.default;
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

<div class="relative min-h-screen">
  <div class="pointer-events-none fixed inset-0 -z-10 opacity-70">
    {#if Waves}
      <Waves
        horizonColor="#fbbf24"
        waveColor="#a78bfa"
        crestColor="#ffffff"
        backgroundColor="transparent"
        amplitude={1.4}
        speed={0.25}
        quality="medium"
        mouseInteraction
        parallaxStrength={0.25}
        class="h-full w-full"
      />
    {/if}
  </div>

  <div class="mx-auto flex w-full max-w-[1100px] flex-col gap-5 px-5 py-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-baseline gap-3">
        <h1 class="text-[18px] font-semibold tracking-tight">Wordhord</h1>
        <span class="glass-mono text-[11px] text-[var(--glass-text-muted)]">
          {activeProfile ? `${activeProfile.targetLang} → ${activeProfile.nativeLang}` : 'no profile'}
        </span>
      </div>

      <div class="flex items-center gap-2">
        {#if profiles.length > 1}
          <div class="w-44">
            <GlassSelect
              ariaLabel="Active profile"
              value={activeProfile?.id ?? ''}
              options={profileOptions}
              onchange={(event) =>
                switchProfile((event.currentTarget as HTMLSelectElement).value)}
            />
          </div>
        {/if}
        <HairlineButton onclick={openSettings} title="Open settings">Settings</HairlineButton>
      </div>
    </header>

    <nav
      class="flex w-fit items-center gap-1 rounded-full border border-[var(--glass-border)] bg-white/40 p-1 text-[13px] dark:bg-black/30"
      role="tablist"
      aria-label="Dashboard views"
    >
      {#each TABS as entry (entry.id)}
        <button
          type="button"
          role="tab"
          id={`tab-${entry.id}`}
          aria-selected={tab === entry.id}
          aria-controls={`panel-${entry.id}`}
          class={[
            'glass-focus rounded-full px-3.5 py-1.5 transition',
            tab === entry.id
              ? 'bg-[var(--glass-text)] text-[var(--glass-bg)]'
              : 'text-[var(--glass-text-muted)] hover:text-[var(--glass-text)]',
          ].join(' ')}
          onclick={() => (tab = entry.id)}
        >
          {entry.label}
        </button>
      {/each}
    </nav>

    {#if error}
      <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
        {error}
      </p>
    {/if}

    {#if loading}
      <GlassCard>
        <p class="text-[13px] text-[var(--glass-text-muted)]">Loading dashboard…</p>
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
      <main id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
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
      </main>
    {/if}
  </div>
</div>
