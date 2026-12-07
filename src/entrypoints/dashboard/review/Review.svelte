<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
  import type { ExtensionSettings } from '../../../core/domain/settings';
  import type { ReviewGrade } from '../../../core/domain/ReviewGrade';
  import type { VocabCard } from '../../../core/domain/VocabCard';
  import { send } from '../../content/messaging';
  import { speak } from '../../../ui/speak';
  import GlassCard from '../../../ui/components/GlassCard.svelte';
  import GlassPopover from '../../../ui/components/GlassPopover.svelte';
  import HairlineButton from '../../../ui/components/HairlineButton.svelte';
  import PosChip from '../../../ui/components/PosChip.svelte';
  import EmptyState from '../../../ui/components/EmptyState.svelte';
  import StatTile from '../../../ui/components/StatTile.svelte';
  import {
    buildQueue,
    counters,
    createSession,
    currentCard,
    flip,
    nextDueIn,
    previewsFor,
    recordGrade,
    summarize,
    type SessionState,
  } from './review-session';

  let { profile, settings }: { profile: LanguageProfile; settings: ExtensionSettings } = $props();

  let cards = $state<VocabCard[]>([]);
  let session = $state<SessionState>(createSession([]));
  let loading = $state(true);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let menuOpen = $state(false);
  let ahead = $state(false);
  let speaking = $state(false);

  const card = $derived(currentCard(session));
  const counts = $derived(counters(session));
  const previews = $derived(card ? previewsFor(card, new Date()) : null);
  const finished = $derived(!loading && counts.total > 0 && card === null);
  const summary = $derived(summarize(session));
  const nextDue = $derived(nextDueIn(cards));
  const gradedIds = $derived(new Set(session.graded.map((entry) => entry.cardId)));
  const progress = $derived(counts.total === 0 ? 0 : (counts.done / counts.total) * 100);
  const upNext = $derived(
    cards
      .filter((entry) => !gradedIds.has(entry.id) && entry.id !== card?.id)
      .sort((a, b) => Date.parse(a.fsrs.due) - Date.parse(b.fsrs.due))
      .slice(0, 5),
  );

  onMount(() => {
    void load(false);
  });

  async function load(reviewAhead: boolean): Promise<void> {
    loading = true;
    error = null;
    const result = await send('ListCards', {});
    if (!result.ok) {
      error = result.error.message;
      loading = false;
      return;
    }
    cards = result.value;
    ahead = reviewAhead;
    session = createSession(buildQueue(cards, { ahead: reviewAhead }));
    loading = false;
  }

  function reveal(): void {
    session = flip(session);
  }

  async function grade(value: ReviewGrade): Promise<void> {
    const active = card;
    if (!active) {
      return;
    }
    const preview = previews?.[value];
    const result = await send('ReviewCard', { cardId: active.id, grade: value });
    if (!result.ok) {
      error = result.error.message;
      return;
    }
    session = recordGrade(session, value, result.value.intervalDays);
    cards = cards.map((entry) =>
      entry.id === active.id
        ? { ...entry, state: result.value.state, fsrs: { ...entry.fsrs, due: result.value.due } }
        : entry,
    );
    if (preview && Math.abs(preview.intervalDays - result.value.intervalDays) > 1) {
      notice = 'FSRS adjusted the interval for the current time';
    }
  }

  async function say(): Promise<void> {
    const active = card;
    if (!active || speaking) {
      return;
    }
    speaking = true;
    notice = null;
    try {
      const provider = await speak(
        active.surfaceForms[0] ?? active.lemma,
        profile.targetLang,
        settings.ttsVoiceUri,
      );
      notice = `Spoken by ${provider}`;
    } catch (cause) {
      notice = cause instanceof Error ? cause.message : 'Speech failed';
    } finally {
      speaking = false;
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (menuOpen) {
      if (event.key === 'Escape') {
        menuOpen = false;
        event.preventDefault();
      }
      return;
    }

    switch (event.key) {
      case ' ':
        event.preventDefault();
        if (!session.flipped) {
          reveal();
        }
        break;
      case '1':
        if (session.flipped) void grade('Again');
        break;
      case '2':
        if (session.flipped) void grade('Good');
        break;
      case '3':
        if (session.flipped) void grade('Easy');
        break;
      case 's':
        event.preventDefault();
        void say();
        break;
      case 'Escape':
        event.preventDefault();
        menuOpen = true;
        break;
      default:
        break;
    }
  }

  function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** Splits the sentence into plain text and the card's own forms, longest form first. */
  function sentenceParts(value: VocabCard): { text: string; match: boolean }[] {
    const forms = [value.lemma, ...value.surfaceForms]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (forms.length === 0) {
      return [{ text: value.context.sentence, match: false }];
    }
    const pattern = new RegExp(`(${forms.map(escapeRegExp).join('|')})`, 'giu');
    const matches = new Set(forms.map((form) => form.toLowerCase()));
    return value.context.sentence
      .split(pattern)
      .filter((part) => part !== '')
      .map((part) => ({ text: part, match: matches.has(part.toLowerCase()) }));
  }

  function formatInterval(iso: string): string {
    const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
    if (minutes < 1) return '<1m';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.round(hours / 24)}d`;
  }

  function shorten(value: string, max = 48): string {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="flex flex-col gap-4">
  <div class="stage-wrap">
    <div class="card stage" role="region" aria-label="Review stage">
      <div class="session-bar">
        <span class="mono text-[12px] text-[var(--fg-muted)]">{counts.remaining} left</span>
        <div
          class="progress"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax={counts.total}
          aria-valuenow={counts.done}
        >
          <div class="fill" style={`width: ${progress}%`}></div>
        </div>
        <span class="mono text-[12px] text-[var(--fg-muted)]">{counts.done} done</span>
      </div>

      {#if error}
        <p class="pill err mb-3" role="alert">{error}</p>
      {/if}
      {#if notice}
        <p class="mb-3 text-[11px] text-[var(--fg-muted)]">{notice}</p>
      {/if}

      {#if loading}
        <p class="text-[13px] text-[var(--fg-muted)]">Loading cards…</p>
      {:else if finished}
        <h2 class="text-[16.5px] font-bold">Session complete</h2>
        <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="Graded" value={summary.graded} />
          <StatTile label="Again" value={summary.again} />
          <StatTile label="Accuracy" value={`${summary.accuracy}%`} />
          <StatTile label="Streak" value={summary.streak} sub="best run" />
        </div>
        <div class="mt-4 flex gap-2">
          <HairlineButton variant="primary" onclick={() => load(false)}>Review due cards</HairlineButton>
          <HairlineButton onclick={() => load(true)}>Review ahead</HairlineButton>
        </div>
      {:else if !card}
        <EmptyState
          title="No cards due"
          description={nextDue ? `Next card is due in ${nextDue}.` : 'Save some words on a page to start reviewing.'}
        >
          <HairlineButton variant="primary" onclick={() => load(true)}>Review ahead</HairlineButton>
        </EmptyState>
      {:else}
        <div class="face">
          {#if session.flipped}
            <div class="wordline">
              <h2 class="big-word">{card.lemma}</h2>
              <PosChip label={card.pos} />
              <button type="button" class="speak glass-focus" onclick={say} disabled={speaking}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M11 5 6 9H2v6h4l5 4V5Z"></path>
                  <path d="M15.5 8.5a5 5 0 0 1 0 7"></path>
                </svg>
                {speaking ? 'Speaking…' : 'Speak'}
              </button>
            </div>

            {#if card.translations.length > 0}
              <ul class="sense-list">
                {#each card.translations as translation, index (translation)}
                  <li><span class="num">{String(index + 1).padStart(2, '0')}</span>{translation}</li>
                {/each}
              </ul>
            {/if}

            <p class="sentence">
              {#each sentenceParts(card) as part, index (index)}
                {#if part.match}<strong>{part.text}</strong>{:else}{part.text}{/if}
              {/each}
            </p>

            {#if card.context.sourceUrl}
              <a
                class="mono mt-3 inline-block text-[11.5px] text-[var(--fg-faint)] underline-offset-2 hover:text-[var(--fg)] hover:underline"
                href={card.context.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                {shorten(card.context.sourceTitle || card.context.sourceUrl)}
              </a>
            {/if}

            {#if previews}
              <div class="grades">
                <button type="button" class="grade again" onclick={() => grade('Again')}>
                  Again
                  <span class="ivl">{formatInterval(previews.Again.due)}</span>
                </button>
                <button type="button" class="grade good" onclick={() => grade('Good')}>
                  Good
                  <span class="ivl">{formatInterval(previews.Good.due)}</span>
                </button>
                <button type="button" class="grade easy" onclick={() => grade('Easy')}>
                  Easy
                  <span class="ivl">{formatInterval(previews.Easy.due)}</span>
                </button>
              </div>
            {/if}
          {:else}
            <div class="mb-2 flex items-center gap-2">
              <PosChip label={card.pos} />
              <p class="mono text-[11px] uppercase tracking-[0.09em] text-[var(--fg-faint)]">
                recall the meaning
              </p>
            </div>

            <p class="sentence mt-6">
              {#each sentenceParts(card) as part, index (index)}
                {#if part.match}<span class="blank"></span>{:else}{part.text}{/if}
              {/each}
            </p>

            <div class="mt-6">
              <HairlineButton variant="primary" onclick={reveal}>Show answer</HairlineButton>
            </div>
          {/if}

          <div class="kbd-hints mt-4">
            {#if session.flipped}
              <span><kbd>1</kbd> Again</span>
              <span><kbd>2</kbd> Good</span>
              <span><kbd>3</kbd> Easy</span>
            {:else}
              <span><kbd>Space</kbd> show answer</span>
            {/if}
            <span><kbd>s</kbd> speak</span>
            <span><kbd>Esc</kbd> menu</span>
          </div>
        </div>
      {/if}
    </div>
  </div>

  <div class="mx-auto flex w-full max-w-[640px] items-center justify-between gap-3">
    <p class="mono text-[11.5px] text-[var(--fg-faint)]">
      {gradedIds.size} unique card{gradedIds.size === 1 ? '' : 's'} graded{ahead ? ' · reviewing ahead' : ''}
    </p>
    <div class="flex items-center gap-2">
      {#if ahead}
        <HairlineButton size="sm" onclick={() => load(false)}>Back to due cards</HairlineButton>
      {/if}
      <HairlineButton size="sm" variant="ghost" onclick={() => (menuOpen = true)} title="Session menu (Esc)">
        Session menu
      </HairlineButton>
    </div>
  </div>

  {#if upNext.length > 0 && !loading}
    <GlassCard class="mx-auto w-full max-w-[640px]">
      <div class="section-head">
        <h2>Up next today</h2>
        <span class="hint mono">{upNext.length} of {cards.length}</span>
      </div>
      {#each upNext as entry (entry.id)}
        <div class="row">
          <div class="grow">
            <p
              class="text-[13.5px] font-semibold"
              style={`color: ${Date.parse(entry.fsrs.due) < Date.now()
                ? 'var(--danger)'
                : 'var(--fg)'};`}
            >
              {entry.lemma}
            </p>
            <p class="truncate text-[12px] text-[var(--fg-faint)]">{entry.translations[0] ?? entry.context.sentence}</p>
          </div>
          <span class={[
            'pill',
            Date.parse(entry.fsrs.due) < Date.now() ? 'err' : 'ok',
          ].join(' ')}>
            <span class="dot"></span>
            {Date.parse(entry.fsrs.due) < Date.now() ? 'overdue' : 'today'}
          </span>
        </div>
      {/each}
    </GlassCard>
  {/if}
</div>

<GlassPopover open={menuOpen} x={window.innerWidth / 2 - 160} y={120} onclose={() => (menuOpen = false)}>
  <h3 class="text-[14px] font-bold">Session menu</h3>
  <p class="mt-1 text-[12px] text-[var(--fg-muted)]">
    {counts.done} graded · {counts.remaining} remaining · {summary.accuracy}% accuracy
  </p>
  <div class="mt-3 flex flex-col gap-2">
    <HairlineButton onclick={() => (menuOpen = false)}>Resume</HairlineButton>
    <HairlineButton onclick={() => { menuOpen = false; void load(true); }}>
      Review ahead (20 cards)
    </HairlineButton>
    <HairlineButton onclick={say}>Speak current word</HairlineButton>
    <HairlineButton variant="danger" onclick={() => { menuOpen = false; void load(false); }}>
      End session
    </HairlineButton>
  </div>
</GlassPopover>
