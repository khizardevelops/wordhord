<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# State

Describe how the project works right now. Keep this present-tense and accurate. Include runtime behavior, important components, and data flow here.

## Current State

Phase 1 (Chrome MV3 MVP) is implemented and verified on `phase-1-mvp`; Phase 2 (dashboard,
TTS, stats, data tools) is implemented on `phase-2-dashboard`. The tree builds, typechecks,
lints and passes 207 Vitest tests, a 35-check Phase 1 browser harness (production build in
Chrome for Testing, fake AnkiConnect) and a 25-check dashboard harness. Dev mode is one
command (`bun run dev`) and hot-reloads. Visual judgement (popover placement, wave
animation), a real AnkiConnect, real BYOK keys and speech with installed voices remain
unverified.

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
  `AnkiSyncService` (push, dedup, retry, status).
- **Adapters**: Dexie v1 schema with a **unique** `[languageProfileId+lemma+pos]` index
  and `fsrs.due` index; profile repo; `chrome.storage.local` settings; builtin Translator;
  OpenAI-compatible BYOK translator; translator pipeline with BYOK → builtin fallback;
  AnkiConnect client with down/cors diagnosis via an opaque no-cors probe.
- **Entrypoints**: `background.ts` is the single composition root (owning the matcher with
  a debounced atomic rebuild and the message router), `content/` (TreeWalker scan, CSS
  Custom Highlight painting, caret hit-testing, Shadow DOM Svelte popover with inline
  review and speech), `popup/`, `options/` (profiles, translation/speech BYOK, Anki,
  highlights, JSON export/import), and `dashboard/`.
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
- **Manifest**: permissions `storage`, `activeTab`; `host_permissions`
  `http://127.0.0.1:8765/*`; `optional_host_permissions` `https://*/*`; content script
  `all_frames: true`, `run_at: document_idle`. No `offscreen`, `alarms` or `wasm-unsafe-eval`.

## Missing Or Partial

- Layout/positioning, focus behaviour and the wave animation are only asserted through the
  DOM, never judged visually; a real Anki install, real BYOK keys and real TTS voices have
  not been exercised.
- Phase 3+ work (Firefox, two-way sync, `.apkg`, offline translation) is out of scope.
- `docs/BROWSER_DIFFERENCES.md` and `docs/LICENSES.md` do not exist yet (Phases 3 and 4).

## Invariants

- `src/core/**` never imports `chrome`, `wxt`, `dexie`, `svelte`, `adapters/*` or
  `entrypoints/*`; `src/core/architecture.spec.ts` enforces this.
- Only the background writes IndexedDB and only the background performs network I/O.
- Background-only BYOK keys live in `chrome.storage.local`; never `storage.sync`.
- Page rendering never mutates host DOM: highlights are `CSS.highlights` ranges only.
- Card identity uniqueness is enforced by the database, not by callers.

<!-- End-to-end flow belongs in pipeline.md, not here. -->
