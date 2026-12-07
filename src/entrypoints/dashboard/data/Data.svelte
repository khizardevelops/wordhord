<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
  import type { VocabCard } from '../../../core/domain/VocabCard';
  import type { ExportBlob, ImportMode } from '../../../core/domain/ExportBlob';
  import type { ExtensionSettings } from '../../../core/domain/settings';
  import { DEFAULT_SETTINGS } from '../../../core/domain/settings';
  import { uuidv7 } from '../../../shared/ids';
  import { send } from '../../content/messaging';
  import GlassCard from '../../../ui/components/GlassCard.svelte';
  import GlassSelect from '../../../ui/components/GlassSelect.svelte';
  import ConfirmDialog from '../../../ui/components/ConfirmDialog.svelte';
  import HairlineButton from '../../../ui/components/HairlineButton.svelte';
  import EmptyState from '../../../ui/components/EmptyState.svelte';
  import { buildApkg } from '../../../adapters/anki/apkg-builder';
  import { parseCsv, toCsv } from '../collection/collection-logic';
  import {
    buildExportFile,
    csvRowsToCards,
    describeDiff,
    diffImport,
    parseExportFile,
    summaryText,
    type DashboardExportFile,
  } from './import-export';

  let { profile }: { profile: LanguageProfile } = $props();

  let cards = $state<VocabCard[]>([]);
  let settings = $state<ExtensionSettings>(DEFAULT_SETTINGS);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);

  let importFile = $state<DashboardExportFile | null>(null);
  let importName = $state('');
  let importMode = $state('merge');
  let importing = $state(false);
  let exportingApkg = $state(false);
  let csvErrors = $state<string[]>([]);

  let eraseOpen = $state(false);
  let erasing = $state(false);

  const MODES = [
    { value: 'merge', label: 'Merge — newer imported cards win' },
    { value: 'skip', label: 'Skip — keep every local card' },
    { value: 'overwrite', label: 'Overwrite — replace everything' },
  ];

  const diff = $derived(
    importFile ? diffImport(importFile, cards, importMode as ImportMode) : null,
  );

  onMount(async () => {
    const [cardsResult, settingsResult] = await Promise.all([
      send('ListCards', {}),
      send('GetSettings', {}),
    ]);
    if (cardsResult.ok) cards = cardsResult.value;
    else error = cardsResult.error.message;
    if (settingsResult.ok) settings = settingsResult.value;
    loading = false;
  });

  function download(content: BlobPart, filename: string, type: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function filename(extension: string): string {
    return `wordhord-${profile.targetLang}-${new Date().toISOString().slice(0, 10)}.${extension}`;
  }

  async function exportJson(): Promise<void> {
    const blob = await send('ExportData', {});
    if (!blob.ok) {
      error = blob.error.message;
      return;
    }
    const file = buildExportFile(blob.value, settings);
    download(JSON.stringify(file, null, 2), filename('json'), 'application/json');
    notice = 'JSON export downloaded — settings included, API keys stripped.';
  }

  function exportCsv(): void {
    download(toCsv(cards), filename('csv'), 'text/csv');
    notice = `CSV export: ${cards.length} cards (UTF-8 with BOM).`;
  }

  async function exportApkg(): Promise<void> {
    exportingApkg = true;
    error = null;
    try {
      // Built in this page rather than the worker: sql.js needs a 1 MB wasm module,
      // which is only worth downloading when the user actually asks for a package.
      const result = await buildApkg({ profile, cards, exportedAt: new Date() });
      download(result.bytes, filename('apkg'), 'application/octet-stream');
      notice =
        `Anki package: ${result.cards} card${result.cards === 1 ? '' : 's'} in deck ` +
        `${result.deck}${result.skipped > 0 ? `, ${result.skipped} skipped (no translations)` : ''}.` +
        ' Import it in Anki with File → Import.';
    } catch (cause) {
      error =
        cause instanceof Error ? `Anki package failed: ${cause.message}` : 'Anki package failed';
    } finally {
      exportingApkg = false;
    }
  }

  async function readFile(event: Event, kind: 'json' | 'csv'): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = null;
    notice = null;
    csvErrors = [];
    const text = await file.text();
    if (kind === 'json') {
      const result = parseExportFile(text);
      if (!result.ok) {
        error = result.error;
        importFile = null;
        return;
      }
      importFile = result.file;
      importName = file.name;
      return;
    }

    const rows = parseCsv(text);
    const result = csvRowsToCards(rows, profile.id, new Date(), () => uuidv7());
    const known = new Set(cards.map((card) => `${card.lemma}\u0000${card.pos}`));
    const fresh = result.cards.filter((card) => !known.has(`${card.lemma}\u0000${card.pos}`));
    const duplicates = result.cards.length - fresh.length;
    csvErrors = [
      ...result.errors,
      ...(duplicates > 0 ? [`${duplicates} row(s) already exist in this profile`] : []),
    ];
    if (fresh.length === 0) {
      error = 'No new cards to import from that CSV.';
      importFile = null;
      return;
    }
    const blob: ExportBlob = {
      format: 'wordhord-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles: [],
      cards: fresh,
      reviewLogs: [],
    };
    importFile = {
      ...buildExportFile(blob, settings),
      readme: `CSV import from ${file.name}`,
    };
    importName = file.name;
  }

  async function runImport(): Promise<void> {
    if (!importFile) return;
    importing = true;
    error = null;
    const result = await send('ImportData', {
      blob: {
        format: 'wordhord-export',
        version: 1,
        exportedAt: importFile.exportedAt,
        profiles: importFile.profiles,
        cards: importFile.cards,
        reviewLogs: importFile.reviewLogs,
      },
      mode: importMode as ImportMode,
    });
    if (!result.ok) {
      error = result.error.message;
      importing = false;
      return;
    }

    // Restore non-secret settings, keeping the keys already configured on this device.
    const current = await send('GetSettings', {});
    if (current.ok) {
      await send('SetSettings', {
        patch: {
          siteToggles: importFile.settings.siteToggles,
          highlight: importFile.settings.highlight,
          builtinTranslatorEnabled: importFile.settings.builtinTranslatorEnabled,
          builtinTtsEnabled: importFile.settings.builtinTtsEnabled,
          ttsVoiceUri: importFile.settings.ttsVoiceUri,
          byok: current.value.byok,
        },
      });
    }

    const refreshed = await send('ListCards', {});
    if (refreshed.ok) cards = refreshed.value;
    notice = `Imported ${summaryText(result.value)}.`;
    importFile = null;
    importName = '';
    importing = false;
  }

  async function eraseEverything(): Promise<void> {
    erasing = true;
    const result = await send('EraseAllData', {});
    erasing = false;
    if (!result.ok) {
      error = result.error.message;
      return;
    }
    cards = [];
    eraseOpen = false;
    notice = 'All local data erased.';
  }
