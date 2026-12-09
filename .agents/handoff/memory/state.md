<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# State

Describe how the project works right now. Keep this present-tense and accurate. Include runtime behavior, important components, and data flow here.

## Current State

Work sits on stacked local branches: `ui-glass-foundation` ("Glass on Solid" redesign,
committed as `9f2a95a`), `phase-3-sync-checks` (docs + stateful sync harness, `67af150`),
`fix/model-picker` (real model `<select>`s, `3d67045`), `feat/multiword-selection`
(phrase selection + settings modifier), `phase-4-builtin-honesty` (Phase 4 Stage 1,
Solution C, committed `c00f59a`), `phase-4-lexicon-pipeline` (Phase 4 Stage 2, committed
`4fb4cd2`) and `phase-4-offline-packs` (Phase 4 Stage 3, committed `ccdcfd2`; `main` is
fast-forwarded to it). All branches are pushed to the now-public
`khizardevelops/wordhord` repository, and the `packs-v1` GitHub Release carries the live
pack catalogue and `es-en` asset. The project license is **AGPL-3.0-only**
(`LICENSE`, `package.json`, `README.md`, `docs/LICENSES.md`). The content-script popover gets
its tokens from a `.wh-theme` wrapper inside its Shadow DOM, because `:root`/`html`
selectors cannot match there. Current verification is 339 Vitest specs (35 files), both
builds, a 44-check Phase 1 harness, a 35-check dashboard harness and a 13-check sync
harness.

Stage 2 ships `packs/es-en.json.gz` (schema 1, 647,090 B gzip): 22,813 Spanish
headwords / 22,692 NFC-lowercased lemmas, 27,651 POS/sense groups, 33,825 English
glosses and 4,667 Spanish examples. It is built reproducibly by
`scripts/build-lexicon.ts` from the 103,226,090 B Kaikki Spanish extract, with source and
pack SHA-256s pinned in `packs/es-en.meta.json` and `packs/NOTICE`. Packs are data under
CC BY-SA 4.0; the code is AGPL-3.0-only.

Stage 3 ships the download path: `src/core/lexicon/manifest.ts` parses the schema-1
catalogue, `download.ts` streams the gzip while checking length, SHA-256 and pack schema
and maps cancel/quota/storage failures, `pack-store.ts` defines the port and
`adapters/lexicon/indexeddb-pack-store.ts` keeps versioned blobs in the dedicated
`wordhord-lexicon` database with an atomic pointer flip. Settings → Translation shows the
"Discovery data" card (install/update/cancel/remove/install-from-file, progress, errors).
`release.ts` targets the live `packs-v1` release and `wxt.config.ts` grants the GitHub
asset hosts. The published asset was fetched end to end: 647,090 B with the catalogue's
`f2e2…0e8b` SHA-256.

Phase 1 (Chrome MV3 MVP) is implemented and verified on `phase-1-mvp`; Phase 2 (dashboard,
TTS, stats, data tools) on `phase-2-dashboard`; Phase 3 Part A (two-way Anki sync) merged
into `main` as `5789bc1`. Phase 3 Part B (`.apkg` export) is implemented on
`phase-3-apkg` (commit `b2dca8a`) and Phase 3 Part C (Firefox parity) on `phase-3-firefox`.
The tree typechecks, lints, passes 339 Vitest tests and builds for both browsers. The Phase 1 browser harness (44 checks) and the dashboard harness
(35 checks, now including a `.apkg` round trip) pass. Dev mode is one command
(`bun run dev`) and hot-reloads. Visual judgement (popover placement, wave animation,
options/sync UI), a real AnkiConnect, real BYOK keys, an Anki import of the exported
package and speech with installed voices remain unverified.

## Implemented

- **Hexagon core** (`src/core`): `VocabCard`, `LanguageProfile`, `ReviewLog`, `Sense`,
  `ExportBlob`, settings types; identity = `(languageProfileId, lemma, pos)`; FSRS state
  machine with the 6-day graduation boundary in `domain/cardState.ts` (the only file that
  imports `ts-fsrs`).
- **Matcher** (`core/matching`): hand-rolled Aho-Corasick, flat transition map for
  scanning, iterative failure-link build, NFC + `toLowerCase` normalization with grapheme
  cluster offset mapping, Unicode word boundaries.
