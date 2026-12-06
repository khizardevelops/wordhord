/**
 * Pure-TS Aho-Corasick multi-pattern matcher.
 *
 * Design notes:
 * - The automaton is built iteratively (an explicit BFS queue), so 20k patterns cannot
 *   overflow the stack.
 * - Patterns and page text are normalized with the same function, and every match is
 *   mapped back to offsets in the ORIGINAL text, so callers can build Ranges directly.
 * - Outputs are merged along failure links at build time, so a single forward pass is
 *   enough to discover overlapping candidate matches. Overlaps are then resolved
 *   longest-first, which is what "prefer the saved phrase over its parts" requires.
 */

import type { MatchOptions, MatchRange, MatcherEnginePort } from '../ports/MatcherEnginePort';
import { normalizeTerm, normalizeWithMapping } from './normalize';

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

interface TrieNode {
  /** char code -> child node index */
  next: Map<number, number>;
  fail: number;
  /** Pattern lengths (in normalized code units) that end at this node. */
  out: number[];
}

function createNode(): TrieNode {
  return { next: new Map(), fail: 0, out: [] };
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

export class AhoCorasick implements MatcherEnginePort {
  private nodes: TrieNode[] = [createNode()];

  /** Number of unique normalized patterns currently loaded. */
  get patternCount(): number {
    return this.patterns.length;
  }

  private patterns: string[] = [];

  constructor(patterns: readonly string[] = []) {
    this.setPatterns(patterns);
  }

  setPatterns(patterns: readonly string[]): void {
    const nodes: TrieNode[] = [createNode()];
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
        const current = nodes[nodeIndex] as TrieNode;
        let childIndex = current.next.get(charCode);
        if (childIndex === undefined) {
          childIndex = nodes.length;
          nodes.push(createNode());
          current.next.set(charCode, childIndex);
        }
        nodeIndex = childIndex;
      }
      (nodes[nodeIndex] as TrieNode).out.push(pattern.length);
    }

    this.nodes = nodes;
    this.patterns = unique;
    this.buildFailureLinks();
  }

  private buildFailureLinks(): void {
    const nodes = this.nodes;
    const queue: number[] = [];

    for (const childIndex of (nodes[0] as TrieNode).next.values()) {
      (nodes[childIndex] as TrieNode).fail = 0;
      queue.push(childIndex);
    }

    // BFS with an index cursor keeps the build iterative.
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const nodeIndex = queue[cursor] as number;
      const node = nodes[nodeIndex] as TrieNode;

      for (const [charCode, childIndex] of node.next) {
        const child = nodes[childIndex] as TrieNode;
        let failIndex = node.fail;

        for (;;) {
          const failNode = nodes[failIndex] as TrieNode;
          const target = failNode.next.get(charCode);
          if (target !== undefined && target !== childIndex) {
            child.fail = target;
            break;
          }
          if (failIndex === 0) {
            child.fail = 0;
            break;
          }
          failIndex = failNode.fail;
        }

        // Merge the failure node's outputs so one pass reports every match ending here.
        const failOut = (nodes[child.fail] as TrieNode).out;
        if (failOut.length > 0) {
          child.out = child.out.concat(failOut);
        }

        queue.push(childIndex);
      }
    }
  }

  findMatches(text: string, options: MatchOptions = {}): MatchRange[] {
    if (text.length === 0 || this.patterns.length === 0) {
      return [];
    }

    const wordBoundary = options.wordBoundary ?? true;
    const normalized = normalizeWithMapping(text);
    const nodes = this.nodes;

    const candidates: Array<{ start: number; end: number; length: number }> = [];
    let state = 0;

    for (let i = 0; i < normalized.text.length; i += 1) {
      const charCode = normalized.text.charCodeAt(i);

      for (;;) {
        const node = nodes[state] as TrieNode;
        const next = node.next.get(charCode);
        if (next !== undefined) {
          state = next;
          break;
        }
        if (state === 0) {
          break;
        }
        state = node.fail;
      }

      const outputs = (nodes[state] as TrieNode).out;
      if (outputs.length === 0) {
        continue;
      }

      for (const length of outputs) {
        const startIndex = i - length + 1;
        const start = normalized.starts[startIndex] as number;
        const end = normalized.ends[i] as number;

        if (wordBoundary && !this.isWordBoundary(text, start, end)) {
          continue;
        }
        candidates.push({ start, end, length });
      }
    }

    return this.resolveOverlaps(candidates);
  }

  private isWordBoundary(originalText: string, start: number, end: number): boolean {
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
  private resolveOverlaps(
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
}
