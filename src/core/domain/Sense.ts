import type { Pos } from './VocabCard';

/** One ranked dictionary sense returned by a translator. */
export interface Sense {
  pos: Pos;
  glosses: string[];
}

const MAX_SENSES = 4;
const MAX_GLOSSES = 4;

function coercePos(value: unknown): Pos {
  const allowed = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other'] as const;
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as Pos)
    : 'other';
}

/**
 * Defensive normalization of whatever a translator returned: drop empty glosses,
 * clamp counts, and force a known part of speech. Never throws.
 */
export function sanitizeSenses(input: unknown): Sense[] {
  if (!Array.isArray(input)) {
    return [];
  }

  const senses: Sense[] = [];
  for (const raw of input) {
    if (senses.length >= MAX_SENSES) {
      break;
    }
    if (typeof raw !== 'object' || raw === null) {
      continue;
    }
    const candidate = raw as { pos?: unknown; glosses?: unknown };
    const glosses = Array.isArray(candidate.glosses)
      ? candidate.glosses
          .filter((gloss): gloss is string => typeof gloss === 'string')
          .map((gloss) => gloss.trim())
          .filter((gloss) => gloss.length > 0)
          .slice(0, MAX_GLOSSES)
      : [];

    if (glosses.length === 0) {
      continue;
    }
    senses.push({ pos: coercePos(candidate.pos), glosses });
  }
  return senses;
}
