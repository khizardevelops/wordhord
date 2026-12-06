/**
 * Page text extraction for scanning.
 *
 * Text nodes are joined with a newline separator. Patterns never contain a newline, so a
 * match can never span two text nodes, which keeps offset → DOM mapping unambiguous.
 */

export const MAX_SCAN_CHARS = 150_000;

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'IFRAME']);

export interface TextNodeEntry {
  node: Text;
  /** Inclusive offset of this node's first character in the joined page text. */
  start: number;
  /** Exclusive offset of this node's last character. */
  end: number;
}

export interface CollectedText {
  text: string;
  entries: TextNodeEntry[];
}

function isSkippedElement(element: Element): boolean {
  return (
    SKIPPED_TAGS.has(element.tagName) ||
    element.hasAttribute('contenteditable') ||
    element.getAttribute('aria-hidden') === 'true'
  );
}

function acceptsNode(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.nodeValue ?? '').trim().length > 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return NodeFilter.FILTER_SKIP;
  }
  return isSkippedElement(node as Element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
}

/** Collects visible text from `root` (defaults to `document.body`). */
export function collectPageText(root: ParentNode | null = globalThis.document?.body ?? null): CollectedText {
  const entries: TextNodeEntry[] = [];
  if (!root) {
    return { text: '', entries };
  }

  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: acceptsNode,
  });

  const chunks: string[] = [];
  let offset = 0;
  let node = walker.nextNode();

  while (node !== null) {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue ?? '';
      entries.push({ node: node as Text, start: offset, end: offset + value.length });
      chunks.push(value);
      offset += value.length + 1; // + separator
    }
    node = walker.nextNode();
  }

  return { text: chunks.join('\n'), entries };
}

export interface TextLocation {
  node: Text;
  offset: number;
}

/** Maps a joined-text offset back to a text node and offset inside it. */
export function locateOffset(entries: TextNodeEntry[], offset: number): TextLocation | null {
  let low = 0;
  let high = entries.length - 1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const entry = entries[mid] as TextNodeEntry;
    if (offset < entry.start) {
      high = mid - 1;
    } else if (offset >= entry.end) {
      low = mid + 1;
    } else {
      return { node: entry.node, offset: offset - entry.start };
    }
  }
  return null;
}

/** Builds a DOM Range for a match, or null when the offsets no longer resolve. */
export function rangeForMatch(
  entries: TextNodeEntry[],
  start: number,
  end: number,
): Range | null {
  if (end <= start) {
    return null;
  }
  const from = locateOffset(entries, start);
  const to = locateOffset(entries, end - 1);
  if (!from || !to) {
    return null;
  }

  const range = from.node.ownerDocument.createRange();
  try {
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset + 1);
  } catch {
    return null;
  }
  return range;
}

/** Cheap 32-bit hash of the page text, used to detect real content changes. */
export function hashText(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return hash;
}

/** Sentence around a selection, used as the captured context. */
export function sentenceAround(text: string, selectionStart: number, selectionEnd: number): string {
  const before = text.slice(0, selectionStart);
  const after = text.slice(selectionEnd);
  const selection = text.slice(selectionStart, selectionEnd);
  const start = Math.max(
    before.lastIndexOf('.') + 1,
    before.lastIndexOf('!') + 1,
    before.lastIndexOf('?') + 1,
    before.lastIndexOf('\n') + 1,
  );

  // A selection that already ends a sentence ("banco.") does not borrow the next one.
  const endsSentence = /[.!?]["')\]]?\s*$/.test(selection);
  const endCandidates = [after.indexOf('.'), after.indexOf('!'), after.indexOf('?'), after.indexOf('\n')]
    .filter((index) => index !== -1)
    .map((index) => index + 1);
  const end = endsSentence
    ? 0
    : endCandidates.length > 0
      ? Math.min(...endCandidates)
      : after.length;

  return `${before.slice(start)}${text.slice(selectionStart, selectionEnd)}${after.slice(0, end)}`
    .replace(/\s+/g, ' ')
    .trim();
}