- **Application services** (`core/application`): `ScanPageService` (150k-char valve,
  homograph resolution), `TranslateService` + `SaveCardService` (identity dedup by
  appending surface forms), `ReviewCardService` (previews, review, delete, stats),
  `AnkiSyncService` (one-way push plus `syncProfile`), `TtsService`, `LibraryService`.
- **Two-way Anki sync** (`adapters/anki/sync-engine.ts` + `core/domain/anki-sync.ts`):
  Front is the identity (`lemma (pos)` with escaping); pull links or creates cards, adopts
  newer Anki FSRS state, merges content LWW by `updatedAt`, tags pulled notes `wordhord`;
  orphaned note ids are cleared and left local-only; local-only cards are pushed with
  `addNotes` and stored by note id; review grades push note fields only, with optional
  `adoptSchedule` calling `setSpecificValueOfCard`. Conflict rule: latest review timestamp
  wins FSRS state, ties go to Anki. AnkiConnect `mod` is the review-time proxy; due is
  reconstructed from `mod + interval`.
- **Adapters**: Dexie v1 schema with a **unique** `[languageProfileId+lemma+pos]` index
  and `fsrs.due` index; profile repo; `chrome.storage.local` settings; builtin Translator;
  OpenAI-compatible BYOK translator; translator pipeline with BYOK → builtin fallback;
  AnkiConnect client with down/cors diagnosis via an opaque no-cors probe.
- **Entrypoints**: `background.ts` is the single composition root (owning the matcher with
  a debounced atomic rebuild, the message router, and adaptive `chrome.alarms` Anki polls
  every 5 min while reading / 30 min otherwise), `content/` (TreeWalker scan, CSS Custom
  Highlight painting, caret hit-testing, Shadow DOM Svelte popover with inline review and
  speech), `popup/`, `options/` (profiles, translation/speech BYOK, Anki + two-way sync,
  highlights, JSON export/import, sticky section nav), and `dashboard/`.
- **Every dropdown is the themed `SelectMenu` listbox** (trigger + opaque popover, keyboard
  arrows/Home/End/Enter/Escape, click-outside, check mark, above-trigger mode for the
  content popover). No native `<select>` remains in settings, dashboard or the in-page
  overlay; language/deck suggestions still use `<datalist>` inputs. In the same pass the
  missing `setBusy` helper was restored in `Options.svelte` (Load models, Test connection
  and Anki sync had been throwing at runtime).
- **Options UX is dropdown-first**: provider, language and deck fields are selects or
  `<datalist>` suggestions (languages from `options/language-options.ts`, decks from the
  Anki status response). Presets carry no model ids at all: the model field offers only the
  provider's own `GET {baseUrl}/models` answer, fetched in the background
  (`ListProviderModels`, `adapters/translation/provider-models.ts`) with the user's key,
  filtered to chat models. The answer fills the shared `ModelPicker` component (no typed
  ids). It fetches the list first and only then renders a select; before that it shows a
  loading strip, or an inline error/“Fetch models” action, so an empty select is never
  shown. It refreshes quietly on page load and after a save when the origin permission
  already exists, and through the Fetch button otherwise; a saved id is kept in the list
  after a refresh if the provider stopped returning it, and the first listed model is
  selected when the current one is absent. Speech uses the same picker for preset providers
  (static audio-model list) and a typed id only for custom TTS endpoints, which publish no
  catalogue. The Groq catalogue was verified against the user's real key: `allam-2-7b`,
  `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` are the chat models, and a
  real translation through `allam-2-7b` returned parsed senses. Presets hide the base URL
  behind a read-only endpoint row; only Custom exposes name
  and URL inputs. Speech offers OpenAI and Custom (`BYOK_TTS_PRESETS`), uses its own
  audio-model defaults on preset change, and shows/hides the key draft.
- **Dashboard** (`src/entrypoints/dashboard`): full-tab Svelte app with Review /
  Collection / Statistics / Data tabs; pure, unit-tested logic in `review-session.ts`,
  `collection-logic.ts`, `stats/aggregate.ts`, `data/import-export.ts`; the UI only talks
  to the background over messages (no Dexie access). Collection rows are virtualised by
  fixed-height windowing; charts are hand-rolled SVG.
