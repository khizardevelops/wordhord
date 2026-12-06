import type { CardState, Pos, VocabCard } from '../../../core/domain/VocabCard';

export type SortKey = 'due' | 'created' | 'reviews' | 'alpha';

export interface CollectionFilters {
  search: string;
  states: CardState[];
  positions: Pos[];
  sort: SortKey;
}

export const EMPTY_FILTERS: CollectionFilters = {
  search: '',
  states: [],
  positions: [],
  sort: 'due',
};

/** Debounce for the search box (phase 2 § 5.1). */
export const SEARCH_DEBOUNCE_MS = 150;

function normalize(value: string): string {
  return value.normalize('NFC').toLowerCase();
}

/** Search matches lemma, surface forms and translations. */
export function matchesSearch(card: VocabCard, search: string): boolean {
  const needle = normalize(search.trim());
  if (needle === '') {
    return true;
  }
  const haystack = [card.lemma, ...card.surfaceForms, ...card.translations].map(normalize);
  return haystack.some((value) => value.includes(needle));
}

/** State and pos chips intersect: a card must match every active chip group. */
export function filterCards(
  cards: readonly VocabCard[],
  filters: CollectionFilters,
): VocabCard[] {
  return cards.filter(
    (card) =>
      matchesSearch(card, filters.search) &&
      (filters.states.length === 0 || filters.states.includes(card.state)) &&
      (filters.positions.length === 0 || filters.positions.includes(card.pos)),
  );
}

export function sortCards(cards: readonly VocabCard[], sort: SortKey): VocabCard[] {
  const copy = [...cards];
  switch (sort) {
    case 'due':
      return copy.sort((a, b) => a.fsrs.due.localeCompare(b.fsrs.due));
    case 'created':
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'reviews':
      return copy.sort((a, b) => b.fsrs.reps - a.fsrs.reps);
    case 'alpha':
      return copy.sort((a, b) => a.lemma.localeCompare(b.lemma));
  }
}

export function selectCards(cards: readonly VocabCard[], filters: CollectionFilters): VocabCard[] {
  return sortCards(filterCards(cards, filters), filters.sort);
}

export interface WindowSlice<T> {
  start: number;
  end: number;
  paddingTop: number;
  rows: T[];
}

/**
 * Fixed-row virtualisation: only the rows intersecting the viewport (plus overscan) are
 * rendered, and the container is padded so the scrollbar still represents the full list.
 */
export function windowSlice<T>(
  items: readonly T[],
  scrollTop: number,
  viewportHeight: number,
  rowHeight = 44,
  overscan = 6,
): WindowSlice<T> {
  const safeScroll = Math.max(0, scrollTop);
  const visible = Math.max(1, Math.ceil(viewportHeight / rowHeight));
  const firstVisible = Math.floor(safeScroll / rowHeight);
  const start = Math.max(0, firstVisible - overscan);
  const end = Math.min(items.length, firstVisible + visible + overscan);
  return {
    start,
    end,
    paddingTop: start * rowHeight,
    rows: items.slice(start, end),
  };
}

/** CSV row for the bulk export; translations are joined with " | ". */
export function toCsv(cards: readonly VocabCard[]): string {
  const header = [
    'lemma',
    'pos',
    'translations',
    'state',
    'due',
    'reviews',
    'sentence',
    'sourceUrl',
    'createdAt',
  ];
  const rows = cards.map((card) => [
    card.lemma,
    card.pos,
    card.translations.join(' | '),
    card.state,
    card.fsrs.due,
    String(card.fsrs.reps),
    card.context.sentence,
    card.context.sourceUrl,
    card.createdAt,
  ]);
  // UTF-8 BOM keeps Excel from mangling accented lemmas.
  return `\uFEFF${[header, ...rows].map(csvLine).join('\r\n')}\r\n`;
}

function csvLine(values: readonly string[]): string {
  return values.map(escapeCell).join(',');
}

export function escapeCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** RFC 4180 parser: quoted cells, escaped quotes, CRLF and a leading BOM. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') {
        index += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((line) => line.some((value) => value.trim() !== ''));
}
