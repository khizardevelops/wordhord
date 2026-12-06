/**
 * Pure-TS Aho-Corasick multi-pattern matcher.
 *
 * Design notes:
 * - The automaton is built iteratively (an explicit BFS queue), so 20k patterns cannot
 *   overflow the stack.
 * - During the scan, transitions live in one flat `Map` keyed by `node * 65536 +
 *   charCode`: a single hash lookup per input character on the happy path, which keeps a
 *   50k-character page inside the § 8 budget.
 * - Patterns and page text are normalized identically, and every match is mapped back to
 *   offsets in the ORIGINAL text, so callers can build Ranges directly.
 * - Outputs are merged along failure links at build time, so one forward pass discovers
 *   overlapping candidates. Overlaps are then resolved leftmost-longest, which is what
 *   "prefer the saved phrase over its parts" requires.
 */

import type { MatchOptions, MatchRange, MatcherEnginePort } from '../ports/MatcherEnginePort';
import { normalizeTerm, normalizeWithMapping } from './normalize';

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const TRANSITION_STRIDE = 65_536;

function transitionKey(node: number, charCode: number): number {
  return node * TRANSITION_STRIDE + charCode;
}

function codePointBefore(text: string, index: number): string {
  const unit = text.charCodeAt(index - 1);
  if (index >= 2 && unit >= 0xdc00 && unit <= 0xdfff) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return text.slice(index - 2, index);
    }
  }
  return String.fromCharCode(unit);
}

interface BuildNode {
  next: Map<number, number>;
  fail: number;
  out: number[];
}

function createBuildNode(): BuildNode {
  return { next: new Map(), fail: 0, out: [] };
}

export class AhoCorasick implements MatcherEnginePort {
  /** (node * 65536 + charCode) -> child node */
  private transitions = new Map<number, number>();
  private fail: Int32Array = new Int32Array(1);
  private outputs: number[][] = [[]];
  private patterns: string[] = [];

  constructor(patterns: readonly string[] = []) {
    this.setPatterns(patterns);
  }

  /** Number of unique normalized patterns currently loaded. */
  get patternCount(): number {
    return this.patterns.length;
  }

  setPatterns(patterns: readonly string[]): void {
    const nodes: BuildNode[] = [createBuildNode()];
    const unique: string[] = [];
    const seen = new Set<string>();

    for (const raw of patterns) {
      const pattern = normalizeTerm(raw);
      if (pattern.length === 0 || seen.has(pattern)) {
        continue;
      }
      seen.add(pattern);
      unique.push(pattern);

      let nodeIndex = 0;
      for (let i = 0; i < pattern.length; i += 1) {
        const charCode = pattern.charCodeAt(i);
        const node = nodes[nodeIndex] as BuildNode;
        let child = node.next.get(charCode);
        if (child === undefined) {
          child = nodes.length;
          nodes.push(createBuildNode());
          node.next.set(charCode, child);
        }
        nodeIndex = child;
      }
      (nodes[nodeIndex] as BuildNode).out.push(pattern.length);
    }

    this.buildFailureLinks(nodes);
    this.flatten(nodes);
    this.patterns = unique;
  }

  /** Iterative BFS over the trie; merges each node's outputs with its failure node's. */
  private buildFailureLinks(nodes: BuildNode[]): void {
    const queue: number[] = [];

    for (const child of (nodes[0] as BuildNode).next.values()) {
      (nodes[child] as BuildNode).fail = 0;
      queue.push(child);
    }

    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const nodeIndex = queue[cursor] as number;
      const node = nodes[nodeIndex] as BuildNode;

      for (const [charCode, childIndex] of node.next) {
        const child = nodes[childIndex] as BuildNode;

        let fallback = node.fail;
        for (;;) {
          const target = (nodes[fallback] as BuildNode).next.get(charCode);
          if (target !== undefined && target !== childIndex) {
            child.fail = target;
            break;
          }
          if (fallback === 0) {
            child.fail = 0;
            break;
          }
          fallback = (nodes[fallback] as BuildNode).fail;
        }

        const inherited = (nodes[child.fail] as BuildNode).out;
        if (inherited.length > 0) {
          child.out.push(...inherited);
        }
        queue.push(childIndex);
      }
    }
  }

  /** Copy the trie into the flat structures the scan loop uses. */
  private flatten(nodes: BuildNode[]): void {
    const transitions = new Map<number, number>();
    const outputs: number[][] = new Array(nodes.length);
    const fail = new Int32Array(nodes.length);

    for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
      const node = nodes[nodeIndex] as BuildNode;
      fail[nodeIndex] = node.fail;
      outputs[nodeIndex] = node.out;
      for (const [charCode, child] of node.next) {
        transitions.set(transitionKey(nodeIndex, charCode), child);
      }
    }

    this.transitions = transitions;
    this.fail = fail;
    this.outputs = outputs;
  }

  findMatches(text: string, options: MatchOptions = {}): MatchRange[] {
    if (text.length === 0 || this.patterns.length === 0) {
      return [];
    }

    const wordBoundary = options.wordBoundary ?? true;
    const normalized = normalizeWithMapping(text);
    const scanned = normalized.text;
    const { transitions, fail, outputs } = this;

    const candidates: Array<{ start: number; end: number; length: number }> = [];
    let state = 0;

    for (let i = 0; i < scanned.length; i += 1) {
      const charCode = scanned.charCodeAt(i);

      for (;;) {
        const next = transitions.get(transitionKey(state, charCode));
        if (next !== undefined) {
          state = next;
          break;
        }
        if (state === 0) {
          break;
        }
        state = fail[state] as number;
      }

      const ends = outputs[state] as number[];
      if (ends.length === 0) {
        continue;
      }

      for (const length of ends) {
        const startIndex = i - length + 1;
        const start = normalized.identity ? startIndex : (normalized.starts[startIndex] as number);
        const end = normalized.identity ? i + 1 : (normalized.ends[i] as number);

        if (wordBoundary && !isWordBoundary(text, start, end)) {
          continue;
        }
        candidates.push({ start, end, length });
      }
    }

    return resolveOverlaps(candidates);
  }
}

function isWordBoundary(originalText: string, start: number, end: number): boolean {
  if (start > 0 && LETTER_OR_DIGIT.test(codePointBefore(originalText, start))) {
    return false;
  }
  if (end < originalText.length) {
    const nextCodePoint = originalText.codePointAt(end);
    if (nextCodePoint !== undefined && LETTER_OR_DIGIT.test(String.fromCodePoint(nextCodePoint))) {
      return false;
    }
  }
  return true;
}

/** Leftmost-longest non-overlapping selection. */
function resolveOverlaps(
  candidates: Array<{ start: number; end: number; length: number }>,
): MatchRange[] {
  if (candidates.length === 0) {
    return [];
  }

  candidates.sort((a, b) => (a.start === b.start ? b.length - a.length : a.start - b.start));

  const selected: MatchRange[] = [];
  let lastEnd = -1;
  for (const candidate of candidates) {
    if (candidate.start >= lastEnd) {
      selected.push({ start: candidate.start, end: candidate.end });
      lastEnd = candidate.end;
    }
  }
  return selected;
}