- **Design system** (`src/ui/components`): GlassCard (resting/hero/floating), HairlineButton,
  StatusPill, StateBadge styling via StatusPill, StatTile, EmptyState, GlassInput,
  GlassSelect, SelectMenu, ModelPicker, ConfirmDialog, GlassPopover, Modal (focus trap/Esc/backdrop), KvRow,
  SettingRow, PickCard, PosChip, Snippet, Dropzone, ToggleSwitch, ThemeToggle, ToastHost.
  `src/ui/theme.ts` applies `data-theme` to `<html>` from `localStorage("wh-theme")` or the
  OS preference; `src/ui/theme.css` is the only token source (Inter + JetBrains Mono are
  bundled WOFF2 under `public/fonts`). `src/ui/toast.svelte.ts` is the shared toast store.
  `src/ui/speak.ts` plays BYOK base64 audio or speaks with the browser voice.
- **TTS**: `TtsService` (BYOK → built-in, session LRU, max 24) behind `TtsPort`;
  `SpeechSynthesisTts` is a marker provider (the page owns the engine) and
  `ByokOpenAiTts` posts to `/audio/speech` (404 → `tts-unsupported`).
- **Manifest**: permissions `storage`, `activeTab`, `alarms`; `host_permissions`
  `http://127.0.0.1:8765/*` plus the GitHub release/asset hosts; `optional_host_permissions`
  `https://*/*`; content script
  `all_frames: true`, `run_at: document_idle`. No `offscreen`. The extension CSP adds
  `'wasm-unsafe-eval'` so the dashboard's on-demand `.apkg` export can start sql.js.
- **Two build targets**: `bun run build:chrome` (alias `build`) and `bun run build:firefox`
  emit the same feature set; Firefox gets an event-page background (`background.scripts`)
  instead of a service worker. `bun run zip:firefox` produces the AMO archive. Every module
  reaches the extension API through `extensionApi()` (`src/shared/browser.ts`), and
  `src/cross-browser.spec.ts` fails the build if a module pokes `chrome.*` directly or uses
  a Chromium-only API. Differences and open manual checks live in
  `docs/BROWSER_DIFFERENCES.md`.
- **BYOK presets**: OpenAI, DeepSeek, Groq (`https://api.groq.com/openai/v1`), OpenRouter,
  Custom — each with only an id, label and base URL. Speech uses a filtered preset list
  (`BYOK_TTS_PRESETS`) that keeps OpenAI and Custom.
- **Collection sync badge** derived from `ankiNoteId` / `ankiPushFailedAt` /
  `ankiSyncStatus`: synced, pending push, pull pending, conflict.
- **`.apkg` export** (`adapters/anki/apkg-{builder,schema,schema-types,notetype,format}.ts`):
  builds a schema-11 `collection.anki2` with `sql.js` and zips it with `jszip` plus an
  empty `media` entry. Anki's `crt` is left 0 so due dates are written as
  `unix_seconds - 1e9` (an absolute timestamp Anki understands); note ids are
  `exportSeconds * 1000 + index`, and `guid` is the card id, so Anki's GUID-based
  import updates notes instead of duplicating them. `csum` is SHA-1 via `crypto.subtle`
  (works in pages and workers). Cards keep their schedule (`crt`-independent due, interval,
  reps, lapses, queue); cards without translations are skipped. Built in the dashboard
  page on demand, so the 688 kB wasm asset is only fetched when asked for.
- **Built-in translator honesty** (`entrypoints/options/builtin-translator.ts`): reads
  `Translator.availability()` into `unsupported` / `unavailable` / `downloadable` /
  `downloading` / `available`; Settings → Translation shows a status pill, an explicit
  download-consent message, a real `downloadprogress` bar (MB + percent) and Cancel; a
  missing/unsupported API links to the offline dictionary section. `ChromeBuiltinTranslator`
  now refuses `downloadable` and `downloading` with a typed error, so a page lookup never
  silently starts a model download. 16 new specs; the browser harness is 44/44.
