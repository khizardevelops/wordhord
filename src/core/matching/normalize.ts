/**
 * Text normalization for page matching.
 *
 * Why simple case folding (NFC + `toLowerCase()`) instead of full Unicode case folding:
 * full folding can expand one character into several (`ß` → `ss`, `İ` → `i̇`), which
 * breaks the one-to-one offset mapping the highlighter depends on. NFC + `toLowerCase`
 * is deterministic, keeps offsets recoverable, and covers every language the extension
 * targets. Characters that do change length take the mapping path below, so offset
 * correctness never depends on the fast path.
 */

const LENGTH_CHANGING = /[\u0130\u0300-\u036f]/u;
const COMBINING_MARK = /^\p{M}$/u;
const EMPTY = new Int32Array(0);

/** Normalize a single term (lemma or pattern): NFC, lowercase, trimmed, space-collapsed. */
export function normalizeTerm(value: string): string {
  return value.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
}

export interface NormalizedText {
  /** The normalized text the automaton scans. */
  text: string;
  /**
   * True when normalized index `i` corresponds to original index `i` (no composed or
   * expanded characters). Callers use this to skip the offset arrays entirely.
   */
  identity: boolean;
  /** For normalized code unit `i`: start offset in the original text. Empty when identity. */
  starts: Int32Array;
  /** For normalized code unit `i`: end offset in the original text. Empty when identity. */
  ends: Int32Array;
}

function codePointWidth(codePoint: number): number {
  return codePoint > 0xffff ? 2 : 1;
}

/**
 * Normalize `original` while recording, for every normalized code unit, the original
 * range it came from. Matches found in `text` can then be reported as offsets into the
 * untouched original string.
 */
export function normalizeWithMapping(original: string): NormalizedText {
  const text = original.normalize('NFC').toLowerCase();

  // Fast path: NFC + lowercasing preserved length and no character can change its
  // normalized width, so no offset map is needed at all.
  if (text.length === original.length && !LENGTH_CHANGING.test(original)) {
    return { text, identity: true, starts: EMPTY, ends: EMPTY };
  }

  const starts: number[] = [];
  const ends: number[] = [];
  const parts: string[] = [];

  // Walk grapheme clusters (base code point + any combining marks) so that `e` + U+0301
  // composes to `é` exactly like whole-string NFC would, while still mapping back to the
  // full original cluster.
  for (let i = 0; i < original.length; ) {
    const codePoint = original.codePointAt(i);
    /* c8 ignore next 3 -- codePointAt is defined inside the loop bounds */
    if (codePoint === undefined) {
      break;
    }

    let clusterEnd = i + codePointWidth(codePoint);
    while (clusterEnd < original.length) {
      const next = original.codePointAt(clusterEnd);
      if (next === undefined || !COMBINING_MARK.test(String.fromCodePoint(next))) {
        break;
      }
      clusterEnd += codePointWidth(next);
    }

    const normalized = original.slice(i, clusterEnd).normalize('NFC').toLowerCase();
    parts.push(normalized);
    for (let k = 0; k < normalized.length; k += 1) {
      starts.push(i);
      ends.push(clusterEnd);
    }

    i = clusterEnd;
  }

  return {
    text: parts.join(''),
    identity: false,
    starts: Int32Array.from(starts),
    ends: Int32Array.from(ends),
  };
}