</script>

<div class="flex flex-col gap-4">
  {#if error}
    <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
      {error}
    </p>
  {/if}
  {#if notice}
    <p
      class="rounded-lg bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300"
    >
      {notice}
    </p>
  {/if}

  <div class="grid gap-4 lg:grid-cols-2">
    <GlassCard>
      <h2 class="text-[14px] font-semibold">Export</h2>
      <p class="mt-1 text-[12px] text-[var(--glass-text-muted)]">
        JSON keeps profiles, cards, review history and settings. Settings are exported with every
        API key removed and <span class="glass-mono">redacted: true</span> in the file.
      </p>
      <div class="mt-3 flex flex-wrap gap-2">
        <HairlineButton variant="primary" onclick={exportJson}>Export JSON</HairlineButton>
        <HairlineButton onclick={exportCsv} disabled={cards.length === 0}>
          Export CSV
        </HairlineButton>
        <HairlineButton onclick={exportApkg} disabled={cards.length === 0 || exportingApkg}>
          {exportingApkg ? 'Packaging…' : 'Export Anki .apkg'}
        </HairlineButton>
      </div>
      <p class="mt-2 text-[11px] text-[var(--glass-text-muted)]">
        {cards.length} card{cards.length === 1 ? '' : 's'} in this profile.
      </p>
      <p class="mt-1 text-[11px] text-[var(--glass-text-muted)]">
        The <span class="glass-mono">.apkg</span> is the offline fallback when AnkiConnect is not
        running: it carries this profile's cards, their schedule and the Wordhord note type into
        deck <span class="glass-mono">{profile.ankiDeck}</span>. Import it in Anki with File →
        Import; re-exporting updates the same notes instead of duplicating them.
      </p>
    </GlassCard>

    <GlassCard>
      <h2 class="text-[14px] font-semibold">Import</h2>
      {#if loading}
        <p class="mt-2 text-[12px] text-[var(--glass-text-muted)]">Loading…</p>
      {:else}
        <div class="mt-3 flex flex-wrap gap-2">
          <label
            class="glass-focus cursor-pointer rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-[13px]"
          >
            Import JSON
            <input
              type="file"
              accept="application/json,.json"
              class="sr-only"
              onchange={(event) => readFile(event, 'json')}
            />
          </label>
          <label
            class="glass-focus cursor-pointer rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-[13px]"
          >
            Import CSV
            <input
              type="file"
              accept="text/csv,.csv"
              class="sr-only"
              onchange={(event) => readFile(event, 'csv')}
            />
          </label>
        </div>
        <p class="mt-2 text-[11px] text-[var(--glass-text-muted)]">
          CSV import is create-only and matches cards by lemma + part of speech.
        </p>

        {#if csvErrors.length > 0}
          <ul class="mt-2 max-h-24 overflow-auto text-[11px] text-amber-700 dark:text-amber-300">
            {#each csvErrors as rowError (rowError)}
              <li>{rowError}</li>
            {/each}
          </ul>
        {/if}

        {#if importFile && diff}
          <div class="mt-3 rounded-lg border border-[var(--glass-border)] p-3">
            <p class="glass-mono text-[11px] text-[var(--glass-text-muted)]">{importName}</p>
            <p class="mt-1 text-[12px]">{describeDiff(diff)}</p>
            <div class="mt-2">
              <GlassSelect label="Import mode" bind:value={importMode} options={MODES} />
            </div>
            <div class="mt-3 flex gap-2">
              <HairlineButton variant="primary" disabled={importing} onclick={runImport}>
                {importing ? 'Importing…' : 'Import'}
              </HairlineButton>
              <HairlineButton onclick={() => (importFile = null)}>Cancel</HairlineButton>
            </div>
          </div>
        {/if}
      {/if}
    </GlassCard>
  </div>

  <GlassCard>
    <h2 class="text-[14px] font-semibold text-rose-600 dark:text-rose-300">Danger zone</h2>
    <p class="mt-1 text-[12px] text-[var(--glass-text-muted)]">
      Erase every profile, card, review log and setting from this device. Export first.
    </p>
    <div class="mt-3">
      <HairlineButton variant="danger" onclick={() => (eraseOpen = true)}>
        Erase all data
      </HairlineButton>
    </div>
  </GlassCard>

  {#if cards.length === 0 && !loading}
    <GlassCard>
      <EmptyState
        title="Nothing to export yet"
        description="Save a word or import a backup to populate this profile."
      />
    </GlassCard>
  {/if}
</div>

<ConfirmDialog
  open={eraseOpen}
  title="Erase all Wordhord data?"
  body="Profiles, cards, review history and settings are deleted. This cannot be undone."
  confirmLabel="Erase everything"
  dangerous
  requirePhrase="erase everything"
  busy={erasing}
  onconfirm={eraseEverything}
  oncancel={() => (eraseOpen = false)}
/>
