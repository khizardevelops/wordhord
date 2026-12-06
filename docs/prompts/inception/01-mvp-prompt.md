# Phase 1 — Wordhord MVP (Chrome MV3)

> **Agent instructions:** First read `00-context.md` in full — it is the authoritative
> spec for the data model, ports, BYOK rules, security rules, design tokens, and the
> global Definition of Done. This phase prompt adds the MVP-specific scope, order of
> work, file checklist, named tests, failure modes, and acceptance criteria. Do not
> start any feature from § 12 (Non-goals). Ask the human before making any decision
> that changes the data model or the message protocol.

---

## 1. Objective

Ship a **production-quality Chrome MV3 extension** that a language learner can use
daily: scan pages, highlight saved words, translate selections (builtin or BYOK),
save cards, review inline with FSRS, and one-way push notes to Anki via AnkiConnect —
with graceful degradation everywhere.

## 2. Non-goals for this phase (do NOT build)

- Firefox / any non-Chromium target
- Dashboard app, statistics, collection management UI (popup + options page only)
- Two-way Anki sync, `.apkg` export
- Offline translation (Bergamot / Transformers.js / StarDict)
- BYOK TTS (browser `speechSynthesis` in the popover is allowed and required)
- Svelte Bits / GradientWaves / animated backgrounds (v2 design polish)
- `chrome.alarms` (not needed — no polling in v1)
- `offscreen` permission (banned — no DOM-dependent APIs in the background)
- Rust / Wasm anywhere (banned; `MatcherEnginePort` must remain swappable so a Rust
  adapter could be added later without touching callers)

## 3. Milestone 1 — Scaffold & tooling

Commands (run from an empty repo root; verify exact flags with the tool's `--help`
before running):

```bash
bunx wxt@latest init . --template svelte   # if it requires a new dir, init in ./wordhord and move up
bun install
bun add dexie ts-fsrs @internationalized/date
bun add -d vitest fake-indexeddb @vitest/coverage-v8 eslint prettier typescript
```

Then:

1. Enable TS `"strict": true`; add `bun run typecheck` (`tsc --noEmit`), `bun run test`
   (vitest run), `bun run lint` scripts.
2. Configure WXT for the `chrome` target only. Manifest permissions: `storage`,
   `activeTab`; `host_permissions: ["http://127.0.0.1:8765/*"]`;
   `optional_host_permissions: ["https://*/*"]` (used by BYOK, § 8). Content script
   registered with `all_frames: true`, `run_at: "document_idle"`.
   - **Do not** add `offscreen`, `alarms`, or `wasm-unsafe-eval` CSP.
3. Set up Tailwind v4 via the Vite plugin; create `src/ui/theme.css` with the glass
   tokens from context § 9 (dark mode via `prefers-color-scheme`).
4. Initialize `shadcn-svelte` and add only the primitives you will actually use in this
   phase (button, dialog/popover, checkbox, select, input, sonner-or-equivalent toast).
5. Create `docs/VERSIONS.md` recording every pinned dependency.
6. Commit: `chore: scaffold wxt + svelte5 + tailwind v4 + vitest`.

**Files:** `wxt.config.ts`, `tsconfig.json`, `package.json`, `src/ui/theme.css`,
`vitest.config.ts`, `eslint.config.*`, `docs/VERSIONS.md`.

## 4. Milestone 2 — Domain core (pure TS) + matcher

**Files:**
`src/core/domain/VocabCard.ts`, `LanguageProfile.ts`, `ReviewGrade.ts`,
`cardState.ts` (state machine), `identity.ts` (identity key + Anki Front builder),
`src/core/matching/aho-corasick.ts`, `src/core/matching/normalize.ts`,
`src/core/ports/*.ts` (all port interfaces from context § 4),
`src/shared/result.ts` (`Result<T, E>` type used by all use cases).

Requirements:

1. Entities exactly per context § 5, zero external imports except `ts-fsrs` types
   inside `cardState.ts` scheduling functions.
