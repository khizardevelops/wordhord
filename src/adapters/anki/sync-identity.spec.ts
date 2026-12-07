import { describe, expect, it } from 'vitest';
import { parseAnkiFront, serializeAnkiFront } from '../../core/domain/anki-sync';
import type { Pos } from '../../core/domain/VocabCard';

const ROUND_TRIP: Array<{ lemma: string; pos: Pos }> = [
  { lemma: 'bank', pos: 'noun' },
  { lemma: 'correr', pos: 'verb' },
  { lemma: 'Bank', pos: 'other' },
  { lemma: 'a la vez', pos: 'phrase' },
  { lemma: 'bank (noun)', pos: 'other' },
  { lemma: 'run (phrasal verb)', pos: 'verb' },
  { lemma: 'foo (bar) (baz)', pos: 'adjective' },
  { lemma: 'back\\slash', pos: 'noun' },
  { lemma: '  Correr  ', pos: 'verb' },
  { lemma: 'niño', pos: 'noun' },
];

describe('Anki Front identity', () => {
  it('round-trips every lemma and pos, including parentheses and backslashes', () => {
    for (const entry of ROUND_TRIP) {
      const front = serializeAnkiFront(entry.lemma, entry.pos);
      const parsed = parseAnkiFront(front);
      expect(parsed, `${entry.lemma} (${entry.pos}) -> ${front}`).toEqual({
        lemma: entry.lemma.trim().normalize('NFC').toLowerCase(),
        pos: entry.pos,
      });
    }
  });

  it('drops the suffix for other/unknown parts of speech', () => {
    expect(serializeAnkiFront('Bank', 'other')).toBe('bank');
  });

  it('parses untagged notes as other without losing parentheses', () => {
    expect(parseAnkiFront('bank')).toEqual({ lemma: 'bank', pos: 'other' });
    expect(parseAnkiFront('bank (noun)')).toEqual({ lemma: 'bank', pos: 'noun' });
    expect(parseAnkiFront('a (b) (verb)')).toEqual({ lemma: 'a (b)', pos: 'verb' });
  });

  it('escapes a headword whose own text ends in a part-of-speech suffix', () => {
    const front = serializeAnkiFront('bank (noun)', 'other');
    expect(front).toBe('bank \\(noun\\)');
    expect(parseAnkiFront(front)).toEqual({ lemma: 'bank (noun)', pos: 'other' });
  });

  it('keeps a literal backslash distinct from the escape character', () => {
    const front = serializeAnkiFront('back\\slash', 'noun');
    expect(parseAnkiFront(front)).toEqual({ lemma: 'back\\slash', pos: 'noun' });
  });
});
