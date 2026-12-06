/**
 * Matcher engine port (context § 4). The pure-TS Aho-Corasick implementation satisfies
 * it today; a future Rust/Wasm adapter can replace it without touching callers.
 */

export interface MatchRange {
  /** Inclusive start offset into the ORIGINAL text. */
  start: number;
  /** Exclusive end offset into the ORIGINAL text. */
  end: number;
}

export interface MatchOptions {
  /** Reject matches glued to a letter or digit at either edge. Defaults to true. */
  wordBoundary?: boolean;
}

export interface MatcherEnginePort {
  /** Rebuild the automaton from the given patterns (lemma::pos keys + surface variants). */
  setPatterns(patterns: string[]): void;
  /** Find non-overlapping, longest-preference matches as offsets into the original text. */
  findMatches(text: string, options?: MatchOptions): MatchRange[];
}