2. `aho-corasick.ts`: hand-rolled, dependency-free. Requirements:
   - Build a goto/fail/output automaton over normalized (NFC, lowercased) patterns;
     support up to 20,000 patterns without stack overflow (build iteratively).
   - `findMatches(text)` returns non-overlapping, longest-preference matches with
     offsets mapped back to the ORIGINAL (pre-normalization) text. Strategy: walk the
     original text with a normalization map (index-in → index-out + normalized char)
     built once per scan; do not run the automaton twice.
   - Word-boundary check at match edges (Unicode-aware: adjacent code point must not
     be a letter/digit per `/\p{L}|\p{N}/u`) — configurable per match call, on by default.
3. `normalize.ts`: NFC + case-fold (not just `toLowerCase()` — use `toLowerCase()`
   after NFC; document why simple case folding is used instead of full Unicode folding).
4. Background owns rebuild policy: on card save/delete, mark automaton dirty; rebuild
   debounced 2 s off the scan path; scans keep using the previous automaton until the
   new one is ready; swap atomically.

**Tests (Vitest, `src/core/**/*.spec.ts`):**
- `card-state.spec.ts`: full state-machine table — every (prevState, grade, interval)
  → expected state; specifically the 6-day Known boundary and `Known + Again → Forgotten`.
- `identity.spec.ts`: identity key building; Anki Front builder (`bank (noun)`,
  `correr`, pos `other` → no suffix); NFC + case-fold collisions ("BANK" ≡ "bank").
- `aho-corasick.spec.ts`: single pattern; overlapping patterns (prefer longest);
  case-insensitive + NFC (e.g. accented patterns); unicode boundaries (CJK, emoji,
  Turkish İ); offsets correct when text contains multi-byte chars; empty-pattern and
  empty-text safety; 10,000 patterns × 50,000-char text completes < 5 ms (perf test,
  assert with `performance.now()` and a generous 3× CI multiplier, documented).
- `architecture.spec.ts`: fails if any file under `src/core/**` imports `chrome`,
  `wxt`, `dexie`, `svelte`, or `src/adapters/**` / `src/entrypoints/**` (walk imports
  with a regex or ts-morph — your choice, keep it simple and fast).

Commit: `feat(core): domain entities, fsrs state machine, pure-ts aho-corasick`.

## 5. Milestone 3 — Persistence adapter

**Files:** `src/adapters/persistence/dexie-vocab-repository.ts`,
`src/adapters/persistence/db.ts` (Dexie schema v1 per context § 5.4).

Requirements: implement `VocabRepositoryPort` fully; compound unique index enforces
card identity at the DB layer (catch and rethrow a typed `DuplicateCardError`); all
reads filtered by `languageProfileId`; `dueCards` uses the `fsrs.due` index.

**Tests:** `dexie-vocab-repository.spec.ts` with `fake-indexeddb`: CRUD, identity
uniqueness (inserting `bank/noun` twice rejects), due-card query correctness around
the boundary, review-log append + listing.

Commit: `feat(persistence): dexie repository with identity enforcement`.

## 6. Milestone 4 — Message protocol + background composition root

**Files:** `src/shared/protocol.ts`, `src/entrypoints/background.ts`,
`src/adapters/settings/chrome-storage-settings-adapter.ts`.

Typed message channel (DiscriminatedUnion, one `chrome.runtime.onMessage` switch in
the background; content scripts get a thin typed client):

| Message | Direction | Request payload | Response |
|---|---|---|---|
| `ScanText` | content→bg | `{ text, frameUrl }` | `{ matches: Array<{start, end, cardId \| null, state \| null}>, profileActive, profileTargetLang }` |
| `ResolveHit` | content→bg | `{ cardId }` | card summary (lemma, pos, translations, state, next-interval previews for Again/Good/Easy) |
| `TranslateSelection` | content→bg | `{ text, sentence, sourceUrl, sourceTitle }` | `{ senses: Sense[], providerName, error?: {code, message} }` |
| `SaveCard` | content→bg | `{ lemma, pos, translations, senseNote, sentence, sourceUrl, sourceTitle }` | `{ cardId, anki: "pushed" \| "queued-failed" \| "deduped" \| "disabled", duplicate: boolean }` |
| `ReviewCard` | content→bg | `{ cardId, grade }` | `{ state, due, intervalDays }` |
| `AnkiStatus` | popup/options→bg | `{}` | `{ status: "ok"|"cors"|"down"|"unknown", detail?: string }` |
| `GetSettings` / `SetSettings` | popup/options→bg | partial settings | full settings |
| `SettingsChanged` | bg→all content | full settings | broadcast (use `chrome.tabs.sendMessage` to all tabs) |

