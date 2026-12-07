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
    New: 'var(--fg-faint)',
    Learning: 'var(--warn)',
    Known: 'var(--ok)',
    Forgotten: 'var(--danger)',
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

  // 26 columns of 7 days, padded so the first column starts on Sunday like the grid.
  const heatWeeks = $derived.by(() => {
    if (heat.length === 0) return [] as (typeof heat)[number][][];
    const padded: ((typeof heat)[number] | null)[] = [
      ...Array.from({ length: heat[0]!.weekday }, () => null),
      ...heat,
    ];
    const weeks: (typeof heat)[number][][] = [];
    for (let index = 0; index < padded.length; index += 7) {
      weeks.push(padded.slice(index, index + 7).filter((cell) => cell !== null));
    }
    return weeks;
  });
  const heatMonths = $derived.by(() => {
    let previous = '';
    return heatWeeks.map((week) => {
      const first = week[0];
      if (!first) return '';
      const month = new Date(`${first.date}T12:00:00`).toLocaleString(undefined, {
        month: 'short',
      });
      if (month === previous) return '';
      previous = month;
      return month;
    });
  });
  const maxHeat = $derived(Math.max(1, ...heat.map((cell) => cell.reviewed)));
  const maxForecast = $derived(Math.max(1, ...forecast.map((point) => point.due)));
  const peakIndex = $derived(
    forecast.reduce((best, point, index) => (point.due > (forecast[best]?.due ?? 0) ? index : best), 0),
  );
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

  const growthArea = $derived(
    growthPath
      ? `${growthPath} L${chartWidth} ${chartHeight} L0 ${chartHeight} Z`
      : '',
  );

  const lastPoint = $derived(
    growth.length > 0
      ? {
          x: chartWidth,
          y: chartHeight - (growth[growth.length - 1]!.total / maxGrowth) * (chartHeight - 12) - 6,
        }
      : null,
  );

  function heatLevel(reviewed: number): string {
    if (reviewed === 0) return '';
    const ratio = reviewed / maxHeat;
    if (ratio <= 0.25) return 'l1';
    if (ratio <= 0.5) return 'l2';
    if (ratio <= 0.75) return 'l3';
    return 'l4';
  }

  function retentionLabel(): string | null {
    return summary.retention7d === null ? null : `${summary.retention7d}%`;
  }

  function forecastLabel(index: number): string {
    if (index === 0) return 'today';
    return `+${index}`;
  }
</script>

