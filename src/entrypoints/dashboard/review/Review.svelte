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
  import StatusPill from '../../../ui/components/StatusPill.svelte';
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
    // Keep the local copy in sync so "next due" and the review-ahead queue stay honest.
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
        } else {
          void grade('Good');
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

  const BLANK = '____';

  function blanked(cardValue: VocabCard): string {
    const forms = [cardValue.lemma, ...cardValue.surfaceForms]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    let sentence = cardValue.context.sentence;
    for (const form of forms) {
      const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      sentence = sentence.replace(new RegExp(escaped, 'giu'), BLANK);
    }
    return sentence;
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

<div class="flex flex-col gap-3">
  <div class="flex items-center justify-between gap-3">
    <p class="glass-mono text-[12px] text-[var(--glass-text-muted)]">
      {counts.remaining} left · {counts.done} done{ahead ? ' · reviewing ahead' : ''}
    </p>
    <div class="flex items-center gap-2">
      {#if ahead}
        <HairlineButton onclick={() => load(false)}>Back to due cards</HairlineButton>
      {/if}
      <HairlineButton onclick={() => (menuOpen = true)} title="Session menu (Esc)">
        Session menu
      </HairlineButton>
    </div>
  </div>

  <div class="h-1 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
    <div
      class="h-full rounded-full bg-[var(--glass-text)] transition-all"
      style={`width: ${progress}%`}
    ></div>
  </div>

  {#if error}
    <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
      {error}
    </p>
  {/if}
  {#if notice}
    <p class="text-[11px] text-[var(--glass-text-muted)]">{notice}</p>
  {/if}

  {#if loading}
    <GlassCard><p class="text-[13px] text-[var(--glass-text-muted)]">Loading cards…</p></GlassCard>
  {:else if finished}
    <GlassCard>
      <h2 class="text-[16px] font-semibold">Session complete</h2>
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
    </GlassCard>
  {:else if !card}
    <GlassCard>
      <EmptyState
        title="No cards due"
        description={nextDue ? `Next card is due in ${nextDue}.` : 'Save some words on a page to start reviewing.'}
      >
        <HairlineButton variant="primary" onclick={() => load(true)}>Review ahead</HairlineButton>
      </EmptyState>
    </GlassCard>
  {:else}
    <GlassCard>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <h2 class="text-[30px] font-semibold leading-tight">{card.lemma}</h2>
            <StatusPill state={card.state} />
          </div>
          <p class="glass-mono mt-1 text-[11px] uppercase tracking-wide text-[var(--glass-text-muted)]">
            {card.pos}
          </p>
        </div>
        <HairlineButton onclick={say} disabled={speaking} title="Speak (s)">
          {speaking ? 'Speaking…' : 'Speak'}
        </HairlineButton>
      </div>

      <p class="mt-6 text-[16px] leading-relaxed">
        {#if session.flipped}
          {card.context.sentence}
        {:else}
          {blanked(card)}
        {/if}
      </p>

      {#if session.flipped}
        <div class="mt-4 flex flex-wrap gap-2">
          {#each card.translations as translation (translation)}
            <span
              class="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[13px]"
              >{translation}</span
            >
          {/each}
        </div>
        {#if card.context.sourceUrl}
          <a
            class="mt-3 inline-block text-[12px] text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
            href={card.context.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            {shorten(card.context.sourceTitle || card.context.sourceUrl)}
          </a>
        {/if}
      {:else}
        <p class="mt-4 text-[12px] text-[var(--glass-text-muted)]">
          Press <span class="glass-mono">Space</span> to show the answer.
        </p>
      {/if}

      <div class="mt-6 flex flex-wrap gap-2">
        {#if !session.flipped}
          <HairlineButton variant="primary" onclick={reveal}>Show answer (Space)</HairlineButton>
        {:else if previews}
          <HairlineButton variant="danger" onclick={() => grade('Again')}>
            Again · {formatInterval(previews.Again.due)}
          </HairlineButton>
          <HairlineButton variant="primary" onclick={() => grade('Good')}>
            Good · {formatInterval(previews.Good.due)}
          </HairlineButton>
          <HairlineButton onclick={() => grade('Easy')}>
            Easy · {formatInterval(previews.Easy.due)}
          </HairlineButton>
        {/if}
      </div>
      <p class="mt-3 text-[11px] text-[var(--glass-text-muted)]">
        <span class="glass-mono">1</span> Again ·
        <span class="glass-mono">2</span> Good ·
        <span class="glass-mono">3</span> Easy ·
        <span class="glass-mono">s</span> speak ·
        <span class="glass-mono">Esc</span> menu
      </p>
    </GlassCard>
  {/if}

  {#if gradedIds.size > 0 && counts.done > 0}
    <p class="text-[11px] text-[var(--glass-text-muted)]">
      {gradedIds.size} unique card{gradedIds.size === 1 ? '' : 's'} graded this session
    </p>
  {/if}
</div>

<GlassPopover open={menuOpen} x={window.innerWidth / 2 - 160} y={120} onclose={() => (menuOpen = false)}>
  <h3 class="text-[14px] font-semibold">Session menu</h3>
  <p class="mt-1 text-[12px] text-[var(--glass-text-muted)]">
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