Requirements:

1. Background is the composition root: construct Dexie repo, matcher, Anki adapter,
   translators (§ 7), settings adapter; inject into interactors
   (`ScanPageService`, `TranslateAndSaveService`, `ReviewCardService`, `AnkiSyncService`).
2. On startup and on every `SettingsChanged`/card mutation, background loads active
   profile cards and calls `matcher.setPatterns(...)` (with the 2 s debounce for
   rebuilds; initial build immediate).
3. `ScanText` on a page > 150,000 chars returns `{ skipped: true }` — content script
   then does nothing (popup shows the "too large" state).
4. Wrap every handler in `Result` error mapping; content never receives a raw thrown error.

**Tests:** `scan-page-service.spec.ts` (matches annotated with card state; skip-large),
`translate-and-save-service.spec.ts` (dedup by identity → appends context sentence
variants to `surfaceForms` instead of erroring; pushes to Anki when reachable;
stores `queued-failed` on Anki down without failing the save), `review-card-service.spec.ts`
(FSRS via ts-fsrs + state machine + review log row written).

Commit: `feat(background): message protocol, composition root, scan/save/review services`.

## 7. Milestone 5 — Translation adapters + BYOK

**Files:** `src/adapters/translation/chrome-builtin-translator.ts`,
`src/adapters/translation/byok-openai-translator.ts`,
`src/adapters/translation/translator-pipeline.ts`,
`src/core/ports/TranslatorPort.ts` (already exists), BYOK pieces per context § 6.

Requirements:

1. `ChromeBuiltinTranslator`: uses the on-device `Translator` API (`self.Translator`);
   `isAvailable()` checks `self.Translator?.availability(...)` and returns false when
   the API/model is missing. **The builtin Translator returns a single string** — map it
   into `Sense[{ pos: "other", glosses: [result] }]`.
2. `ByokOpenAiTranslator`: exactly the BYOK rules in context § 6 (background-only,
   optional host permission per origin, 30 s timeout + 1 retry, JSON parsing defense).
3. `translator-pipeline.ts` (application layer): order = BYOK (if configured) →
   builtin (if enabled+available) → error state with an "Open in Google Translate"
   external link (`https://translate.google.com/?sl=..&tl=..&text=..`) as the final
   fallback shown in the popover. If BYOK call fails, fall through to builtin
   automatically and record which provider answered (`providerName` in the response —
   shown in the popover footer).
4. **Translation is opt-in networking:** nothing is sent to any provider until the user
   clicks the translate pill.

**Tests:** `byok-openai-translator.spec.ts` (mocked `fetch`: happy path JSON; fenced
JSON garbage parsing; 401 → typed `AuthError`; 429 → `RateLimitedError`; timeout via
fake timers), `translator-pipeline.spec.ts` (fallback ordering, providerName reporting).

Commit: `feat(translation): builtin + byok openai-compatible pipeline with fallbacks`.

## 8. Milestone 6 — Content script: scan, highlights, popover, inline review

**Files:** `src/entrypoints/content/index.ts`, `src/entrypoints/content/scan.ts`,
`src/entrypoints/content/highlights.ts`, `src/entrypoints/content/click.ts`,
`src/entrypoints/content/overlay/*` (Svelte 5 components mounted via WXT
`createShadowRootUi`, styles scoped, Tailwind injected into the shadow root).

### Scan pipeline (per frame, `all_frames: true`)

1. On activation (document idle + `SettingsChanged` broadcast), `TreeWalker`
   (filter: text nodes with non-empty `parentElement` not in `SCRIPT/STYLE/NOSCRIPT/
   TEXTAREA/IFRAME`, skip `contenteditable=true` subtrees) collects text nodes; build
   page text + node/offset map; send ONE `ScanText` message (batched — never per-word).
2. Paint matches via `CSS.highlights.set("ml-saved"|"ml-due", Highlight)` using `Range`s.
   Keep ranges in a module-level registry: `Range → {cardId, state}`.
3. `MutationObserver` on `document`, debounce 500 ms: before repainting, drop ranges
   whose `startContainer.isConnected === false`; re-scan only if text actually changed
   (cheap hash of visible text). Repaint = recompute + full `CSS.highlights` replace.
