<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
  import type { VocabCard } from '../../../core/domain/VocabCard';
  import type { ExportBlob, ImportMode } from '../../../core/domain/ExportBlob';
  import type { ExtensionSettings } from '../../../core/domain/settings';
  import { DEFAULT_SETTINGS } from '../../../core/domain/settings';
  import { uuidv7 } from '../../../shared/ids';
  import { downloadFile } from '../../../shared/download';
  import { send } from '../../content/messaging';
  import { toast } from '../../../ui/toast.svelte';
  import GlassCard from '../../../ui/components/GlassCard.svelte';
  import GlassSelect from '../../../ui/components/GlassSelect.svelte';
  import ConfirmDialog from '../../../ui/components/ConfirmDialog.svelte';
  import HairlineButton from '../../../ui/components/HairlineButton.svelte';
  import EmptyState from '../../../ui/components/EmptyState.svelte';
  import Dropzone from '../../../ui/components/Dropzone.svelte';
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
  let lastExport = $state<string | null>(null);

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

  function filename(extension: string): string {
    return `wordhord-${profile.targetLang}-${new Date().toISOString().slice(0, 10)}.${extension}`;
  }

  function stampExport(): void {
    lastExport = new Date().toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  async function exportJson(): Promise<void> {
    const blob = await send('ExportData', {});
    if (!blob.ok) {
      error = blob.error.message;
      return;
    }
    const file = buildExportFile(blob.value, settings);
    downloadFile(JSON.stringify(file, null, 2), filename('json'), 'application/json');
    stampExport();
    notice = 'JSON export downloaded — settings included, API keys stripped.';
    toast(notice);
  }

  function exportCsv(): void {
    downloadFile(toCsv(cards), filename('csv'), 'text/csv');
    stampExport();
    notice = `CSV export: ${cards.length} cards (UTF-8 with BOM).`;
    toast(notice);
  }

  async function exportApkg(): Promise<void> {
    exportingApkg = true;
    error = null;
    try {
      const result = await buildApkg({ profile, cards, exportedAt: new Date() });
      downloadFile(result.bytes, filename('apkg'), 'application/octet-stream');
      stampExport();
      notice =
        `Anki package: ${result.cards} card${result.cards === 1 ? '' : 's'} in deck ` +
        `${result.deck}${result.skipped > 0 ? `, ${result.skipped} skipped (no translations)` : ''}.` +
        ' Import it in Anki with File → Import.';
      toast('Anki package exported');
    } catch (cause) {
      error =
        cause instanceof Error ? `Anki package failed: ${cause.message}` : 'Anki package failed';
    } finally {
      exportingApkg = false;
    }
  }

  async function readFile(file: File | undefined, kind: 'json' | 'csv'): Promise<void> {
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
    toast(notice);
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
    toast(notice);
  }
</script>

<div class="flex flex-col gap-5">
  {#if error}
    <p class="pill err" role="alert">{error}</p>
  {/if}
  {#if notice}
    <p class="pill ok" role="status"><span class="dot"></span>{notice}</p>
  {/if}

  <div class="grid gap-5 lg:grid-cols-2">
    <GlassCard hoverable>
      <div class="section-head">
        <h2>Export</h2>
        <span class="hint mono">{cards.length} cards</span>
      </div>
      <p class="text-[12.5px] leading-relaxed text-[var(--fg-muted)]">
        JSON keeps profiles, cards, review history and settings. Settings are exported with every
        API key removed and <span class="mono">redacted: true</span> in the file.
      </p>
      <div class="mt-4 flex flex-wrap gap-2">
        <HairlineButton variant="primary" onclick={exportJson}>Export JSON</HairlineButton>
        <HairlineButton onclick={exportCsv} disabled={cards.length === 0}>Export CSV</HairlineButton>
        <HairlineButton onclick={exportApkg} disabled={cards.length === 0 || exportingApkg}>
          {exportingApkg ? 'Packaging…' : 'Export Anki .apkg'}
        </HairlineButton>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <span class="pill mono">
          {lastExport ? `last export · ${lastExport}` : 'no export this session'}
        </span>
        <span class="pill mono">API keys always redacted</span>
      </div>
      <p class="mt-3 text-[11.5px] leading-relaxed text-[var(--fg-faint)]">
        The <span class="mono">.apkg</span> is the offline fallback when AnkiConnect is not
        running: it carries this profile's cards, their schedule and the Wordhord note type into
        deck <span class="mono">{profile.ankiDeck}</span>. Re-exporting updates the same notes
        instead of duplicating them.
      </p>
    </GlassCard>

    <GlassCard>
      <div class="section-head">
        <h2>Import</h2>
        <span class="hint">a dry-run diff is shown before writing</span>
      </div>
      {#if loading}
        <p class="text-[12px] text-[var(--fg-muted)]">Loading…</p>
      {:else}
        <div class="grid gap-3 sm:grid-cols-2">
          <Dropzone
            accept="application/json,.json"
            title="Drop a JSON backup"
            hint="or click to choose a file"
            onfile={(file) => void readFile(file, 'json')}
          />
          <Dropzone
            accept="text/csv,.csv"
            title="Drop a CSV"
            hint="creating cards only"
            onfile={(file) => void readFile(file, 'csv')}
          />
        </div>
        <p class="mt-3 text-[11.5px] text-[var(--fg-faint)]">
          CSV import is create-only and matches cards by lemma + part of speech.
        </p>

        {#if csvErrors.length > 0}
          <ul class="mt-2 max-h-24 overflow-auto text-[11.5px] text-[var(--warn)]">
            {#each csvErrors as rowError (rowError)}
              <li>{rowError}</li>
            {/each}
          </ul>
        {/if}

        {#if importFile && diff}
          <div class="card pad mt-4">
            <p class="mono text-[11px] text-[var(--fg-faint)]">{importName}</p>
            <p class="mt-1 text-[12.5px]">{describeDiff(diff)}</p>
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

  <div class="danger-zone">
    <div class="section-head">
      <h2>Danger zone</h2>
    </div>
    <GlassCard>
      <div class="row">
        <div class="grow">
          <p class="title">Erase all data</p>
          <p class="desc">
            Erase every profile, card, review log and setting from this device. Export first.
          </p>
        </div>
        <HairlineButton variant="danger" onclick={() => (eraseOpen = true)}>
          Erase…
        </HairlineButton>
      </div>
    </GlassCard>
  </div>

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
