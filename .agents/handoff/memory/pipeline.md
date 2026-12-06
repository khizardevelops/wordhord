<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Pipeline

Describe how work and data actually move through the system, end to end. Follow one real path rather than listing components.

## Entry Points

- Content script bootstraps in every frame at `document_idle`.
- Toolbar popup and options page are normal extension pages that talk to the background.

## Stages

1. **Scan**: content collects text nodes with a TreeWalker (script/style/editable skipped),
   joins them with `\n`, and sends one `ScanText` message per frame.
2. **Match**: background scans the text with the live Aho-Corasick automaton, resolves each
   range to a card via the normalized surface-form index (due card wins ties), and returns
   `{start, end, cardId, state, due}`.
3. **Paint**: content builds DOM Ranges from the offsets and registers them in
   `CSS.highlights` (`ml-saved` / `ml-due`), capped at 5,000 ranges per frame.
4. **Translate**: selecting text shows the pill; clicking it sends `TranslateSelection`;
   the pipeline tries BYOK then the builtin Translator and reports which answered.
5. **Save**: `SaveCard` validates, dedups by identity (appending surface forms to an
   existing card), persists to Dexie, then pushes to AnkiConnect. A failed push stores
   `ankiPushFailedAt` and is retried on the next successful ping (popup open or save).
6. **Review**: clicking a highlight opens the card view (`ResolveHit`); Again/Good/Easy
   sends `ReviewCard`, which schedules via ts-fsrs, maps state through the 6-day rule,
   writes a review log, and triggers a rescan.

## Data Flow

Content script → `chrome.runtime.sendMessage` → background router → application service →
Dexie / AnkiConnect / provider endpoint. Responses are `Result<T, AppError>`; a thrown
error never crosses the boundary.

## Side Effects

- Dexie writes happen only in `background.ts` via repositories.
- `SettingsChanged` is broadcast to every tab after settings, profile, card or review
  mutations; content scripts rescan on receipt.
- AnkiConnect is the only fixed host permission; BYOK origins are requested per-origin.

## Failure Modes And Recovery

- IndexedDB unavailable → `storage-unavailable` Result; popup/options show the state.
- Page > 150k chars → `skipped: true`; popup shows "page too large — not scanned".
- `CSS.highlights` missing → scan still runs, popup reports "highlighting unsupported".
- Automaton rebuild failure → previous automaton stays live (atomic swap).
- Mutation storm (>3 repaints in 5 s) → observer paused 30 s, then a forced rescan.
- Popover anchor removed on scroll/resize → popover closes itself.