4. Caps: skip frame text > 150,000 chars (matching popup state); cap total Highlight
   ranges at 5,000 per frame (drop beyond, log count once).

### Click detection (zero DOM listeners on spans — never wrap text)

1. One `click` listener on `document` (capture phase). Compute point via
   `caretPositionFromPoint` with `caretRangeFromPoint` fallback.
2. Hit-test the point against registered ranges (compare offsets). No hit → do nothing.
3. **Interactive-element guard:** if the clicked range overlaps an element matching
   `a[href], button, input, select, textarea, [contenteditable]`, do NOT intercept and
   do NOT open the popover — the host wins. (Selection flow still works there.)
4. `preventDefault()` + `stopPropagation()` only when we open the popover.

### Popover (Svelte 5, Shadow DOM, glass tokens)

Two modes:

- **Translate pill:** on text selection, floating pill at 24 px offset from
  `Range.getBoundingClientRect()`; click → translation card: lemma + pos selector,
  sense list with checkboxes, captured sentence, provider footer, "Save" button.
- **Card view / review:** on clicking a highlighted word: lemma, pos, translations,
  context sentence, source link, and (if state ≠ New) review row with
  **Again / Good / Easy** buttons showing the next interval preview in monospace
  (computed by `ReviewCardService` previews, not client-side guessing); a delete
  (forget word) button with inline confirm.

Requirements: glass tokens per context § 9; a11y per context § 10 (Esc, focus trap,
focus return, `role="dialog"`, `aria-label`); no WebGL; popover never renders while
the page is in fullscreen on another element you don't own (hide on
`fullscreenchange`); reposition on scroll/resize with rAF, close if the anchor range
became disconnected.

**Tests:** `highlights.spec.ts` (range registry, invalidation on disconnected nodes,
cap enforcement) in a jsdom/happy-dom environment; popover behavior is verified by the
manual acceptance script instead of component tests.

Commit: `feat(content): zero-mutation scanning, highlight painting, glass popover with inline review`.

## 9. Milestone 7 — AnkiConnect one-way push

**Files:** `src/adapters/anki/anki-connect-adapter.ts` (+ `AnkiGatewayPort` impl).

Requirements:

1. All calls from the background to `http://127.0.0.1:8765` with body
   `{action, version: 6, params}`. Actions: `version`, `deckNames` (validation only),
   `findNotes`, `notesInfo`, `canAddNotes`, `addNotes`, `updateNoteFields` (v3+).
2. Note model: note type `WordhordBasic` with fields `Front`, `Back`,
   `ContextSentence`, `SourceURL`, `PartOfSpeech`. `Front = identity Anki Front` from
   context § 5.1. If the note type does not exist in Anki, surface (never auto-create
   in v1) a settings-state error telling the user to create it, with a copyable
   "createModel" JSON snippet using AnkiConnect's `createModel` action — plus a
   "Copy" button that runs `createModel` for them (explicit button, not automatic).
3. Dedup: local `ankiNoteId` first; else `findNotes(deck, front)` exact-match; if found,
   store the id and do not re-add. On save with existing note: append context sentence
   is a **v3** feature — in v1 just mark deduped.
4. Failure mapping: connection refused → `"down"`; HTTP 403/CORS error → `"cors"`;
   timeout → `"unknown"`. Failed pushes are stored (`ankiNoteId` stays null, card gets
   `pushFailedAt`) and retried opportunistically on the next successful `ping` (on
   popup open and on next save).
5. CORS UX: when status is `"cors"`, options page shows the exact
   `webCorsOriginList` JSON snippet to copy (per the original spec) with a one-click
   copy button and a link to AnkiConnect docs.
6. **No `chrome.alarms`** in this phase — push happens on save + opportunistic retry.

**Tests:** `anki-connect-adapter.spec.ts` (mocked fetch: success; refused → "down";
403 → "cors"; dedup via findNotes; addNote result mapping incl. null-on-error).

Commit: `feat(anki): one-way ankiconnect push with dedup and cors diagnosis`.

## 10. Milestone 8 — Popup + Options page

**Files:** `src/entrypoints/popup/*`, `src/entrypoints/options/*` (Svelte 5 + glass).