<div class="flex flex-col gap-5">
  {#if error}
    <p class="pill err" role="alert">{error}</p>
  {/if}

  {#if loading}
    <GlassCard><p class="text-[13px] text-[var(--fg-muted)]">Loading statistics…</p></GlassCard>
  {:else}
    <div class="tiles">
      <StatTile label="Total cards" value={summary.totalCards} delta={`${counts.Known} known`} />
      <StatTile label="Due today" value={summary.dueToday} accent />
      <StatTile label="7-day retention" value={retentionLabel()} delta="Good + Easy" />
      <StatTile label="Longest streak" value={summary.longestStreak} delta="days in a row" />
    </div>

    <GlassCard>
      <div class="section-head">
        <h2>Retention heatmap</h2>
        <span class="hint mono">last 26 weeks</span>
      </div>
      {#if logs.length === 0}
        <EmptyState
          title="No reviews yet"
          description="Grade a few cards and this grid fills in day by day."
        />
      {:else}
        <div class="heatmap mt-3" role="img" aria-label="Review retention per day">
          {#each heatWeeks as week, index (index)}
            <div class="hm-col">
              {#each week as cell (cell.date)}
                <div
                  class={['hm-cell', heatLevel(cell.reviewed)].filter(Boolean).join(' ')}
                  title={`${cell.date}: ${cell.good}/${cell.reviewed} Good or Easy`}
                ></div>
              {/each}
            </div>
          {/each}
        </div>
        <div class="hm-months">
          {#each heatMonths as month, index (index)}
            <span>{month}</span>
          {/each}
        </div>
        <div class="mono mt-3 flex items-center gap-2 text-[10px] text-[var(--fg-faint)]">
          <span>less</span>
          <span class="hm-cell" style="width:12px;height:12px"></span>
          <span class="hm-cell l1" style="width:12px;height:12px"></span>
          <span class="hm-cell l2" style="width:12px;height:12px"></span>
          <span class="hm-cell l3" style="width:12px;height:12px"></span>
          <span class="hm-cell l4" style="width:12px;height:12px"></span>
          <span>more</span>
        </div>
      {/if}
    </GlassCard>

    <div class="grid gap-5 lg:grid-cols-2">
      <GlassCard>
        <div class="section-head">
          <h2>Vocabulary growth</h2>
          <span class="hint mono">90 days</span>
        </div>
        {#if cards.length === 0}
          <EmptyState
            title="Nothing saved yet"
            description="Saved words appear here as a cumulative line."
          />
        {:else}
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            class="mt-3 w-full"
            role="img"
            aria-label="Cumulative saved cards"
          >
            {#each [0, 0.25, 0.5, 0.75, 1] as grid (grid)}
              <line
                x1="0"
                y1={chartHeight - grid * (chartHeight - 12) - 6}
                x2={chartWidth}
                y2={chartHeight - grid * (chartHeight - 12) - 6}
                stroke="var(--border)"
                stroke-width="1"
              />
            {/each}
            <path d={growthArea} fill="var(--accent)" fill-opacity="0.10" />
            <path
              d={growthPath}
              fill="none"
              stroke="var(--accent)"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            {#if lastPoint}
              <circle cx={lastPoint.x} cy={lastPoint.y} r="4" fill="var(--accent)" />
            {/if}
          </svg>
          <div class="mt-2 flex flex-wrap gap-3 text-[11px]">
            {#each STATE_ORDER as state (state)}
              <span class="inline-flex items-center gap-1.5">
                <span class="h-2.5 w-2.5 rounded-sm" style={`background: ${STATE_COLORS[state]}`}></span>
                {state} <span class="mono">{counts[state]}</span>
              </span>
            {/each}
          </div>
        {/if}
      </GlassCard>

      <GlassCard>
        <div class="section-head">
          <h2>Due forecast</h2>
          <span class="hint mono">14 days</span>
        </div>
        {#if cards.length === 0}
          <EmptyState
            title="No scheduled cards"
            description="Cards you save get a due date and show up here."
          />
        {:else}
          <div class="bars mt-4">
            {#each forecast as point, index (point.date)}
              <div class="bar-col">
                <span class="bar-count">{point.due || ''}</span>
                <div
                  class={['bar', index === peakIndex && point.due > 0 ? 'peak' : ''].join(' ')}
                  style={`height: ${Math.max(point.due > 0 ? 3 : 0, (point.due / maxForecast) * 120)}px`}
                  title={`${point.date}: ${point.due} due`}
                ></div>
                <span class="bar-label">{forecastLabel(index)}</span>
              </div>
            {/each}
          </div>
        {/if}
      </GlassCard>
    </div>

    <GlassCard>
      <div class="section-head">
        <h2>Card states</h2>
        <span class="hint mono">{summary.totalCards} total</span>
      </div>
      <div class="grid grid-cols-2 gap-5 sm:grid-cols-4">
        {#each STATE_ORDER as state (state)}
          <div>
            <p class="mono text-[10px] uppercase tracking-[0.09em] text-[var(--fg-faint)]">{state}</p>
            <p class="mt-1 text-[22px] font-extrabold" style={`color: ${STATE_COLORS[state]}`}>
              {counts[state]}
            </p>
            <div class="mt-2 h-1 overflow-hidden rounded-full bg-[var(--track)]">
              <div
                class="h-full rounded-full"
                style={`width: ${summary.totalCards === 0 ? 0 : (counts[state] / summary.totalCards) * 100}%; background: ${STATE_COLORS[state]}`}
              ></div>
            </div>
          </div>
        {/each}
      </div>
    </GlassCard>
  {/if}
</div>