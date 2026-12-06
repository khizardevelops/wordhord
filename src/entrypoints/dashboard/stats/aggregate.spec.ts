import { describe, expect, it } from 'vitest';
import { makeCard, makeLog } from '../../../test/factories';
import {
  forecastSeries,
  growthSeries,
  heatmapSeries,
  localDayKey,
  retentionPercent,
  stateCounts,
  tiles,
} from './aggregate';

// Local (not UTC) timestamps: bucketing must follow the user's calendar.
const TODAY = new Date(2026, 4, 6, 12, 0, 0);

function localIso(year: number, month: number, day: number, hour = 9): string {
  return new Date(year, month, day, hour).toISOString();
}

describe('heatmapSeries', () => {
  it('buckets reviews by local day and counts Good/Easy', () => {
    const logs = [
      makeLog({ id: '1', reviewedAt: localIso(2026, 4, 6), grade: 'Good' }),
      makeLog({ id: '2', reviewedAt: localIso(2026, 4, 6), grade: 'Again' }),
      makeLog({ id: '3', reviewedAt: localIso(2026, 4, 5), grade: 'Easy' }),
    ];

    const cells = heatmapSeries(logs, TODAY, 1);
    expect(cells).toHaveLength(7);
    const today = cells.find((cell) => cell.date === '2026-05-06');
    const yesterday = cells.find((cell) => cell.date === '2026-05-05');
    expect(today).toMatchObject({ reviewed: 2, good: 1 });
    expect(yesterday).toMatchObject({ reviewed: 1, good: 1 });
    expect(cells.every((cell) => cell.weekday === new Date(`${cell.date}T12:00:00`).getDay())).toBe(true);
  });

  it('leaves empty days at zero', () => {
    const cells = heatmapSeries([], TODAY, 2);
    expect(cells).toHaveLength(14);
    expect(cells.every((cell) => cell.reviewed === 0)).toBe(true);
  });
});

describe('forecastSeries', () => {
  it('puts overdue cards in today and ignores cards past the horizon', () => {
    const cards = [
      makeCard({ id: 'overdue', fsrs: { ...makeCard().fsrs, due: localIso(2026, 3, 1) } }),
      makeCard({ id: 'today', fsrs: { ...makeCard().fsrs, due: localIso(2026, 4, 6, 18) } }),
      makeCard({ id: 'tomorrow', fsrs: { ...makeCard().fsrs, due: localIso(2026, 4, 7, 8) } }),
      makeCard({ id: 'far', fsrs: { ...makeCard().fsrs, due: localIso(2026, 6, 1) } }),
    ];

    const forecast = forecastSeries(cards, TODAY, 14);
    expect(forecast).toHaveLength(14);
    expect(forecast[0]).toEqual({ date: '2026-05-06', due: 2 });
    expect(forecast[1]).toEqual({ date: '2026-05-07', due: 1 });
    expect(forecast.reduce((sum, point) => sum + point.due, 0)).toBe(3);
  });
});

describe('growthSeries', () => {
  it('reconstructs cumulative totals and per-state counts per day', () => {
    const first = makeCard({ id: 'first', createdAt: localIso(2026, 4, 4), fsrs: { ...makeCard().fsrs } });
    const second = makeCard({ id: 'second', createdAt: localIso(2026, 4, 5) });
    const logs = [
      makeLog({ id: 'a', cardId: 'first', reviewedAt: localIso(2026, 4, 5), newState: 'Learning' }),
      makeLog({ id: 'b', cardId: 'first', reviewedAt: localIso(2026, 4, 6), newState: 'Known' }),
    ];

    const series = growthSeries([first, second], logs, TODAY, 3);
    expect(series.map((point) => point.date)).toEqual(['2026-05-04', '2026-05-05', '2026-05-06']);
    expect(series[0]).toMatchObject({ total: 1, states: { New: 1, Learning: 0, Known: 0 } });
    expect(series[1]).toMatchObject({ total: 2, states: { New: 1, Learning: 1 } });
    expect(series[2]).toMatchObject({ total: 2, states: { Learning: 0, Known: 1, New: 1 } });
  });

  it('ignores cards created after the day being rendered', () => {
    const card = makeCard({ createdAt: localIso(2026, 4, 6, 23) });
    const series = growthSeries([card], [], TODAY, 2);
    expect(series[0]?.total).toBe(0);
    expect(series[1]?.total).toBe(1);
  });
});

describe('tiles and retention', () => {
  it('computes retention only from graded reviews and handles an empty window', () => {
    expect(retentionPercent([])).toBeNull();
    expect(
      retentionPercent([
        makeLog({ id: '1', grade: 'Good' }),
        makeLog({ id: '2', grade: 'Easy' }),
        makeLog({ id: '3', grade: 'Again' }),
      ]),
    ).toBe(67);
  });

  it('counts due today, total cards and the longest daily streak', () => {
    const cards = [
      makeCard({ id: 'a', fsrs: { ...makeCard().fsrs, due: localIso(2026, 4, 6) } }),
      makeCard({ id: 'b', fsrs: { ...makeCard().fsrs, due: localIso(2026, 4, 9) } }),
    ];
    const logs = [
      makeLog({ id: '1', reviewedAt: localIso(2026, 4, 1) }),
      makeLog({ id: '2', reviewedAt: localIso(2026, 4, 2) }),
      makeLog({ id: '3', reviewedAt: localIso(2026, 4, 3) }),
      makeLog({ id: '4', reviewedAt: localIso(2026, 4, 6) }),
    ];

    expect(tiles(cards, logs, TODAY)).toEqual({
      totalCards: 2,
      dueToday: 1,
      retention7d: 100,
      longestStreak: 3,
    });
  });

  it('counts cards per state', () => {
    expect(
      stateCounts([
        makeCard({ id: 'a', state: 'New' }),
        makeCard({ id: 'b', state: 'Known' }),
        makeCard({ id: 'c', state: 'Known' }),
      ]),
    ).toEqual({ New: 1, Learning: 0, Known: 2, Forgotten: 0 });
  });

  it('formats local day keys without timezone drift', () => {
    expect(localDayKey(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09');
  });
});