Popup (max ~360 px wide): active-profile toggle for current site (hostname pill),
today's due count, saved count, Anki status pill (ok / CORS / down, click → options),
"too large" and "not scanned" states, link to options.

Options page sections:

1. **Language profiles:** create/edit (targetLang + nativeLang selects, BCP-47
   validated), set active.
2. **Translation:** enable builtin Translator toggle; BYOK card — provider presets
   dropdown (OpenAI / DeepSeek / OpenRouter / Custom) that prefills baseUrl, fields for
   base URL, API key (masked, show/hide, never re-rendered unmasked after blur), model,
   "Test connection" button (sends a 1-token request and reports the typed error).
   Requesting the optional host permission happens here with an explanatory sentence.
3. **Anki:** deck name per profile, "Test connection", CORS snippet UX from § 9.5,
   note-type check with copy/create buttons from § 9.2.
4. **Highlights:** enable toggle + color pickers bound to the two `::highlight` rules.
5. **Data:** "Export all data (JSON)" and "Import" (file picker, validated, confirm
   overwrite) — full data export/import ships here because users need it before any
   risky operation; stats/CSV stays in v2.

All settings changes broadcast `SettingsChanged` immediately.

**Tests:** options logic tests (validation, masked-key display state machine) with
component-level Vitest; provider preset mapping table test.

Commit: `feat(ui): popup + options with byok, anki diagnosis, data export/import`.

## 11. Failure modes table (implement every row)

| Dependency absent / fails | Required degraded behavior |
|---|---|
| IndexedDB open fails (private mode, quota) | Popup + options show "storage unavailable" state; scan/highlight disabled; nothing crashes; recommend Firefox-free Chrome normal window in tooltip |
| Page text > 150k chars | Frame skipped; popup shows "page too large — not scanned" |
| `CSS.highlights` unsupported | Feature-detect; fall back to no highlighting but popover selection flow still works; popup shows "highlighting unsupported" |
| Matcher automaton not ready yet | Scan returns empty matches (never blocks page); next `SettingsChanged`/retry repaints |
| BYOK not configured | Pipeline falls to builtin Translator; popover footer says "built-in" |
| BYOK call fails (401/403/429/timeout/parse) | Fall through to builtin → external link; popover shows typed error + provider name; settings "Test connection" reproduces it |
| Builtin `Translator` unavailable | Skip to external-link fallback; footer explains why |
| AnkiConnect down / CORS / note type missing | Save still succeeds locally; card marked push-failed and retried on next ping; popup pill shows status; options show CORS/note-type fix UX |
| SPA mutation storm (chat apps) | Debounced re-scan; if > 3 repaints in 5 s, pause observer for 30 s and show popup hint |
| Popover anchor destroyed | Popover closes itself; no dangling UI |
| Host page has `frame-ancestors`/iframe restrictions | Only affects iframes we cannot inject into; top frame continues; no errors surfaced |

## 12. Acceptance script (manual — include results in your final report)

Run in Chrome (stable) with the extension loaded unpacked:

1. Create profile EN→ES, set active; open a Spanish article: no console errors; popup
   shows profile active.
2. Select "correr" → pill appears within 100 ms → translation card opens (builtin or
   BYOK) → save with one gloss → word paints yellow immediately on the page.
3. Save "bank" as noun and "run" as verb, then `canAddNotes`-verify: Anki shows
   `bank (noun)` Front. Kill Anki, save another word: card saves locally, popup pill
   shows "Anki down", restart Anki, reopen popup → pill ok, card pushed (retry).
4. Reload page: all saved words paint yellow; click one → review card; grade Easy →
   repaints and due-date updates; popup due count drops.
5. Keyboard: Tab into popover, Esc closes, focus returns to page.
6. Open gmail.com (or any heavy SPA): no host-page breakage, no injected spans in DOM
   (verify via DevTools), observer pauses under mutation storm.
7. Options: configure DeepSeek BYOK with a bad key → typed error; good key → success;
   key stays masked. Export data → JSON downloads; import round-trips.
8. `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build` all pass.

**Final DoD** = global DoD (context § 10) + this acceptance script. Report deviations
explicitly. Do not proceed to Phase 2 until the human accepts Phase 1.
