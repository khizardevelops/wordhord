import type { ReviewLog } from '../../../core/domain/ReviewGrade';
import type { CardState, VocabCard } from '../../../core/domain/VocabCard';

const DAY_MS = 86_400_000;

export function localDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export interface HeatCell {
  date: string;
  weekday: number;
  reviewed: number;
  good: number;
}

/**
 * GitHub-style grid for the last `weeks` weeks, bucketed by local calendar day.
 * `good` counts Good+Easy grades; `reviewed` counts every grade.
 */
export function heatmapSeries(
  logs: readonly ReviewLog[],
  today: Date = new Date(),
  weeks = 26,
): HeatCell[] {
  const counts = new Map<string, { reviewed: number; good: number }>();
  for (const log of logs) {
    const key = localDayKey(new Date(log.reviewedAt));
    const entry = counts.get(key) ?? { reviewed: 0, good: 0 };
    entry.reviewed += 1;
    if (log.grade !== 'Again') {
      entry.good += 1;
    }
    counts.set(key, entry);
  }

  const cells: HeatCell[] = [];
  const days = weeks * 7;
  const first = addLocalDays(today, -(days - 1));
  for (let offset = 0; offset < days; offset += 1) {
    const date = addLocalDays(first, offset);
    const key = localDayKey(date);
    const countsForDay = counts.get(key);
    cells.push({
      date: key,
      weekday: date.getDay(),
      reviewed: countsForDay?.reviewed ?? 0,
      good: countsForDay?.good ?? 0,
    });
  }
  return cells;
}

export type StateCounts = Record<CardState, number>;

export interface GrowthPoint {
  date: string;
  total: number;
  states: StateCounts;
}

function emptyStates(): StateCounts {
  return { New: 0, Learning: 0, Known: 0, Forgotten: 0 };
}

/**
 * Cumulative saved cards plus per-state counts over the last `days` days. State at a
 * given day is reconstructed from each card's review logs (no extra writes).
 */
export function growthSeries(
  cards: readonly VocabCard[],
  logs: readonly ReviewLog[],
  today: Date = new Date(),
  days = 90,
): GrowthPoint[] {
  const logsByCard = new Map<string, ReviewLog[]>();
  for (const log of logs) {
    const list = logsByCard.get(log.cardId) ?? [];
    list.push(log);
    logsByCard.set(log.cardId, list);
  }
  for (const list of logsByCard.values()) {
    list.sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  }

  const points: GrowthPoint[] = [];
  const first = addLocalDays(today, -(days - 1));
  for (let offset = 0; offset < days; offset += 1) {
    const day = addLocalDays(first, offset);
    const dayEnd = endOfLocalDay(day).getTime();
    const states = emptyStates();
    let total = 0;

    for (const card of cards) {
      if (new Date(card.createdAt).getTime() > dayEnd) {
        continue;
      }
      total += 1;
      let state: CardState = 'New';
      for (const log of logsByCard.get(card.id) ?? []) {
        if (new Date(log.reviewedAt).getTime() > dayEnd) {
          break;
        }
        state = log.newState;
      }
      states[state] += 1;
    }

    points.push({ date: localDayKey(day), total, states });
  }
  return points;
}

export interface ForecastPoint {
  date: string;
  due: number;
}

/** Due counts for today plus the next `days - 1` local days; overdue lands in today. */
export function forecastSeries(
  cards: readonly VocabCard[],
  today: Date = new Date(),
  days = 14,
): ForecastPoint[] {
  const buckets = new Map<string, number>();
  const start = startOfLocalDay(today);
  for (let offset = 0; offset < days; offset += 1) {
    buckets.set(localDayKey(addLocalDays(start, offset)), 0);
  }

  const lastKey = localDayKey(addLocalDays(start, days - 1));
  const firstKey = localDayKey(start);
  for (const card of cards) {
    const key = localDayKey(new Date(card.fsrs.due));
    if (key < firstKey) {
      buckets.set(firstKey, (buckets.get(firstKey) ?? 0) + 1);
    } else if (key <= lastKey) {
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
  }

  return [...buckets.entries()].map(([date, due]) => ({ date, due }));
}

export interface StatTiles {
  totalCards: number;
  dueToday: number;
  retention7d: number | null;
  longestStreak: number;
}

export function retentionPercent(logs: readonly ReviewLog[]): number | null {
  if (logs.length === 0) {
    return null;
  }
  const good = logs.filter((log) => log.grade !== 'Again').length;
  return Math.round((good / logs.length) * 100);
}

export function tiles(cards: readonly VocabCard[], logs: readonly ReviewLog[], today: Date = new Date()): StatTiles {
  const endToday = endOfLocalDay(today).getTime();
  const sevenDaysAgo = startOfLocalDay(addLocalDays(today, -6)).getTime();
  const recent = logs.filter((log) => {
    const at = new Date(log.reviewedAt).getTime();
    return at >= sevenDaysAgo && at <= endToday;
  });

  const reviewedDays = new Set(logs.map((log) => localDayKey(new Date(log.reviewedAt))));
  let longest = 0;
  for (const day of reviewedDays) {
    const previous = localDayKey(addLocalDays(new Date(`${day}T12:00:00`), -1));
    if (reviewedDays.has(previous)) {
      continue;
    }
    let run = 0;
    let cursor = new Date(`${day}T12:00:00`);
    while (reviewedDays.has(localDayKey(cursor))) {
      run += 1;
      cursor = addLocalDays(cursor, 1);
    }
    longest = Math.max(longest, run);
  }

  return {
    totalCards: cards.length,
    dueToday: cards.filter((card) => new Date(card.fsrs.due).getTime() <= endToday).length,
    retention7d: retentionPercent(recent),
    longestStreak: longest,
  };
}

export function stateCounts(cards: readonly VocabCard[]): StateCounts {
  const counts = emptyStates();
  for (const card of cards) {
    counts[card.state] += 1;
  }
  return counts;
}

/** Milliseconds in a local day, used by tests that assert bucketing. */
export { DAY_MS };
