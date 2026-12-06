import type { CardState } from '../../core/domain/VocabCard';

export const SAVED_HIGHLIGHT = 'ml-saved';
export const DUE_HIGHLIGHT = 'ml-due';
export const MAX_RANGES = 5_000;

export interface RegisteredRange {
  range: Range;
  cardId: string;
  state: CardState;
  due: boolean;
}

interface HighlightRegistryLike {
  set(name: string, value: unknown): void;
  delete(name: string): void;
}

type HighlightConstructor = new (...ranges: Range[]) => unknown;

interface HighlightSupport {
  registry: HighlightRegistryLike;
  create: HighlightConstructor;
}

/** Feature detection for the CSS Custom Highlight API. */
export function detectHighlightSupport(): HighlightSupport | null {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistryLike } }).CSS;
  const create = (globalThis as { Highlight?: HighlightConstructor }).Highlight;
  if (!css?.highlights || typeof create !== 'function') {
    return null;
  }
  return { registry: css.highlights, create };
}

/**
 * Keeps the painted ranges for one frame. Ranges are never wrapped in spans, so the host
 * DOM is untouched (the zero-mutation rule).
 */
export class HighlightRegistry {
  private records: RegisteredRange[] = [];
  private dropped = 0;

  constructor(private readonly cap: number = MAX_RANGES) {}

  get size(): number {
    return this.records.length;
  }

  get droppedCount(): number {
    return this.dropped;
  }

  get all(): readonly RegisteredRange[] {
    return this.records;
  }

  /** Returns false when the per-frame cap has been reached. */
  add(record: RegisteredRange): boolean {
    if (this.records.length >= this.cap) {
      this.dropped += 1;
      return false;
    }
    this.records.push(record);
    return true;
  }

  clear(): void {
    this.records = [];
  }

  /**
   * Drops ranges whose DOM nodes were removed; returns how many were dropped.
   *
   * A removed text node can either leave the range pointing at a disconnected container
   * or, per the DOM spec, collapse the range onto the parent (jsdom does the latter), so
   * both signs are treated as invalidation.
   */
  pruneDisconnected(): number {
    const before = this.records.length;
    this.records = this.records.filter((record) => {
      const { range } = record;
      const valid = !range.collapsed && range.startContainer.isConnected;
      if (!valid) {
        range.detach?.();
      }
      return valid;
    });
    return before - this.records.length;
  }

  /** Hit-tests a caret position against the registered ranges. */
  findAt(node: Node, offset: number): RegisteredRange | null {
    for (const record of this.records) {
      const { range } = record;
      if (range.startContainer !== node && range.endContainer !== node) {
        continue;
      }
      if (node === range.startContainer && node === range.endContainer) {
        if (offset >= range.startOffset && offset <= range.endOffset) {
          return record;
        }
        continue;
      }
      if (node === range.startContainer && offset >= range.startOffset) {
        return record;
      }
      if (node === range.endContainer && offset <= range.endOffset) {
        return record;
      }
    }
    return null;
  }

  savedRanges(): Range[] {
    return this.records.filter((record) => !record.due).map((record) => record.range);
  }

  dueRanges(): Range[] {
    return this.records.filter((record) => record.due).map((record) => record.range);
  }
}

/**
 * Replaces both CSS highlight sets. Returns false when the API is missing, which the
 * caller reports as "highlighting unsupported".
 */
export function applyHighlights(registry: HighlightRegistry): boolean {
  const support = detectHighlightSupport();
  if (!support) {
    return false;
  }

  const saved = registry.savedRanges();
  const due = registry.dueRanges();

  if (saved.length > 0) {
    support.registry.set(SAVED_HIGHLIGHT, new support.create(...saved));
  } else {
    support.registry.delete(SAVED_HIGHLIGHT);
  }

  if (due.length > 0) {
    support.registry.set(DUE_HIGHLIGHT, new support.create(...due));
  } else {
    support.registry.delete(DUE_HIGHLIGHT);
  }

  return true;
}

/** Clears every highlight this extension painted. */
export function clearHighlights(): void {
  const support = detectHighlightSupport();
  if (!support) {
    return;
  }
  support.registry.delete(SAVED_HIGHLIGHT);
  support.registry.delete(DUE_HIGHLIGHT);
}

export const HIGHLIGHT_STYLE_ID = 'wordhord-highlight-styles';

/** Injects the two `::highlight()` rules with the user's configured palette. */
export function injectHighlightStyles(savedColor: string, dueColor: string): void {
  const doc = globalThis.document;
  if (!doc) {
    return;
  }

  let style = doc.getElementById(HIGHLIGHT_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = HIGHLIGHT_STYLE_ID;
    (doc.head ?? doc.documentElement).appendChild(style);
  }

  style.textContent = `
::highlight(${SAVED_HIGHLIGHT}) {
  background-color: ${savedColor};
  text-decoration: underline;
  text-decoration-color: rgba(234, 179, 8, 0.65);
  text-decoration-thickness: 1.5px;
}
::highlight(${DUE_HIGHLIGHT}) {
  background-color: ${dueColor};
  text-decoration: underline;
  text-decoration-color: rgba(16, 185, 129, 0.75);
  text-decoration-thickness: 1.5px;
}
`;
}
