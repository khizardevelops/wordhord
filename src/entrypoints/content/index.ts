import { defineContentScript } from 'wxt/utils/define-content-script';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../../core/domain/settings';
import type { ReviewGrade } from '../../core/domain/ReviewGrade';
import type { Pos } from '../../core/domain/VocabCard';
import {
  clearHighlights,
  HighlightRegistry,
  applyHighlights,
  injectHighlightStyles,
} from './highlights';
import { POPOVER_OFFSET_PX, caretAtPoint, hitTestPoint, isInteractiveNode } from './click';
import {
  blockFor,
  joinedSelectionText,
  modifierHeld,
  phraseCandidates,
  rangeFromOffsets,
  textOffsetIn,
  wordAtTextOffset,
} from './selection';
import { normalizeTerm } from '../../core/matching/normalize';
import {
  MAX_SCAN_CHARS,
  collectPageText,
  hashText,
  rangeForMatch,
  sentenceAround,
  type TextNodeEntry,
} from './scan';
import { createOverlay, type ContentOverlay } from './overlay';
import {
  emptyOverlay,
  type OverlayModel,
  type SaveSelection,
} from './overlay/overlay-types';
import { onBroadcast, send } from './messaging';
import { speak } from '../../ui/speak';
import type { ScanStatus } from '../../shared/protocol';

const MUTATION_DEBOUNCE_MS = 500;
const STORM_WINDOW_MS = 5_000;
const STORM_PAUSE_MS = 30_000;
const MAX_REPAINTS_PER_WINDOW = 3;
const POPOVER_ESTIMATED_HEIGHT = 240;
const MAX_SELECTION_CHARS = 120;

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_idle',
  main() {
    void bootstrap();
  },
});

