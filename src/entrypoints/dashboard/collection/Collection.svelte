<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
  import type { ExtensionSettings } from '../../../core/domain/settings';
  import type { CardState, Pos, VocabCard } from '../../../core/domain/VocabCard';
  import { POS_VALUES } from '../../../core/domain/VocabCard';
  import { downloadFile } from '../../../shared/download';
  import { send } from '../../content/messaging';
  import { speak } from '../../../ui/speak';
  import { toast } from '../../../ui/toast.svelte';
  import GlassCard from '../../../ui/components/GlassCard.svelte';
  import GlassInput from '../../../ui/components/GlassInput.svelte';
  import GlassSelect from '../../../ui/components/GlassSelect.svelte';
  import GlassPopover from '../../../ui/components/GlassPopover.svelte';
  import ConfirmDialog from '../../../ui/components/ConfirmDialog.svelte';
  import Modal from '../../../ui/components/Modal.svelte';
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

  const stateCounts = $derived(
    Object.fromEntries(
      STATES.map((state) => [state, cards.filter((card) => card.state === state).length]),
    ) as Record<CardState, number>,
  );

  onMount(() => {
    void load();
  });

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
    toast('Card updated');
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
    toast(notice);
    pendingDelete = null;
  }

  function exportSelected(): void {
    if (selectedCards.length === 0) return;
    downloadFile(toCsv(selectedCards), `wordhord-${profile.targetLang}-selection.csv`, 'text/csv');
    toast(`Exported ${selectedCards.length} card${selectedCards.length === 1 ? '' : 's'}`);
  }

  function relativeDue(iso: string): string {
    const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
    if (minutes <= 0) return 'due';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.round(hours / 24)}d`;
  }

  function isOverdue(iso: string): boolean {
    return new Date(iso).getTime() <= Date.now();
  }

  interface SyncBadge {
    label: string;
    tone: 'warn' | 'ok' | 'err' | 'neutral';
  }

  function syncBadge(card: VocabCard): SyncBadge {
    if (card.ankiSyncStatus === 'conflict-resolved') return { label: 'conflict', tone: 'warn' };
    if (card.ankiSyncStatus === 'pull-pending') return { label: 'pull pending', tone: 'neutral' };
    if (card.ankiPushFailedAt || card.ankiSyncStatus === 'pending-push') {
      return { label: 'pending push', tone: 'err' };
    }
    if (card.ankiNoteId !== null) return { label: 'synced', tone: 'ok' };
    return { label: '—', tone: 'neutral' };
  }

  async function speakCard(card: VocabCard): Promise<void> {
    try {
      await speak(card.surfaceForms[0] ?? card.lemma, profile.targetLang, settings.ttsVoiceUri);
    } catch (cause) {
      notice = cause instanceof Error ? cause.message : 'Speech failed';
      toast(notice, 'err');
    }
  }

  function openPreview(event: MouseEvent, card: VocabCard): void {
    preview = { card, x: event.clientX, y: event.clientY };
  }
</script>

<div class="flex flex-col gap-4">
  <GlassCard>
    <div class="flex flex-wrap items-end gap-3">
      <div class="min-w-56 flex-1">
        <GlassInput
          type="search"
          placeholder="Search lemma, surface form or translation…"
          bind:value={searchInput}
          aria-label="Search collection"
        />
      </div>
      <div class="w-44">
        <GlassSelect
          ariaLabel="Sort collection"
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
        Delete
      </HairlineButton>
    </div>

    <div class="chips mt-4">
      {#each STATES as state (state)}
        <button
          type="button"
          class={['chip', filters.states.includes(state) ? 'active' : '', 'glass-focus'].join(' ')}
          aria-pressed={filters.states.includes(state)}
          onclick={() => toggleState(state)}
        >
          {state}
          <span class="n">{stateCounts[state]}</span>
        </button>
      {/each}
      <span class="mx-1 h-5 w-px self-center bg-[var(--border)]"></span>
      {#each POS_VALUES as pos (pos)}
        <button
          type="button"
          class={['chip', filters.positions.includes(pos) ? 'active' : '', 'glass-focus'].join(' ')}
          aria-pressed={filters.positions.includes(pos)}
          onclick={() => togglePos(pos)}
        >
          {pos}
        </button>
      {/each}
      <span class="spacer"></span>
      <span class="mono self-center text-[11px] text-[var(--fg-faint)]">
        {visible.length} / {cards.length}
      </span>
    </div>
  </GlassCard>

  {#if error}
    <p class="pill err" role="alert">{error}</p>
  {/if}
  {#if notice}
    <p class="text-[11px] text-[var(--fg-muted)]">{notice}</p>
  {/if}

  <GlassCard padded={false} class="table-wrap">
    {#if loading}
      <p class="p-5 text-[13px] text-[var(--fg-muted)]">Loading collection…</p>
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
          <div class="tbl-head">
            <input
              type="checkbox"
              aria-label="Select all visible cards"
              checked={selected.size > 0 && selected.size === visible.length}
              onchange={toggleSelectAll}
            />
            <span>Word</span>
            <span>Pos</span>
            <span>Meaning</span>
            <span>State</span>
            <span>Due</span>
            <span>Rev</span>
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
                  class="tbl-row absolute left-0 right-0"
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
                  <span class="word truncate">
                    {card.lemma}
                    {#if card.surfaceForms.length > 0}
                      <span class="mono block truncate text-[10.5px] font-normal text-[var(--fg-faint)]">
                        {card.surfaceForms.join(' · ')}
                      </span>
                    {/if}
                  </span>
                  <span class="mono text-[11px] text-[var(--fg-muted)]">{card.pos}</span>
                  <span class="truncate text-[var(--fg-muted)]">{card.translations.join(', ')}</span>
                  <StatusPill state={card.state} />
                  <span
                    class={['due mono', isOverdue(card.fsrs.due) ? 'overdue' : ''].join(' ')}
                    title={new Date(card.fsrs.due).toLocaleString()}
                  >
                    {relativeDue(card.fsrs.due)}
                  </span>
                  <span class="mono text-[12.5px]">{card.fsrs.reps}</span>
                  <span class="src truncate">
                    {card.context.sourceTitle || card.context.sourceUrl || '—'}
                  </span>
                  <span class="mono text-[11px] text-[var(--fg-faint)]">
                    {new Date(card.updatedAt).toLocaleDateString()}
                  </span>
                  <span class="truncate">
                    <span
                      class={[
                        'pill',
                        badge.tone === 'ok' ? 'ok' : badge.tone === 'warn' ? 'warn' : badge.tone === 'err' ? 'err' : '',
                        'mono',
                      ].join(' ')}
                    >
                      {#if badge.tone !== 'neutral'}<span class="dot"></span>{/if}
                      {badge.label}
                    </span>
                  </span>
                </div>
              {/each}
            </div>
          </div>
        </div>
      </div>
      <div class="flex items-center justify-between border-t border-[var(--border)] px-4 py-3">
        <span class="mono text-[11.5px] text-[var(--fg-faint)]">
          showing {slice.rows.length} of {visible.length}
        </span>
        <span class="mono text-[11.5px] text-[var(--fg-faint)]">
          scroll to browse · {selected.size} selected
        </span>
      </div>
    {/if}
  </GlassCard>
</div>

<Modal open={editing !== null} title={`Edit “${editing?.lemma ?? ''}”`} onclose={() => (editing = null)}>
  <div class="flex flex-col gap-3">
    <label class="field">
      <span>Translations (one per line, ranked)</span>
      <textarea bind:value={editTranslations} rows="3" class="input glass-focus"></textarea>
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
  <div class="actions">
    <HairlineButton onclick={() => (editing = null)}>Cancel</HairlineButton>
    <HairlineButton variant="primary" disabled={savingEdit} onclick={saveEdit}>
      {savingEdit ? 'Saving…' : 'Save changes'}
    </HairlineButton>
  </div>
</Modal>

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
  <GlassPopover open x={preview.x} y={preview.y} onclose={() => (preview = null)}>
    <div class="flex items-start justify-between gap-2">
      <div>
        <p class="text-[15px] font-bold">{preview.card.lemma}</p>
        <p class="mt-1 flex items-center gap-1.5">
          <span class="pos-chip">{preview.card.pos}</span>
          <StatusPill state={preview.card.state} />
        </p>
      </div>
      <HairlineButton size="sm" onclick={() => speakCard(preview!.card)}>Speak</HairlineButton>
    </div>
    {#if preview.card.translations.length > 0}
      <p class="mt-2 text-[13px]">{preview.card.translations.join(' · ')}</p>
    {/if}
    <p class="preview-sent mt-2 border-l-[3px] border-[var(--border-strong)] pl-2.5 text-[13px] leading-relaxed text-[var(--fg-muted)]">
      {preview.card.context.sentence || 'No context captured.'}
    </p>
    <div class="kv"><span class="k">First seen</span><span class="v mono">{new Date(preview.card.createdAt).toLocaleDateString()}</span></div>
    <div class="kv"><span class="k">Reviews</span><span class="v mono">{preview.card.fsrs.reps}</span></div>
    {#if preview.card.context.sourceUrl}
      <a
        class="mono mt-2 block truncate text-[11px] text-[var(--fg-faint)] hover:text-[var(--fg)] hover:underline"
        href={preview.card.context.sourceUrl}
        target="_blank"
        rel="noreferrer"
      >
        {preview.card.context.sourceTitle || preview.card.context.sourceUrl}
      </a>
    {/if}
    <div class="mt-3 flex gap-2">
      <HairlineButton variant="primary" size="sm" onclick={() => beginEdit(preview!.card)}>Edit</HairlineButton>
      <HairlineButton size="sm" onclick={() => speakCard(preview!.card)}>Speak</HairlineButton>
      <HairlineButton size="sm" variant="danger" onclick={() => (pendingDelete = [preview!.card.id])}>
        Forget
      </HairlineButton>
    </div>
  </GlassPopover>
{/if}
