import { describe, expect, it } from 'vitest';
import { makeCard } from '../../../test/factories';
import {
  EMPTY_FILTERS,
  filterCards,
  matchesSearch,
  parseCsv,
  selectCards,
  sortCards,
  toCsv,
  windowSlice,
} from './collection-logic';

describe('collection search and filters', () => {
  const bank = makeCard({
    id: 'bank',
    lemma: 'banco',
    surfaceForms: ['banco', 'bancos'],
    translations: ['bank', 'bench'],
  });
  const run = makeCard({
    id: 'run',
    lemma: 'correr',
    surfaceForms: ['corro'],
    translations: ['to run'],
    pos: 'verb',
    state: 'Learning',
  });

  it('matches lemma, surface forms and translations case-insensitively', () => {
    expect(matchesSearch(bank, 'BAN')).toBe(true);
    expect(matchesSearch(bank, 'bancos')).toBe(true);
    expect(matchesSearch(bank, 'bench')).toBe(true);
    expect(matchesSearch(bank, 'correr')).toBe(false);
    expect(matchesSearch(bank, '   ')).toBe(true);
  });

  it('intersects state and pos chips', () => {
    expect(filterCards([bank, run], { ...EMPTY_FILTERS, states: ['Learning'] })).toEqual([run]);
    expect(
      filterCards([bank, run], { ...EMPTY_FILTERS, states: ['Learning'], positions: ['noun'] }),
    ).toEqual([]);
    expect(
      filterCards([bank, run], { ...EMPTY_FILTERS, states: ['Learning'], positions: ['verb'] }),
    ).toEqual([run]);
  });

  it('sorts by due, created, reviews and alphabetically', () => {
    const early = makeCard({ id: 'early', fsrs: { ...makeCard().fsrs, due: '2026-01-01T00:00:00.000Z' } });
    const late = makeCard({ id: 'late', fsrs: { ...makeCard().fsrs, due: '2026-02-01T00:00:00.000Z' } });

    expect(sortCards([late, early], 'due').map((card) => card.id)).toEqual(['early', 'late']);
    expect(sortCards([bank, run], 'alpha').map((card) => card.id)).toEqual(['bank', 'run']);
  });

  it('applies search and sort together', () => {
    const selected = selectCards([run, bank], { ...EMPTY_FILTERS, search: 'bank', sort: 'alpha' });
    expect(selected.map((card) => card.id)).toEqual(['bank']);
  });
});

describe('windowSlice', () => {
  const items = Array.from({ length: 100 }, (_, index) => index);

  it('renders only the visible rows plus overscan', () => {
    const slice = windowSlice(items, 0, 220, 44, 2);
    expect(slice.rows[0]).toBe(0);
    // Five visible rows plus two overscan rows below; there is nothing above row 0.
    expect(slice.rows).toHaveLength(7);
    expect(slice.paddingTop).toBe(0);
  });

  it('keeps the padding aligned once scrolled', () => {
    const slice = windowSlice(items, 440, 220, 44, 1);
    expect(slice.start).toBe(9);
    expect(slice.paddingTop).toBe(396);
    expect(slice.rows[0]).toBe(9);
  });

  it('clamps at the end of the list', () => {
    const slice = windowSlice(items, 100_000, 220, 44, 2);
    expect(slice.end).toBe(100);
  });
});

describe('CSV', () => {
  it('quotes commas, quotes and newlines and starts with a BOM', () => {
    const cards = [
      makeCard({
        lemma: 'ser, estar',
        translations: ['to be, "exist"'],
        context: { ...makeCard().context, sentence: 'Line one\nLine two' },
      }),
    ];
    const csv = toCsv(cards);
    expect(csv.startsWith('\uFEFFlemma,pos,translations')).toBe(true);

    const rows = parseCsv(csv);
    expect(rows[1]?.[0]).toBe('ser, estar');
    expect(rows[1]?.[2]).toBe('to be, "exist"');
    expect(rows[1]?.[6]).toBe('Line one\nLine two');
  });

  it('parses CRLF and escaped quotes', () => {
    const rows = parseCsv('a,b\r\n"1","say ""hi"""\r\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['1', 'say "hi"'],
    ]);
  });

  it('drops blank lines', () => {
    expect(parseCsv('a\n\n1\n')).toEqual([['a'], ['1']]);
  });
});
