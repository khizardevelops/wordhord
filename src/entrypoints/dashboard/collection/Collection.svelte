<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
  import type { ExtensionSettings } from '../../../core/domain/settings';
  import type { CardState, Pos, VocabCard } from '../../../core/domain/VocabCard';
  import { POS_VALUES } from '../../../core/domain/VocabCard';
  import { send } from '../../content/messaging';
  import { speak } from '../../../ui/speak';
  import GlassCard from '../../../ui/components/GlassCard.svelte';
  import GlassInput from '../../../ui/components/GlassInput.svelte';
  import GlassSelect from '../../../ui/components/GlassSelect.svelte';
  import GlassPopover from '../../../ui/components/GlassPopover.svelte';
  import ConfirmDialog from '../../../ui/components/ConfirmDialog.svelte';
  import HairlineButton from '../../../ui/components/HairlineButton.svelte';
  import StatusPill from '../../../ui/components/StatusPill.svelte';
  import EmptyState from '../../../ui/components/EmptyState.svelte';
  import {
    EMPTY_FILTERS,
    SEARCH_DEBOUNCE_MS,
    selectCards,
    toCsv,
    windowSlice,
    type CollectionFilters,
    type SortKey,
  } from './collection-logic';

  let { profile, settings }: { profile: LanguageProfile; settings: ExtensionSettings } = $props();

  const ROW_HEIGHT = 44;
  const VIEWPORT_HEIGHT = 540;
  const STATES: CardState[] = ['New', 'Learning', 'Known', 'Forgotten'];

  let cards = $state<VocabCard[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let searchInput = $state('');
  let filters = $state<CollectionFilters>({ ...EMPTY_FILTERS });
  let scrollTop = $state(0);
  let selected = $state<Set<string>>(new Set());
  let editing = $state<VocabCard | null>(null);
  let editTranslations = $state('');
  let editPos = $state<Pos>('other');
  let editSenseNote = $state('');
  let editSentence = $state('');
  let savingEdit = $state(false);
  let pendingDelete = $state<string[] | null>(null);
  let deleting = $state(false);
  let preview = $state<{ card: VocabCard; x: number; y: number } | null>(null);

  const visible = $derived(selectCards(cards, filters));
  const slice = $derived(windowSlice(visible, scrollTop, VIEWPORT_HEIGHT, ROW_HEIGHT));
  const selectedCards = $derived(cards.filter((card) => selected.has(card.id)));

  const SORT_OPTIONS = [
    { value: 'due', label: 'Sort: due' },
    { value: 'created', label: 'Sort: created' },
    { value: 'reviews', label: 'Sort: reviews' },
    { value: 'alpha', label: 'Sort: A–Z' },
  ];

  onMount(() => {
    void load();
  });

  // 150 ms debounce keeps typing smooth on 5k-row collections.
  $effect(() => {
    const value = searchInput;
    const timer = setTimeout(() => {
      filters = { ...filters, search: value };
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  async function load(): Promise<void> {
    loading = true;
    const result = await send('ListCards', {});
    if (result.ok) {
      cards = result.value;
      selected = new Set();
    } else {
      error = result.error.message;
    }
    loading = false;
  }

  function toggleState(state: CardState): void {
    filters = {
      ...filters,
      states: filters.states.includes(state)
        ? filters.states.filter((value) => value !== state)
        : [...filters.states, state],
    };
  }

  function togglePos(pos: Pos): void {
    filters = {
      ...filters,
      positions: filters.positions.includes(pos)
        ? filters.positions.filter((value) => value !== pos)
        : [...filters.positions, pos],
    };
  }

  function toggleSelected(id: string): void {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected = next;
  }

  function toggleSelectAll(): void {
    selected = selected.size === visible.length ? new Set() : new Set(visible.map((card) => card.id));
  }

  function beginEdit(card: VocabCard): void {
    editing = card;
    editTranslations = card.translations.join('\n');
    editPos = card.pos;
    editSenseNote = card.senseNote ?? '';
    editSentence = card.context.sentence;
  }

  async function saveEdit(): Promise<void> {
    if (!editing) return;
    savingEdit = true;
    error = null;
    const result = await send('UpdateCard', {
      cardId: editing.id,
      translations: editTranslations.split('\n').map((line) => line.trim()).filter(Boolean),
      pos: editPos,
      senseNote: editSenseNote.trim() === '' ? null : editSenseNote,
      sentence: editSentence,
    });
    savingEdit = false;
    if (!result.ok) {
      error = result.error.message;
      return;
    }
    cards = cards.map((card) => (card.id === result.value.id ? result.value : card));
    notice = 'Card updated';
    editing = null;
  }

  async function confirmDelete(): Promise<void> {
    if (!pendingDelete) return;
    deleting = true;
    const result = await send('DeleteCards', { cardIds: pendingDelete });
    deleting = false;
    if (!result.ok) {
      error = result.error.message;
      return;
    }
    const removed = new Set(pendingDelete);
    cards = cards.filter((card) => !removed.has(card.id));
    selected = new Set([...selected].filter((id) => !removed.has(id)));
    notice = `Deleted ${result.value.deleted} card${result.value.deleted === 1 ? '' : 's'}`;
    pendingDelete = null;
  }

  function download(content: string, filename: string, type: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportSelected(): void {
    if (selectedCards.length === 0) return;
    download(toCsv(selectedCards), `wordhord-${profile.targetLang}-selection.csv`, 'text/csv');
  }

  function relativeDue(iso: string): string {
    const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
    if (minutes <= 0) return 'due';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.round(hours / 24)}d`;
  }

  interface SyncBadge {
    label: string;
    className: string;
  }

  function syncBadge(card: VocabCard): SyncBadge {
    if (card.ankiSyncStatus === 'conflict-resolved') {
      return {
        label: 'conflict',
        className: 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300',
      };
    }
    if (card.ankiSyncStatus === 'pull-pending') {
      return {
        label: 'pull pending',
        className: 'border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300',
      };
    }
    if (card.ankiPushFailedAt || card.ankiSyncStatus === 'pending-push') {
      return {
        label: 'pending push',
        className: 'border-rose-500/30 bg-rose-500/12 text-rose-700 dark:text-rose-300',
      };
    }
    if (card.ankiNoteId !== null) {
      return {
        label: 'synced',
        className:
          'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      };
    }
    return { label: '—', className: 'border-transparent text-[var(--glass-text-muted)]' };
  }

  async function speakCard(card: VocabCard): Promise<void> {
    try {
      await speak(card.surfaceForms[0] ?? card.lemma, profile.targetLang, settings.ttsVoiceUri);
    } catch (cause) {
      notice = cause instanceof Error ? cause.message : 'Speech failed';
    }
  }

  function openPreview(event: MouseEvent, card: VocabCard): void {
    preview = { card, x: event.clientX, y: event.clientY };
  }
</script>

<div class="flex flex-col gap-3">
  <div class="flex flex-wrap items-end gap-2">
    <div class="min-w-56 flex-1">
      <GlassInput
        label="Search"
        type="search"
        placeholder="lemma, surface form or translation"
        bind:value={searchInput}
      />
    </div>
    <div class="w-40">
      <GlassSelect
        label="Sort"
        value={filters.sort}
        options={SORT_OPTIONS}
        onchange={(event) =>
          (filters = { ...filters, sort: (event.currentTarget as HTMLSelectElement).value as SortKey })}
      />
    </div>
    <HairlineButton onclick={exportSelected} disabled={selectedCards.length === 0}>
      Export CSV ({selectedCards.length})
    </HairlineButton>
    <HairlineButton
      variant="danger"
      disabled={selectedCards.length === 0}
      onclick={() => (pendingDelete = [...selected])}
    >
      Delete selected
    </HairlineButton>
  </div>

  <div class="flex flex-wrap items-center gap-1.5">
    {#each STATES as state (state)}
      <button
        type="button"
        class={[
          'glass-focus rounded-full border px-2.5 py-1 text-[11px] transition',
          filters.states.includes(state)
            ? 'border-[var(--glass-text)] bg-[var(--glass-text)] text-[var(--glass-bg)]'
            : 'border-[var(--glass-border)] text-[var(--glass-text-muted)]',
        ].join(' ')}
        aria-pressed={filters.states.includes(state)}
        onclick={() => toggleState(state)}
      >
        {state}
      </button>
    {/each}
    <span class="mx-1 h-4 w-px bg-[var(--glass-border)]"></span>
    {#each POS_VALUES as pos (pos)}
      <button
        type="button"
        class={[
          'glass-focus rounded-full border px-2.5 py-1 text-[11px] transition',
          filters.positions.includes(pos)
            ? 'border-[var(--glass-text)] bg-[var(--glass-text)] text-[var(--glass-bg)]'
            : 'border-[var(--glass-border)] text-[var(--glass-text-muted)]',
        ].join(' ')}
        aria-pressed={filters.positions.includes(pos)}
        onclick={() => togglePos(pos)}
      >
        {pos}
      </button>
    {/each}
    <span class="glass-mono ml-auto text-[11px] text-[var(--glass-text-muted)]">
      {visible.length} / {cards.length}
    </span>
  </div>

  {#if error}
    <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
      {error}
    </p>
  {/if}
  {#if notice}
    <p class="text-[11px] text-[var(--glass-text-muted)]">{notice}</p>
  {/if}

  <GlassCard padded={false}>
    {#if loading}
      <p class="p-5 text-[13px] text-[var(--glass-text-muted)]">Loading collection…</p>
    {:else if cards.length === 0}
      <EmptyState
        title="Your collection is empty"
        description="Highlight a word on any page and save it to start building this list."
      />
    {:else if visible.length === 0}
      <EmptyState
        title="Nothing matches those filters"
        description="Clear the search or chips to see the rest of the collection."
      >
        <HairlineButton
          onclick={() => {
            searchInput = '';
            filters = { ...EMPTY_FILTERS };
          }}
        >
          Clear filters
        </HairlineButton>
      </EmptyState>
    {:else}
      <div class="overflow-x-auto">
        <div class="min-w-[900px]">
          <div
            class="grid grid-cols-[32px_1.1fr_0.6fr_1.4fr_0.7fr_0.7fr_0.45fr_0.9fr_0.6fr_0.8fr] items-center gap-2 border-b border-[var(--glass-border)] px-3 py-2 text-[10px] uppercase tracking-wide text-[var(--glass-text-muted)]"
          >
            <input
              type="checkbox"
              aria-label="Select all visible cards"
              checked={selected.size > 0 && selected.size === visible.length}
              onchange={toggleSelectAll}
            />
            <span>Word</span>
            <span>Pos</span>
            <span>Translations</span>
            <span>State</span>
            <span>Due</span>
            <span>Reviews</span>
            <span>Source</span>
            <span>Edited</span>
            <span>Sync</span>
          </div>

          <div
            class="relative overflow-y-auto"
            style={`height: ${VIEWPORT_HEIGHT}px`}
            onscroll={(event) => (scrollTop = event.currentTarget.scrollTop)}
          >
            <div style={`height: ${visible.length * ROW_HEIGHT}px; position: relative;`}>
              {#each slice.rows as card, index (card.id)}
                {@const badge = syncBadge(card)}
                <div
                  class="absolute left-0 right-0 grid grid-cols-[32px_1.1fr_0.6fr_1.4fr_0.7fr_0.7fr_0.45fr_0.9fr_0.6fr_0.8fr] cursor-pointer items-center gap-2 border-b border-[var(--glass-border)]/50 px-3 text-[12px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                  style={`top: ${(slice.start + index) * ROW_HEIGHT}px; height: ${ROW_HEIGHT}px;`}
                  role="button"
                  tabindex="0"
                  onclick={(event) => openPreview(event, card)}
                  onkeydown={(event) => {
                    if (event.key === 'Enter') openPreview(event as unknown as MouseEvent, card);
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${card.lemma}`}
                    checked={selected.has(card.id)}
                    onclick={(event) => event.stopPropagation()}
                    onchange={() => toggleSelected(card.id)}
                  />
                  <span class="truncate font-medium">{card.lemma}</span>
                  <span class="text-[var(--glass-text-muted)]">{card.pos}</span>
                  <span class="truncate text-[var(--glass-text-muted)]">
                    {card.translations.join(', ')}
                  </span>
                  <StatusPill state={card.state} />
                  <span class="glass-mono" title={new Date(card.fsrs.due).toLocaleString()}>
                    {relativeDue(card.fsrs.due)}
                  </span>
                  <span class="glass-mono">{card.fsrs.reps}</span>
                  <span class="truncate text-[var(--glass-text-muted)]">
                    {card.context.sourceTitle || card.context.sourceUrl || '—'}
                  </span>
                  <span class="glass-mono text-[var(--glass-text-muted)]">
                    {new Date(card.updatedAt).toLocaleDateString()}
                  </span>
                  <span class="truncate">
                    <span
                      class={[
                        'glass-mono inline-flex items-center rounded-full border px-1.5 py-[1px] text-[9px] uppercase tracking-wide',
                        badge.className,
                      ].join(' ')}
                    >
                      {badge.label}
                    </span>
                  </span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </div>
    {/if}
  </GlassCard>
</div>

{#if editing}
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <button
      type="button"
      aria-label="Close editor"
      class="absolute inset-0 cursor-default bg-black/30 backdrop-blur-[2px]"
      onclick={() => (editing = null)}
    ></button>
    <div role="dialog" aria-modal="true" aria-label="Edit card" class="glass-surface relative z-10 w-full max-w-lg p-5">
      <h2 class="text-[15px] font-semibold">Edit “{editing.lemma}”</h2>
      <div class="mt-3 flex flex-col gap-3">
        <label class="flex flex-col gap-1 text-[12px]">
          <span class="text-[var(--glass-text-muted)]">Translations (one per line, ranked)</span>
          <textarea
            bind:value={editTranslations}
            rows="3"
            class="glass-focus w-full rounded-lg border border-[var(--glass-border)] bg-white/40 px-3 py-1.5 text-[13px] outline-none dark:bg-black/20"
          ></textarea>
        </label>
        <GlassSelect
          label="Part of speech"
          value={editPos}
          options={POS_VALUES.map((pos) => ({ value: pos, label: pos }))}
          onchange={(event) => (editPos = (event.currentTarget as HTMLSelectElement).value as Pos)}
        />
        <GlassInput label="Sense note" bind:value={editSenseNote} placeholder="optional" />
        <GlassInput label="Context sentence" bind:value={editSentence} />
      </div>
      <div class="mt-4 flex justify-end gap-2">
        <HairlineButton onclick={() => (editing = null)}>Cancel</HairlineButton>
        <HairlineButton variant="primary" disabled={savingEdit} onclick={saveEdit}>
          {savingEdit ? 'Saving…' : 'Save changes'}
        </HairlineButton>
      </div>
    </div>
  </div>
{/if}

<ConfirmDialog
  open={pendingDelete !== null}
  title={`Delete ${pendingDelete?.length ?? 0} card${(pendingDelete?.length ?? 0) === 1 ? '' : 's'}?`}
  body="Review history for these cards is deleted with them. This cannot be undone."
  confirmLabel="Delete"
  dangerous
  busy={deleting}
  onconfirm={confirmDelete}
  oncancel={() => (pendingDelete = null)}
/>

{#if preview}
  <GlassPopover
    open
    x={preview.x}
    y={preview.y}
    onclose={() => (preview = null)}
  >
    <div class="flex items-start justify-between gap-2">
      <div>
        <p class="text-[14px] font-semibold">{preview.card.lemma}</p>
        <p class="text-[11px] text-[var(--glass-text-muted)]">
          {preview.card.pos} · {preview.card.state}
        </p>
      </div>
      <HairlineButton onclick={() => speakCard(preview!.card)}>Speak</HairlineButton>
    </div>
    <p class="mt-2 text-[12px]">{preview.card.context.sentence || 'No context captured.'}</p>
    {#if preview.card.context.sourceUrl}
      <a
        class="mt-2 block truncate text-[11px] text-blue-600 hover:underline dark:text-blue-400"
        href={preview.card.context.sourceUrl}
        target="_blank"
        rel="noreferrer"
      >
        {preview.card.context.sourceTitle || preview.card.context.sourceUrl}
      </a>
    {/if}
    <div class="mt-3 flex gap-2">
      <HairlineButton variant="primary" onclick={() => beginEdit(preview!.card)}>Edit</HairlineButton>
      <HairlineButton variant="danger" onclick={() => (pendingDelete = [preview!.card.id])}>
        Delete
      </HairlineButton>
    </div>
  </GlassPopover>
{/if}
