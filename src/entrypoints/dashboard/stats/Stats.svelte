<script lang="ts">
  import { onMount } from 'svelte';
  import type { LanguageProfile } from '../../../core/domain/LanguageProfile';
  import type { ReviewLog } from '../../../core/domain/ReviewGrade';
  import type { CardState, VocabCard } from '../../../core/domain/VocabCard';
  import { send } from '../../content/messaging';
  import GlassCard from '../../../ui/components/GlassCard.svelte';
  import StatTile from '../../../ui/components/StatTile.svelte';
  import EmptyState from '../../../ui/components/EmptyState.svelte';
  import {
    forecastSeries,
    growthSeries,
    heatmapSeries,
    stateCounts,
    tiles,
  } from './aggregate';

  let { profile }: { profile: LanguageProfile } = $props();

  const HEATMAP_WEEKS = 26;
  const GROWTH_DAYS = 90;
  const FORECAST_DAYS = 14;
  const STATE_ORDER: CardState[] = ['New', 'Learning', 'Known', 'Forgotten'];
  const STATE_COLORS: Record<CardState, string> = {
    New: '#38bdf8',
    Learning: '#fbbf24',
    Known: '#34d399',
    Forgotten: '#fb7185',
  };

  let cards = $state<VocabCard[]>([]);
  let logs = $state<ReviewLog[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  onMount(async () => {
    const [cardsResult, logsResult] = await Promise.all([
      send('ListCards', {}),
      send('ListReviewLogs', {}),
    ]);
    if (cardsResult.ok) cards = cardsResult.value;
    else error = cardsResult.error.message;
    if (logsResult.ok) logs = logsResult.value;
    loading = false;
  });

  const now = new Date();
  const heat = $derived(heatmapSeries(logs, now, HEATMAP_WEEKS));
  const growth = $derived(growthSeries(cards, logs, now, GROWTH_DAYS));
  const forecast = $derived(forecastSeries(cards, now, FORECAST_DAYS));
  const summary = $derived(tiles(cards, logs, now));
  const counts = $derived(stateCounts(cards));

  const leadingBlanks = $derived(heat.length > 0 ? heat[0]!.weekday : 0);
  const maxHeat = $derived(Math.max(1, ...heat.map((cell) => cell.reviewed)));
  const maxForecast = $derived(Math.max(1, ...forecast.map((point) => point.due)));
  const maxGrowth = $derived(Math.max(1, ...growth.map((point) => point.total)));

  const chartWidth = 720;
  const chartHeight = 180;

  const growthPath = $derived(
    growth
      .map((point, index) => {
        const x = (index / Math.max(1, growth.length - 1)) * chartWidth;
        const y = chartHeight - (point.total / maxGrowth) * (chartHeight - 12) - 6;
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' '),
  );

  function heatColor(reviewed: number): string {
    if (reviewed === 0) {
      return 'rgba(127,127,127,0.14)';
    }
    const ratio = reviewed / maxHeat;
    const alpha = 0.25 + ratio * 0.7;
    return `rgba(16, 185, 129, ${alpha.toFixed(2)})`;
  }

  function growthBarWidth(): number {
    return Math.max(2, chartWidth / Math.max(1, growth.length) - 1);
  }

  function retentionLabel(): string | null {
    return summary.retention7d === null ? null : `${summary.retention7d}%`;
  }
</script>

<div class="flex flex-col gap-4">
  {#if error}
    <p class="rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
      {error}
    </p>
  {/if}

  {#if loading}
    <GlassCard><p class="text-[13px] text-[var(--glass-text-muted)]">Loading statistics…</p></GlassCard>
  {:else}
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <StatTile label="Total cards" value={summary.totalCards} sub={`${counts.Known} known`} />
      <StatTile label="Due today" value={summary.dueToday} />
      <StatTile label="7-day retention" value={retentionLabel()} sub="Good + Easy" />
      <StatTile label="Longest streak" value={summary.longestStreak} sub="days in a row" />
    </div>

    <GlassCard>
      <div class="flex items-baseline justify-between">
        <h2 class="text-[14px] font-semibold">Retention heatmap</h2>
        <span class="glass-mono text-[11px] text-[var(--glass-text-muted)]">last 26 weeks</span>
      </div>
      {#if logs.length === 0}
        <EmptyState
          title="No reviews yet"
          description="Grade a few cards and this grid fills in day by day."
        />
      {:else}
        <div
          class="mt-3 grid gap-[3px]"
          style={`grid-template-rows: repeat(7, 12px); grid-auto-flow: column; grid-auto-columns: 12px; padding-top: ${leadingBlanks * 15}px;`}
          role="img"
          aria-label="Review retention per day"
        >
          {#each heat as cell (cell.date)}
            <div
              class="rounded-[2px]"
              style={`background: ${heatColor(cell.reviewed)}`}
              title={`${cell.date}: ${cell.good}/${cell.reviewed} Good or Easy`}
            ></div>
          {/each}
        </div>
        <div class="mt-3 flex items-center gap-2 text-[10px] text-[var(--glass-text-muted)]">
          <span>less</span>
          {#each [0, 1, 2, 4, 8] as level (level)}
            <span class="h-2.5 w-2.5 rounded-[2px]" style={`background: ${heatColor(level)}`}></span>
          {/each}
          <span>more</span>
        </div>
      {/if}
    </GlassCard>

    <div class="grid gap-4 lg:grid-cols-2">
      <GlassCard>
        <div class="flex items-baseline justify-between">
          <h2 class="text-[14px] font-semibold">Vocabulary growth</h2>
          <span class="glass-mono text-[11px] text-[var(--glass-text-muted)]">90 days</span>
        </div>
        {#if cards.length === 0}
          <EmptyState
            title="Nothing saved yet"
            description="Saved words appear here as a cumulative line."
          />
        {:else}
          <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} class="mt-3 w-full" role="img" aria-label="Cumulative saved cards">
            <line
              x1="0"
              y1={chartHeight - 1}
              x2={chartWidth}
              y2={chartHeight - 1}
              stroke="currentColor"
              stroke-opacity="0.15"
            />
            <path d={growthPath} fill="none" stroke="currentColor" stroke-width="2" stroke-opacity="0.8" />
          </svg>
          <div class="mt-2 flex flex-wrap gap-3 text-[11px]">
            {#each STATE_ORDER as state (state)}
              <span class="inline-flex items-center gap-1">
                <span class="h-2.5 w-2.5 rounded-sm" style={`background: ${STATE_COLORS[state]}`}
                ></span>
                {state} <span class="glass-mono">{counts[state]}</span>
              </span>
            {/each}
          </div>
          <div class="mt-3 flex h-12 items-end gap-[2px]" aria-hidden="true">
            {#each growth.slice(-30) as point (point.date)}
              <div class="flex flex-1 flex-col-reverse" title={`${point.date}: ${point.total} cards`}>
                {#each STATE_ORDER as state (state)}
                  {#if point.states[state] > 0}
                    <div
                      style={`height: ${(point.states[state] / maxGrowth) * 40}px; background: ${STATE_COLORS[state]}; width: ${growthBarWidth()}px;`}
                    ></div>
                  {/if}
                {/each}
              </div>
            {/each}
          </div>
        {/if}
      </GlassCard>

      <GlassCard>
        <div class="flex items-baseline justify-between">
          <h2 class="text-[14px] font-semibold">Due forecast</h2>
          <span class="glass-mono text-[11px] text-[var(--glass-text-muted)]">14 days</span>
        </div>
        {#if cards.length === 0}
          <EmptyState
            title="No scheduled cards"
            description="Cards you save get a due date and show up here."
          />
        {:else}
          <div class="mt-4 flex h-32 items-end gap-1">
            {#each forecast as point, index (point.date)}
              <div class="flex flex-1 flex-col items-center gap-1">
                <div
                  class="w-full rounded-t bg-[var(--glass-text)]/70"
                  style={`height: ${(point.due / maxForecast) * 100}px; min-height: ${point.due > 0 ? 3 : 0}px;`}
                  title={`${point.date}: ${point.due} due`}
                ></div>
                {#if index % 2 === 0}
                  <span class="glass-mono text-[9px] text-[var(--glass-text-muted)]">
                    {point.date.slice(5)}
                  </span>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </GlassCard>
    </div>
  {/if}
</div>
