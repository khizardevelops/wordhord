<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Decisions

Record settled decisions and the reasoning behind them.

## Active Decisions

- **Branches follow the phase pack**: `main` holds the prompt pack baseline; each phase
  gets its own branch (`phase-1-mvp`), with one commit per milestone for bisecting.
- **bun is the only package manager**; `bun.lock` is the only lockfile.
- **TypeScript pinned to 6.0.3**, not 7.x: typescript-eslint 8.74 refuses to load TS 7,
  which would disable linting entirely. Revisit when typescript-eslint supports TS 7.
- **ts-fsrs classic API** (`fsrs()`, `repeat`, `next`) rather than the newer
  `DefaultScheduler`: it maps 1:1 onto the spec's persisted FSRS fields
  (`due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state`).
  The library marks it deprecated; migrating later is a `cardState.ts`-local change.
- **Card identity index is unique in Dexie** (`&[languageProfileId+lemma+pos]`). The spec's
  schema string omitted the `&`, but uniqueness is the stated requirement, and the DB is
  the right place to enforce it.
- **`ankiPushFailedAt` added to `VocabCard`** as an optional field. § 5.1 lists no such
  field but § 9.4 requires storing failed pushes; the optional field satisfies both.
- **Shadow DOM is created manually** (`host.attachShadow`) instead of
  `createShadowRootUi`. The Tailwind v4 theme is imported with `?inline` and injected as a
  `<style>`, which is deterministic in content scripts and testable in jsdom.
- **Message protocol extended additively** beyond the phase-1 table for surfaces the UI
  physically needs: `DeleteCard`, `GetStats`, `GetProfiles`, `PutProfile`, `DeleteProfile`,
  `SetActiveProfile`, `CreateAnkiNoteModel`, `ExportData`, `ImportData`,
  `TestByokTranslation`, `ReportScanStatus`, `GetScanStatus`. No existing message changed
  shape; `ScanMatch` gained `due`, `ScanStatus` gained `not-scanned`.
- **Options-page tests target extracted logic** (`settings-logic.ts`) rather than mounting
  the page. The overlay *is* component-tested in jsdom.
- **Settings open in a full tab**: WXT hardcodes `open_in_tab: false`, so
  `build:manifestGenerated` patches it.
- **Dev browser is Chrome for Testing driven over CDP** (`wxt.dev-runner.ts`). Branded
  Chrome 137+ ignores `--load-extension`, and WXT refuses to auto-open under WSL. The
  runner spawns the bundled binary with `--enable-unsafe-extension-debugging` and calls
  `Extensions.loadUnpacked`; WXT's dev websocket still owns HMR. Falls back to WXT's
  runner when `.cache/browsers` is absent.
- **The built-in translator is bounded at 10 s.** `Translator.create()` can hang forever
  while a model cannot be installed; without a deadline the popover never leaves
  "translating…" and the external-link fallback is unreachable.
- **Browser verification is a CDP harness, not Playwright** (`.cache/e2e.mjs`, gitignored).
  It needs no new dependency: Node's fetch + WebSocket speak CDP, and a local HTTP server
  impersonates AnkiConnect. The dashboard has its own harness
  (`.cache/e2e-dashboard.mjs`).
- **Phase 2 lands as one commit, not six.** Protocol, settings, background and the test
  doubles carry changes for every milestone at once; splitting them without interactive
  partial staging would produce commits that do not compile. Reported as a deviation.
- **The dashboard never touches Dexie.** Views call messages (`ListCards`, `UpdateCard`,
  `DeleteCards`, `ListReviewLogs`, `EraseAllData`) and the background keeps ownership of
  writes, matching the driving-adapter rule.
- **Dashboard logic is pure and unit-tested** (`review-session`, `collection-logic`,
  `stats/aggregate`, `data/import-export`); Svelte components stay thin. Virtualisation is
  hand-rolled fixed-row windowing (no dependency); charts are inline SVG.
- **`SpeechSynthesisTts` is a marker provider.** Availability must be decided in the page
  that owns `speechSynthesis`; the background only decides *which* provider answers and
  returns `provider: 'builtin'` for the page to speak.
- **Import/export redaction lives in the dashboard.** The file carries settings with every
  `apiKey` blanked and `redacted: true`; importing restores non-secret settings and keeps
  the local keys.
- **Anki `mod` is the review timestamp.** AnkiConnect's `cardsInfo` does not expose a
  timestamped `due` for review cards, so `mod` (Unix seconds) is the newest-review proxy
  and due is reconstructed as `mod + interval * 86400`; both are documented approximations.
- **Conflict ties go to Anki.** Latest review timestamp wins FSRS state; equal timestamps
  prefer the Anki side. Content merges LWW by `updatedAt`, also preferring Anki on a tie.
- **No fabricated Anki reviews.** Wordhord review grades only update note fields unless the
  profile explicitly enables `adoptSchedule`, which is the sole path that calls
  `setSpecificValueOfCard`.
