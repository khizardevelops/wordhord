import type { SelectionModifierKey } from '../../core/domain/settings';

/**
 * Selection helpers for the content script. Pure DOM/string logic only, so the n-gram
 * window and modifier rules are unit-testable without booting the extension.
 */

export interface WordSpan {
  text: string;
  /** Offsets into the block's text content. */
  start: number;
  end: number;
}

export interface PhraseCandidate extends WordSpan {
  words: number;
}

export interface SelectionContext {
  candidates: PhraseCandidate[];
  word: WordSpan | null;
}

const WORD_PATTERN = /[\p{L}\p{M}\p{N}’'\-]+/gu;
const SENTENCE_BOUNDARY = /[.!?。！？;:\n\r]/u;
const BLOCK_SELECTOR = 'p, li, blockquote, td, th, article, section, div, main';

export function modifierHeld(
  event: Pick<MouseEvent, 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  modifier: SelectionModifierKey,
): boolean {
  switch (modifier) {
    case 'Alt':
      return event.altKey;
    case 'Shift':
      return event.shiftKey;
    case 'Control':
      return event.ctrlKey;
    case 'Meta':
      return event.metaKey;
  }
}

/** Keeps page casing for display but makes whitespace deterministic for one token. */
export function normalizeSelection(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/**
 * Firefox reports several ranges for Ctrl/Cmd multi-selections. Joining them preserves
 * the user's intended phrase instead of reading only the first fragment.
 */
export function joinedSelectionText(selection: Selection): string {
  const parts: string[] = [];
  for (let index = 0; index < selection.rangeCount; index += 1) {
    const text = selection.getRangeAt(index).toString();
    if (text.length > 0) {
      parts.push(text);
    }
  }
  return normalizeSelection(parts.join(' '));
}

/** The closest block element that keeps a phrase from spanning unrelated elements. */
export function blockFor(node: Node | null): HTMLElement | null {
  if (!node) {
    return null;
  }
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return (element?.closest(BLOCK_SELECTOR) as HTMLElement | null) ?? null;
}

/** Character offset of a DOM point inside the block's text content. */
export function textOffsetIn(block: HTMLElement, node: Node, offset: number): number | null {
  try {
    const prefix = document.createRange();
    prefix.selectNodeContents(block);
    prefix.setEnd(node, offset);
    return prefix.toString().length;
  } catch {
    return null;
  }
}

export function rangeFromOffsets(root: HTMLElement, start: number, end: number): Range | null {
  if (end <= start) {
    return null;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let position = 0;
  let started = false;
  let node = walker.nextNode() as Text | null;

  while (node) {
    const length = node.data.length;
    const nodeEnd = position + length;
    if (!started && start >= position && start <= nodeEnd) {
      range.setStart(node, Math.max(0, start - position));
      started = true;
    }
    if (started && end >= position && end <= nodeEnd) {
      range.setEnd(node, Math.max(0, end - position));
      return range;
    }
    position = nodeEnd;
    node = walker.nextNode() as Text | null;
  }

  return null;
}

/** Word (with local text-node offsets) under a caret position inside a text node. */
export function wordAtTextOffset(
  text: string,
  offset: number,
): { text: string; start: number; end: number } | null {
  const safeOffset = Math.min(Math.max(0, offset), text.length);
  for (const match of text.matchAll(WORD_PATTERN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (safeOffset >= start && safeOffset < end) {
      return { text: match[0], start, end };
    }
  }
  // A caret at the very end of the text still belongs to the final word.
  const words = [...text.matchAll(WORD_PATTERN)];
  const last = words[words.length - 1];
  if (last && safeOffset === text.length && safeOffset === (last.index ?? 0) + last[0].length) {
    return { text: last[0], start: last.index ?? 0, end: safeOffset };
  }
  return null;
}

/**
 * Candidate 2–4 word n-grams around the target span, bounded by the sentence punctuation
 * that surrounds it (commas do not break a phrase). Longest first, so the caller can take
 * the first saved match.
 */
export function phraseCandidates(
  contextText: string,
  start: number,
  end: number,
  maxWords = 4,
): SelectionContext {
  if (contextText.length === 0 || end <= start) {
    return { candidates: [], word: null };
  }

  let windowStart = Math.min(start, contextText.length);
  while (windowStart > 0 && !SENTENCE_BOUNDARY.test(contextText[windowStart - 1] ?? '')) {
    windowStart -= 1;
  }
  let windowEnd = Math.min(end, contextText.length);
  while (windowEnd < contextText.length && !SENTENCE_BOUNDARY.test(contextText[windowEnd] ?? '')) {
    windowEnd += 1;
  }

  const segment = contextText.slice(windowStart, windowEnd);
  const words: WordSpan[] = [];
  for (const match of segment.matchAll(WORD_PATTERN)) {
    const localStart = match.index ?? 0;
    words.push({
      text: match[0],
      start: windowStart + localStart,
      end: windowStart + localStart + match[0].length,
    });
  }

  const targetIndex = words.findIndex(
    (word) => word.start <= start && word.end >= end && word.end > word.start,
  );
  const fallbackIndex = words.findIndex((word) => start >= word.start && start < word.end);
  const index = targetIndex >= 0 ? targetIndex : fallbackIndex;
  if (index < 0) {
    return { candidates: [], word: null };
  }

  const candidates: PhraseCandidate[] = [];
  for (let size = 2; size <= maxWords; size += 1) {
    for (let from = index - size + 1; from <= index; from += 1) {
      const slice = words.slice(from, from + size);
      if (slice.length !== size) {
        continue;
      }
      const first = slice[0]!;
      const last = slice[slice.length - 1]!;
      candidates.push({
        text: slice.map((word) => word.text).join(' '),
        start: first.start,
        end: last.end,
        words: size,
      });
    }
  }

  return {
    candidates: candidates.sort((a, b) => b.words - a.words || a.start - b.start),
    word: words[index] ?? null,
  };
}