async function bootstrap(): Promise<void> {
  let settings: ExtensionSettings = DEFAULT_SETTINGS;
  let registry = new HighlightRegistry();
  let entries: TextNodeEntry[] = [];
  let lastHash: number | null = null;
  let anchorRange: Range | null = null;
  let previousFocus: Element | null = null;
  let model: OverlayModel = emptyOverlay();
  let mutationTimer: ReturnType<typeof setTimeout> | null = null;
  let repaintTimes: number[] = [];
  let pausedUntil = 0;
  let rescanInFlight = false;
  let rescanQueued = false;
  let selectionRequest = 0;

  const overlay: ContentOverlay = createOverlay({
    translate: () => void translateSelection(),
    speak: () => void speakCurrent(),
    save: (selection) => void saveCard(selection),
    review: (grade) => void reviewCard(grade),
    remove: () => void removeCard(),
    close: () => closeOverlay(),
    openExternal: (url) => {
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    },
  });

  const settingsResponse = await send('GetSettings', {});
  if (settingsResponse.ok) {
    settings = settingsResponse.value;
  }
  syncHighlightStyles();

  function syncHighlightStyles(): void {
    injectHighlightStyles(settings.highlight.savedColor, settings.highlight.dueColor);
    if (!settings.highlight.enabled) {
      clearHighlights();
    }
  }

  function siteEnabled(): boolean {
    return settings.siteToggles[window.location.hostname] !== false;
  }

  function report(status: ScanStatus, matchCount: number, paused = false): void {
    void send('ReportScanStatus', { status, matchCount }).catch(() => undefined);
    if (paused) {
      console.warn('[wordhord] page mutations are storming; re-scan paused');
    }
  }

  function setModel(patch: Partial<OverlayModel>, focus = false): void {
    const wasHidden = model.mode === 'hidden';
    model = { ...model, ...patch };
    overlay.apply(model);
    if (focus || (wasHidden && model.mode !== 'hidden')) {
      overlay.focus();
    }
  }

  function place(rect: DOMRect): { x: number; y: number; placement: 'below' | 'above' } {
    const width = 340;
    const x = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
    const below = rect.bottom + POPOVER_OFFSET_PX;
    const above = rect.top - POPOVER_OFFSET_PX;
    const fitsBelow = below + POPOVER_ESTIMATED_HEIGHT < window.innerHeight;

    return {
      x,
      y: fitsBelow ? below : Math.max(8, above),
      placement: fitsBelow ? 'below' : 'above',
    };
  }

  function openAt(
    mode: OverlayModel['mode'],
    rect: DOMRect,
    patch: Partial<OverlayModel> = {},
  ): void {
    const position = place(rect);
    setModel({ ...emptyOverlay(), ...position, mode, ...patch }, true);
  }

  async function speakCurrent(): Promise<void> {
    const text = model.card?.card.lemma ?? model.card?.card.surfaceForms[0] ?? model.selectionText;
    if (!text) {
      return;
    }
    setModel({ notice: null, error: null });
    try {
      const provider = await speak(text, '', settings.ttsVoiceUri);
      setModel({ notice: `Spoken by ${provider}` });
    } catch (cause) {
      setModel({ error: cause instanceof Error ? cause.message : 'Speech failed' });
    }
  }

  function closeOverlay(): void {
    anchorRange = null;
    setModel({ ...emptyOverlay() });
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus({ preventScroll: true });
    }
    previousFocus = null;
  }

  function sentenceFor(range: Range, text: string): string {
    const element = range.startContainer.parentElement;
    const block = element?.closest('p, li, blockquote, td, article, section, div, main') ?? element;
    if (!block) {
      return text;
    }

    try {
      const prefix = document.createRange();
      prefix.selectNodeContents(block);
      prefix.setEnd(range.startContainer, range.startOffset);
      const startOffset = prefix.toString().length;
      return sentenceAround(block.textContent ?? text, startOffset, startOffset + text.length);
    } catch {
      return text;
    }
  }

  async function rescan(force = false): Promise<void> {
    // The storm pause exists to tame page mutations. A settings-driven pass is rare and
    // must still apply immediately (for example, disabling the site has to clear paint).
    if (!force && Date.now() < pausedUntil) {
      return;
    }
    if (rescanInFlight) {
      // A settings change or page mutation arrived mid-scan; its result would be stale,
      // so remember that another pass is needed instead of dropping the request.
      rescanQueued = true;
      return;
    }
    rescanInFlight = true;

    try {
      if (!siteEnabled()) {
        registry.clear();
        clearHighlights();
        report('disabled', 0);
        return;
      }

      registry.pruneDisconnected();

      const collected = collectPageText(document.body);
      const hash = hashText(collected.text);
      if (!force && lastHash === hash) {
        return;
      }
      lastHash = hash;
      entries = collected.entries;

      if (collected.text.length > MAX_SCAN_CHARS) {
        registry.clear();
        clearHighlights();
        report('too-large', 0);
        return;
      }

      const response = await send('ScanText', {
        text: collected.text,
        frameUrl: window.location.href,
      });

      if (!response.ok) {
        report('disabled', 0);
        return;
      }
      if (!siteEnabled() || !response.value.profileActive || !settings.highlight.enabled) {
        registry.clear();
        clearHighlights();
        report('disabled', 0);
        return;
      }
      if (response.value.skipReason === 'page-too-large') {
        registry.clear();
        clearHighlights();
        report('too-large', 0);
        return;
      }

      registry = new HighlightRegistry();
      for (const match of response.value.matches) {
        if (!match.cardId || !match.state) {
          continue;
        }
        const range = rangeForMatch(entries, match.start, match.end);
        if (!range) {
          continue;
        }
        registry.add({ range, cardId: match.cardId, state: match.state, due: match.due });
      }

      const supported = applyHighlights(registry);
      report(supported ? 'scanned' : 'highlights-unsupported', registry.size);
    } finally {
      rescanInFlight = false;
      if (rescanQueued) {
        rescanQueued = false;
        void rescan(true);
      }
    }
  }

  async function translateSelection(): Promise<void> {
    if (!anchorRange) {
      return;
    }
    const text = model.selectionText;
    setModel({ mode: 'translate', busy: true, error: null });

    const response = await send('TranslateSelection', {
      text,
      sentence: model.sentence,
      sourceUrl: window.location.href,
      sourceTitle: document.title,
    });

    if (!response.ok) {
      setModel({ busy: false, error: response.error.message });
      return;
    }

    setModel({
      busy: false,
      translation: response.value,
      error: response.value.error?.message ?? null,
    });
  }

  async function saveCard(selection: SaveSelection): Promise<void> {
    setModel({ busy: true, error: null });
    const response = await send('SaveCard', {
      lemma: model.selectionText,
      pos: selection.pos as Pos,
      translations: selection.translations,
      ...(selection.senseNote ? { senseNote: selection.senseNote } : {}),
      sentence: model.sentence,
      sourceUrl: window.location.href,
      sourceTitle: document.title,
    });

    if (!response.ok) {
      setModel({ busy: false, error: response.error.message });
      return;
    }

    closeOverlay();
    void rescan(true);
  }

  async function reviewCard(grade: ReviewGrade): Promise<void> {
    const cardId = model.card?.card.id;
    if (!cardId) {
      return;
    }
    setModel({ busy: true, error: null });

    const result = await send('ReviewCard', { cardId, grade });
    if (!result.ok) {
      setModel({ busy: false, error: result.error.message });
      return;
    }

    const refreshed = await send('ResolveHit', { cardId });
    if (refreshed.ok) {
      setModel({ busy: false, card: refreshed.value, notice: `next in ${result.value.intervalDays}d` });
    } else {
      setModel({ busy: false });
    }
    void rescan(true);
  }

  async function removeCard(): Promise<void> {
    const cardId = model.card?.card.id;
    if (!cardId) {
      return;
    }
    setModel({ busy: true });
    const result = await send('DeleteCard', { cardId });
    if (!result.ok) {
      setModel({ busy: false, error: result.error.message });
      return;
    }
    closeOverlay();
    void rescan(true);
  }

  function isOverlayEvent(event: Event): boolean {
    return event.composedPath().some((node) => overlay.contains(node as Node));
  }

  async function openCardAt(cardId: string, range: Range): Promise<void> {
    anchorRange = range.cloneRange();
    previousFocus = document.activeElement;
    const rect = range.getBoundingClientRect();

    const response = await send('ResolveHit', { cardId });
    if (!response.ok) {
      openAt('card', rect, { error: response.error.message });
      return;
    }
    openAt('card', rect, { card: response.value, selectionText: response.value.card.lemma });
  }

  function handleClick(event: MouseEvent): void {
    if (isOverlayEvent(event)) {
      return;
    }

    const hit = hitTestPoint(event.clientX, event.clientY, registry);
    if (hit) {
      event.preventDefault();
      event.stopPropagation();
      void openCardAt(hit.cardId, hit.range);
      return;
    }

    if (model.mode === 'card' || model.mode === 'translate') {
      closeOverlay();
      return;
    }

    // Click-to-look-up: a plain click on an unhighlighted word looks for a saved phrase
    // around it, then falls back to the word itself. The mouseup selection path owns
    // drag selections, so this only runs when nothing is selected.
    if (
      model.mode === 'hidden' &&
      event.button === 0 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      const selection = document.getSelection();
      if (!selection || selection.isCollapsed) {
        void openWordAt(event.clientX, event.clientY);
      }
    }
  }

  function spanOfRange(
    range: Range,
  ): { block: HTMLElement; start: number; end: number } | null {
    const block = blockFor(range.startContainer);
    if (!block) {
      return null;
    }
    const start = textOffsetIn(block, range.startContainer, range.startOffset);
    const end = textOffsetIn(block, range.endContainer, range.endOffset);
    if (start === null || end === null || end <= start) {
      return null;
    }
    return { block, start, end };
  }

  /** Longest saved 2–4 word phrase around a span, if the profile has one. */
  async function findSavedPhrase(
    start: number,
    end: number,
    block: HTMLElement,
  ): Promise<{ cardId: string; range: Range } | null> {
    const context = phraseCandidates(block.textContent ?? '', start, end);
    if (context.candidates.length === 0) {
      return null;
    }
    const response = await send('MatchPhrases', {
      candidates: context.candidates.map((candidate) => candidate.text),
    });
    if (!response.ok || !response.value.match) {
      return null;
    }
    const wanted = normalizeTerm(response.value.match.lemma);
    const candidate = context.candidates.find((entry) => normalizeTerm(entry.text) === wanted);
    if (!candidate) {
      return null;
    }
    const phraseRange = rangeFromOffsets(block, candidate.start, candidate.end);
    return phraseRange ? { cardId: response.value.match.cardId, range: phraseRange } : null;
  }

  /** A plain click on an unhighlighted word: longest saved phrase, else that word. */
  async function openWordAt(x: number, y: number): Promise<void> {
    const caret = caretAtPoint(x, y);
    if (!caret || caret.node.nodeType !== Node.TEXT_NODE || isInteractiveNode(caret.node)) {
      return;
    }
    const textNode = caret.node as Text;
    const local = wordAtTextOffset(textNode.data, caret.offset);
    if (!local) {
      return;
    }
    const block = blockFor(textNode);
    if (!block) {
      return;
    }
    const start = textOffsetIn(block, textNode, local.start);
    const end = textOffsetIn(block, textNode, local.end);
    if (start === null || end === null) {
      return;
    }

    const saved = await findSavedPhrase(start, end, block);
    if (saved) {
      await openCardAt(saved.cardId, saved.range);
      return;
    }

    const wordRange = rangeFromOffsets(block, start, end);
    const rect = wordRange?.getBoundingClientRect();
    if (!wordRange || !rect || (rect.width === 0 && rect.height === 0)) {
      return;
    }
    anchorRange = wordRange;
    previousFocus = document.activeElement;
    openAt('pill', rect, {
      selectionText: local.text,
      sentence: sentenceAround(block.textContent ?? '', start, end),
    });
  }

  async function handleSelection(event?: MouseEvent | KeyboardEvent): Promise<void> {
    // Clicking a button inside the popover must never be treated as a new page selection:
    // the browser may collapse the page selection first, which would close the pill before
    // its own click handler runs.
    if (event && isOverlayEvent(event)) {
      return;
    }
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      if (model.mode === 'pill') {
        closeOverlay();
      }
      return;
    }

    // Invalidate any phrase lookup from an earlier gesture before this one opens anything.
    const requestId = ++selectionRequest;
    const useModifier = event
      ? modifierHeld(event, settings.selectionModifierKey ?? 'Alt')
      : false;
    const text = useModifier ? joinedSelectionText(selection) : selection.toString().trim();
    if (text.length === 0 || text.length > MAX_SELECTION_CHARS) {
      return;
    }

    const range = selection.getRangeAt(0).cloneRange();
    if (
      useModifier &&
      (isInteractiveNode(range.startContainer) || isInteractiveNode(range.endContainer))
    ) {
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      return;
    }

    anchorRange = range;
    previousFocus = document.activeElement;

    if (useModifier) {
      // One token, exact text, no single-word snapping: translate it straight away.
      openAt('translate', rect, {
        selectionText: text,
        sentence: sentenceFor(range, text),
        defaultPos: 'phrase',
      });
      void translateSelection();
      return;
    }

    // A single selected word may upgrade to a longer saved phrase around it.
    const single = !/\s/.test(text);
    if (single) {
      const span = spanOfRange(range);
      if (span) {
        const saved = await findSavedPhrase(span.start, span.end, span.block);
        if (requestId !== selectionRequest) {
          return;
        }
        if (saved) {
          await openCardAt(saved.cardId, saved.range);
          return;
        }
      }
    }
    if (requestId !== selectionRequest) {
      return;
    }

    openAt('pill', rect, { selectionText: text, sentence: sentenceFor(range, text) });
  }

  function noteRepaint(): boolean {
    const now = Date.now();
    repaintTimes = repaintTimes.filter((time) => now - time < STORM_WINDOW_MS);
    repaintTimes.push(now);

    if (repaintTimes.length > MAX_REPAINTS_PER_WINDOW) {
      pausedUntil = now + STORM_PAUSE_MS;
      report('scanned', registry.size, true);
      window.setTimeout(() => {
        pausedUntil = 0;
        repaintTimes = [];
        void rescan(true);
      }, STORM_PAUSE_MS);
      return false;
    }
    return true;
  }

  function handleMutations(): void {
    if (Date.now() < pausedUntil) {
      return;
    }
    if (mutationTimer !== null) {
      clearTimeout(mutationTimer);
    }
    mutationTimer = setTimeout(() => {
      mutationTimer = null;
      if (Date.now() < pausedUntil || !noteRepaint()) {
        return;
      }
      void rescan();
    }, MUTATION_DEBOUNCE_MS);
  }

  let repositionFrame: number | null = null;
  function scheduleReposition(): void {
    if (repositionFrame !== null) {
      return;
    }
    repositionFrame = window.requestAnimationFrame(() => {
      repositionFrame = null;
      if (model.mode === 'hidden') {
        return;
      }
      if (!anchorRange || anchorRange.collapsed || !anchorRange.startContainer.isConnected) {
        closeOverlay();
        return;
      }
      const rect = anchorRange.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        closeOverlay();
        return;
      }
      setModel(place(rect));
    });
  }

  const observer = new MutationObserver(handleMutations);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  onBroadcast((message) => {
    settings = message.settings;
    syncHighlightStyles();
    if (model.mode !== 'hidden') {
      closeOverlay();
    }
    void rescan(true);
  });

  document.addEventListener('click', handleClick, true);
  document.addEventListener('mouseup', (event) => void handleSelection(event), true);
  document.addEventListener('keyup', (event) => {
    if (event.key === 'Shift' || event.key.startsWith('Arrow')) {
      void handleSelection(event);
    }
  }, true);
  window.addEventListener('scroll', scheduleReposition, { capture: true, passive: true });
  window.addEventListener('resize', scheduleReposition);
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) {
      closeOverlay();
    }
  });

  await rescan(true);
}