- **`origin` is required on `VocabCard`** (`web | anki | import`) so pulled and imported
  cards are distinguishable; the Dexie repository normalizes legacy rows to `import`.
- **Sync runs on `chrome.alarms`**, 5 min while a content script reported activity in the
  last 10 min and 30 min otherwise. Failed polls are caught and reported, never unhandled.
- **Presets carry no model ids.** `llama-3.3-70b-versatile` was rejected with
  `model_not_found` on the user's Groq account and the replacement guesses were equally
  unverifiable, so hardcoded lists were removed outright: the model suggestions are exactly
  the provider's `GET /models` answer for the user's key. A spec asserts presets contain
  only `id`, `label` and `baseUrl`, so a fabricated list cannot creep back in. The live
  Groq answer (4 chat models) and a real translation through `allam-2-7b` were verified.
- **`.apkg` is built in the dashboard page, not the worker.** It needs a 688 kB SQLite wasm
  module; keeping it out of the service worker and off the initial page load means the
  bundle grows only when a package is requested. The extension CSP therefore allows
  `'wasm-unsafe-eval'` (WebAssembly only, no string-to-JS eval).
- **Package ids are deterministic and `guid` is the card id**, so Anki's GUID-based import
  updates the same notes instead of duplicating them on re-export. Note ids are
  `exportSeconds * 1000 + index`, distinct from real Anki ids.
- **Anki's `crt` is written as the 0 sentinel** instead of a guessed collection-creation
  day. With `crt === 0` Anki treats a card's due value as an absolute timestamp, so due
  dates are written as `unixSeconds - 1e9` and the schedule survives without decoding
  `crt`. The deck record keeps its full `Parent::Child` name because Anki rebuilds the
  hierarchy from it.
- **Firefox is a first-class target, not a fork.** Both browsers run the same modules; the
  only browser-shaped pieces are one accessor (`extensionApi()` in `shared/browser.ts`),
  one download helper (Firefox only honours `<a download>` on attached anchors) and the
  existence of an event page instead of a worker. `webextension-polyfill` was not added:
  both engines already return promises for the APIs used, and the guard spec
  (`src/cross-browser.spec.ts`) enforces the boundary instead.
- **Speech offers OpenAI and Custom only** (`BYOK_TTS_PRESETS`). The other presets are chat
  models with no `/audio/speech` endpoint, so offering them only produced a predictable
  "unsupported" error. Speech has its own model defaults (`gpt-4o-mini-tts`, `tts-1`,
  `tts-1-hd`) because chat catalogue answers say nothing about speech support.
- **Options page favours guidance over a bare form**: sticky section nav, one-line
  descriptions, a current-provider summary, show/hide for the key draft, and inline delete
  confirmation instead of a blocking `window.confirm`.
- **Settings are dropdown-first**: languages come from `options/language-options.ts`, decks
  from the Anki status response, providers from the preset list, and models from a
  `<datalist>` holding only what the provider's `/models` returned (plus the current value
  so it can be corrected). Free typing stays possible (BCP-47 tags and model ids are open-ended),
  so `<datalist>` is used rather than a closed `<select>`.
- **No copyleft data or code enters the extension.** See memo
  `docs/OFFLINE_TRANSLATION_DECISION.md`: Wiktionary/Kaikki data (CC BY-SA 4.0) ships as
  **separate, downloadable pack files** published under the same license (ShareAlike is
  satisfied by the pack, not by the app), FreeDict was rejected for GPL-2.0-or-later, and
  Yomitan's deinflection tables must not be copied (Yomitan is GPL-3.0) — our own rule
  tables are written from grammar. The Bergamot engine/models are MPL-2.0.
- **Translation is word-level by design.** The card stores lemma + POS + senses + example,
  so a dictionary is the right offline primitive; NMT is reserved for a future
  sentence/phrase mode. This is why the memo ranks the per-pair dictionary above on-device
  NMT even though both are feasible.
- **Provider model lists are fetched in the background** (`ListProviderModels` →
  `adapters/translation/provider-models.ts` → `GET {baseUrl}/models`). Only the background
  performs network I/O; the options page requests the origin permission first and shows a
  "Loaded N models" status. Presets show the base URL read-only; only Custom exposes it.

## Rejected Options

- shadcn-svelte CLI: its init assumes a standalone SvelteKit layout and rewrites the global
  stylesheet; the hand-written glass components keep the bundle small and the Shadow DOM
  story simple. Native `<select>`/checkbox keep a11y correct without extra deps.
- Rust/Wasm matcher and scheduler: banned by the spec; the port stays swappable.
- `chrome.storage.sync` for settings: would replicate BYOK keys to Google.

## Revisit Later

- Whether the single-column `fsrs.due` index is enough once multiple profiles have
  thousands of cards (due query currently filters by profile after the index scan).
- Whether to adopt ts-fsrs' `DefaultScheduler` API once its types stabilise.
