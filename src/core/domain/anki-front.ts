import type { Pos } from './VocabCard';
import { POS_VALUES } from './VocabCard';

/**
 * Anki front-field escaping. Parentheses and backslashes in a lemma are escaped before the
 * pos suffix is appended, so `parseAnkiFront(serializeAnkiFront(lemma, pos))` stays exact
 * even when the headword itself ends in something that looks like a part of speech.
 */

export function escapeHeadword(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function unescapeHeadword(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '\\' && index + 1 < value.length) {
      const next = value[index + 1];
      if (next === '\\' || next === '(' || next === ')') {
        result += next;
        index += 1;
        continue;
      }
    }
    result += char;
  }
  return result;
}

const SUFFIXED_POS = POS_VALUES.filter((pos) => pos !== 'other');
export const POS_SUFFIX = new RegExp(`\\s\\((${SUFFIXED_POS.join('|')})\\)$`);

/** Anki dedup key: `lemma (pos)`, with `other` dropping the suffix (context § 5.1). */
export function serializeAnkiFront(lemma: string, pos: Pos): string {
  const headword = escapeHeadword(lemma.normalize('NFC').toLowerCase().trim());
  return pos === 'other' ? headword : `${headword} (${pos})`;
}

export interface ParsedAnkiFront {
  lemma: string;
  pos: Pos;
}

/** Inverse of `serializeAnkiFront`; un-tagged notes are treated as `other`. */
export function parseAnkiFront(front: string): ParsedAnkiFront {
  const trimmed = front.trim();
  const match = POS_SUFFIX.exec(trimmed);
  if (match) {
    const rawLemma = trimmed.slice(0, match.index);
    return {
      lemma: unescapeHeadword(rawLemma).normalize('NFC').toLowerCase().trim(),
      pos: match[1] as Pos,
    };
  }
  return { lemma: unescapeHeadword(trimmed).normalize('NFC').toLowerCase().trim(), pos: 'other' };
}