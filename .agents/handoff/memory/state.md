<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# State

Describe how the project works right now. Keep this present-tense and accurate. Include runtime behavior, important components, and data flow here.

## Current State

Phase 1 (Chrome MV3 MVP) is implemented on branch `phase-1-mvp`, committed per milestone.
It builds, typechecks, lints and passes 145 Vitest tests. It has **not** yet been loaded
unpacked in a browser by a human, so the manual acceptance script is still outstanding.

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
  review), `popup/`, `options/` (profiles, BYOK, Anki, highlights, JSON export/import).
- **Manifest**: permissions `storage`, `activeTab`; `host_permissions`
  `http://127.0.0.1:8765/*`; `optional_host_permissions` `https://*/*`; content script
  `all_frames: true`, `run_at: document_idle`. No `offscreen`, `alarms` or `wasm-unsafe-eval`.

## Missing Or Partial

- Manual acceptance script (Phase 1 § 12) not run: no human-loaded unpacked extension yet.
  Automated loading is blocked — branded Chrome 158 rejects `--load-extension`.
- Phase 2+ work (dashboard, two-way sync, `.apkg`, offline translation) is out of scope.
- `docs/BROWSER_DIFFERENCES.md` and `docs/LICENSES.md` do not exist yet (Phases 3 and 4).

## Invariants

- `src/core/**` never imports `chrome`, `wxt`, `dexie`, `svelte`, `adapters/*` or
  `entrypoints/*`; `src/core/architecture.spec.ts` enforces this.
- Only the background writes IndexedDB and only the background performs network I/O.
- Background-only BYOK keys live in `chrome.storage.local`; never `storage.sync`.
- Page rendering never mutates host DOM: highlights are `CSS.highlights` ranges only.
- Card identity uniqueness is enforced by the database, not by callers.

<!-- End-to-end flow belongs in pipeline.md, not here. -->
