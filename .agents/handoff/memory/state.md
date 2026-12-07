<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# State

Describe how the project works right now. Keep this present-tense and accurate. Include runtime behavior, important components, and data flow here.

## Current State

Phases 1–3 are merged into `main` (`e912554`): Chrome MV3 MVP, the dashboard (TTS, stats,
import/export), two-way Anki sync, `.apkg` export and Firefox MV3 parity. The tree
typechecks, lints, passes 256 Vitest tests and builds for both browsers; the Phase 1
browser harness (35 checks) and the dashboard harness (31 checks, including a `.apkg`
round trip) pass. Dev mode is one command (`bun run dev`) and hot-reloads.

Phase 4 (offline translation) is at the **Part A stop gate**: the research memo
`docs/OFFLINE_TRANSLATION_DECISION.md` on branch `phase-4-offline-translation` proposes
three workstreams — C (honest builtin `Translator`), B (opt-in per-pair dictionary +
sentence pack, measured at 0.7 MB for es→en) and A (Bergamot wasm NMT, ~34 MB per
direction, deferred). No Part B code exists. **Nothing offline ships yet**: translation
is still BYOK → Chrome builtin → external link.

Still unverified by a human: visual judgement (popover placement, wave animation,
options/sync UI), a real AnkiConnect round-trip including importing an exported `.apkg`,
real BYOK/Groq calls on this machine, Firefox loaded via `about:debugging`, and speech
with installed voices.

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
- **Options UX is dropdown-first**: provider, language and deck fields are selects or
  `<datalist>` suggestions (languages from `options/language-options.ts`, decks from the
  Anki status response). Presets carry no model ids at all: the model field offers only the
  provider's own `GET {baseUrl}/models` answer, fetched in the background
  (`ListProviderModels`, `adapters/translation/provider-models.ts`) with the user's key,
  filtered to chat models. The list is refreshed without prompting on page load and after a
  save when the origin permission already exists, and through the Load models / Refresh
  button otherwise; the first listed model is selected when the current one is not in the
  list. The Groq catalogue was verified against the user's real key: `allam-2-7b`,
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
- **Design system** (`src/ui/components`): GlassCard, HairlineButton, StatusPill, StatTile,
  EmptyState, GlassInput, GlassSelect, ConfirmDialog, GlassPopover. `src/ui/speak.ts`
  plays BYOK base64 audio or speaks with the browser voice.
- **TTS**: `TtsService` (BYOK → built-in, session LRU, max 24) behind `TtsPort`;
  `SpeechSynthesisTts` is a marker provider (the page owns the engine) and
  `ByokOpenAiTts` posts to `/audio/speech` (404 → `tts-unsupported`).
- **Manifest**: permissions `storage`, `activeTab`, `alarms`; `host_permissions`
  `http://127.0.0.1:8765/*`; `optional_host_permissions` `https://*/*`; content script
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

## Missing Or Partial

- Layout/positioning, focus behaviour and the wave animation are only asserted through the
  DOM, never judged visually; a real Anki install, real BYOK keys and real TTS voices have
  not been exercised.
- Phase 3 Part B's package has never been imported into a real Anki; the dashboard harness
  only proves it opens as SQLite with the expected rows. The Firefox build has never been
  loaded in Firefox, and Part A's sync paths have unit specs but no browser coverage.
- Anki review history is not pulled (only latest state); Anki card `due` is approximated
  as `mod + interval` because AnkiConnect exposes no timestamped due for review cards.
- The settings UX has no browser-level check of its own: "Load models" against a real
  provider, the Groq model list for the user's account, deck suggestions from a live Anki
  and the narrow/wide layouts are verified only by the options page loading without errors.
- `docs/BROWSER_DIFFERENCES.md` and `docs/LICENSES.md` do not exist yet (Phases 3 C and 4).
- The `.apkg` carries cards and their schedule, not the review log: Anki derives intervals
  from the card rows on import, so per-review history stays in Wordhord's JSON export.

## Invariants

- `src/core/**` never imports `chrome`, `wxt`, `dexie`, `svelte`, `adapters/*` or
  `entrypoints/*`; `src/core/architecture.spec.ts` enforces this.
- Only the background writes IndexedDB and only the background performs network I/O.
- Background-only BYOK keys live in `chrome.storage.local`; never `storage.sync`.
- Page rendering never mutates host DOM: highlights are `CSS.highlights` ranges only.
- Card identity uniqueness is enforced by the database, not by callers.

<!-- End-to-end flow belongs in pipeline.md, not here. -->