- **Offline pack download (Stage 3)**: `manifest.ts` validates the catalogue (schema, pair,
  safe file name, byte count, SHA-256, absolute mirror URLs); `download.ts` fetches the
  manifest and pack with a 64 MB ceiling, streams progress, enforces length + SHA-256 +
  pack schema/pair, and classifies failures as `network/http/integrity/schema/quota/
  cancelled/storage/manifest/file`; `installPackFromBytes` covers local files. The
  `LexiconPackStore` port is implemented by `IndexedDbLexiconPackStore` (database
  `wordhord-lexicon`, `packs` pointer + `blobs` by `pair`, index `byPair`), writing the
  versioned blob and pointer in one transaction and deleting the previous version. Settings
  → Translation → Discovery data shows pack metadata, update availability, progress,
  cancel, remove and file install. `build:lexicon` now upserts `packs/manifest.json`.
  `wxt.config.ts` adds `https://github.com/*`, `objects.githubusercontent.com` and
  `release-assets.githubusercontent.com` to `host_permissions`.

## Phrase selection (`feat/multiword-selection`)

- `ExtensionSettings.selectionModifierKey` (default `Alt`) is edited in Settings →
  Translation → Page selection.
- Holding that key while selecting text keeps the whole trimmed selection (Firefox
  multi-range selections joined with spaces) as one token, opens the Translate popover
  directly and sets part of speech `phrase` for saving. It bypasses single-word snapping.
- A single-word selection without the modifier asks the background `MatchPhrases` for the
  longest saved 2–4 word card around it (n-gram candidates stop at sentence punctuation);
  a hit expands the anchor range to the whole phrase and opens that card, otherwise the
  normal translate pill appears.
- A plain click on an unhighlighted word looks up the same phrase candidates, then falls
  back to a translate pill for the word. Links/buttons, modifiers, existing selections and
  open overlays are left alone.
- `rescan` now queues a pass when one is already in flight, rechecks site/profile/highlight
  settings after the async scan, and lets settings-driven (`force`) passes bypass the
  30-second mutation-storm pause. This fixed a real site-toggle bug where a paused page kept
  its highlights.

## Missing Or Partial

- Layout/positioning, focus behaviour and the wave animation are only asserted through the
  DOM, never judged visually; a real Anki install, real BYOK keys and real TTS voices have
  not been exercised.
- Phase 3 Part B's package has never been imported into a real Anki; the dashboard harness
  only proves it opens as SQLite with the expected rows. The Firefox build has never been
  loaded in Firefox. Part A now has browser coverage against a stateful fake AnkiConnect
  (`.cache/e2e-sync.mjs`, 13 checks), but not against a real Anki install.
- Anki review history is not pulled (only latest state); Anki card `due` is approximated
  as `mod + interval` because AnkiConnect exposes no timestamped due for review cards.
- Phrase selection has browser coverage for the modifier gesture, click-to-look-up and
  saved-phrase expansion, but not for Firefox multi-range selection or non-Latin scripts.
- The settings UX has no browser-level check of its own: "Load models" against a real
  provider, the Groq model list for the user's account, deck suggestions from a live Anki
  and the narrow/wide layouts are verified only by the options page loading without errors.
- The pack download path was verified with Bun against the real `packs-v1` release, but the
  Settings card has not been clicked through in Chrome or Firefox: install/update/cancel,
  the permission prompt, quota failure and file install still need a real-browser check.
- Offline pack lookup is not wired into translation yet; the card only installs the data.
  Stage 4 adds the lookup tier, deinflection and the `preferOffline` switch.
- The `.apkg` carries cards and their schedule, not the review log: Anki derives intervals
  from the card rows on import, so per-review history stays in Wordhord's JSON export.

## Invariants

- `src/core/**` never imports `chrome`, `wxt`, `dexie`, `svelte`, `adapters/*` or
  `entrypoints/*`; `src/core/architecture.spec.ts` enforces this.
- Only the background writes the vocabulary Dexie database and performs provider/Anki
  network I/O. The options page owns the separate `wordhord-lexicon` pack database and
  fetches only the public `packs-v1` catalogue/assets.
- Background-only BYOK keys live in `chrome.storage.local`; never `storage.sync`.
- Page rendering never mutates host DOM: highlights are `CSS.highlights` ranges only.
- Card identity uniqueness is enforced by the database, not by callers.

<!-- End-to-end flow belongs in pipeline.md, not here. -->
