import type { HighlightRegistry, RegisteredRange } from './highlights';

const INTERACTIVE_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[contenteditable="plaintext-only"]',
  '[role="button"]',
].join(', ');

export interface CaretPoint {
  node: Node;
  offset: number;
}

/** Resolves a viewport point to a DOM caret position, preferring Standards mode. */
export function caretAtPoint(x: number, y: number): CaretPoint | null {
  const doc = globalThis.document;

  if (typeof doc.caretPositionFromPoint === 'function') {
    const position = doc.caretPositionFromPoint(x, y);
    if (position?.offsetNode) {
      return { node: position.offsetNode, offset: position.offset };
    }
  }

  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(x, y);
    if (range?.startContainer) {
      return { node: range.startContainer, offset: range.startOffset };
    }
  }

  return null;
}

/** True when the node sits inside a control the host page owns. */
export function isInteractiveNode(node: Node | null): boolean {
  if (!node) {
    return false;
  }
  const element =
    node.nodeType === Node.ELEMENT_NODE ? (node as Element) : (node.parentElement ?? null);
  return element?.closest(INTERACTIVE_SELECTOR) !== null && element !== null;
}

/**
 * Finds the highlighted word under a viewport point. Returns null when the point misses
 * every range or lands inside an interactive element, in which case the host wins.
 */
export function hitTestPoint(
  x: number,
  y: number,
  registry: HighlightRegistry,
): RegisteredRange | null {
  const caret = caretAtPoint(x, y);
  if (!caret) {
    return null;
  }
  if (isInteractiveNode(caret.node)) {
    return null;
  }
  return registry.findAt(caret.node, caret.offset);
}

/** Distance in pixels between an anchor rect and the popover placement. */
export const POPOVER_OFFSET_PX = 24;
