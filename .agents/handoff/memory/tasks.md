<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

1. Stage 4 — offline lookup on `phase-4-offline-packs`: wire the installed pack into the
   translation fallback ahead of BYOK when `lexicon.preferOffline` is on, add the
   Yomitan-adapted deinflection tier, and expose the preference in Settings. Keep the
   network/provider path intact when no pack is installed.
2. Human acceptance in real Chrome/Firefox: install/update/cancel/remove the `es-en` pack
   from Discovery data, confirm the permission prompt and IndexedDB row, then check
   theme toggle persistence, popup and in-page popover in both themes, Settings panels at
   narrow widths, and the phrase selection modifier with a real mouse/trackpad.
3. Real-Anki acceptance for Phase 3: import
   `.cache/dash-profile/exported.apkg` (produced by `node .cache/e2e-dashboard.mjs`) into a
   real Anki, confirm 2 cards land in `LanguageImmersion::es`, grade one, then re-export and
   re-import to prove the stable note ids update instead of duplicating.
4. Settings sanity: live Groq `/models` is verified (5 models); still confirm Test
   connection and deck suggestions against a running AnkiConnect.

## Next

- Extract the dashboard's inline Heatmap, BarChart and GradeButton markup into
  `src/ui/components` if the design system gets more surfaces (works inline today).
- Consider extracting the duplicated `send()` client from `content/messaging.ts` into
  `src/shared/` now that the dashboard and options also import it.
- Human checks for Phase 1/2 that automation cannot judge: popover placement at scroll
  edges, focus return, installed voices.

## Done

- Phase 4 Stage 3 on `phase-4-offline-packs` (`ccdcfd2`): schema-1 catalogue parser, live
  `packs-v1` release URL, streaming download with length/SHA-256/schema checks and typed
  network/http/integrity/schema/quota/cancelled/storage/manifest/file errors, dedicated
  `wordhord-lexicon` IndexedDB with versioned blob + atomic pointer, Discovery data card
  (install/update/cancel/remove/install-from-file/progress), manifest generation in
  `build:lexicon`, GitHub host permissions, 47 new specs (35 files / 339 total), both
  builds, and an end-to-end fetch of the real release asset. The public release is
  https://github.com/khizardevelops/wordhord/releases/tag/packs-v1.
- Phase 4 Stage 2 on `phase-4-lexicon-pipeline`: `src/core/lexicon/pack.ts` (schema 1,
  NFC-lowercased keys, POS/sense groups, examples) + specs, `scripts/build-lexicon.ts`
  (streaming Kaikki JSONL, gzip -9, SHA-256, manifest, NOTICE), and `packs/es-en.json.gz`
  (647,090 B gzip; 22,813 headwords / 22,692 lemmas / 27,651 senses / 33,825 glosses /
  4,667 examples) with `packs/es-en.meta.json`, `packs/NOTICE`, `packs/README.md` and
  `docs/LICENSES.md`. 292 specs. Deinflection stays with the Stage 4 runtime tier.
- Live Groq `/models` verified with the saved key in the running dev extension after a
  transient "Could not reach Groq"; `listProviderModels` now retries a dropped request once
  (BUG-010, 285 specs).
- Phase 4 Part A approved by the human on 2026-12-08; the project license moved to
  **AGPL-3.0-only** (`LICENSE`, `package.json`, `README.md`) with a full third-party audit in
  `docs/LICENSES.md`. Yomitan's GPL-3.0 deinflection tables are now allowed.
- Stage 1 on `phase-4-builtin-honesty`: built-in translator availability states, explicit
  download consent, progress bar with MB/percent, Cancel, offline-dictionary link, and a
  typed refusal so translation never silently downloads a model. 285 specs; `.cache/e2e.mjs`
  44/44 (new state-render check).
- Fixed model selection not persisting: permission checks no longer re-prompt for an
  already-granted origin, and the picker emits an explicit change value. Live Groq test
  selects `openai/gpt-oss-120b`, saves it, and translates with it (10/10 checks).
- Fixed the translate pill closing before its click handler ran: document `mouseup` now
  ignores events inside the popover, so clicking the pill opens translation/info reliably.
- All dropdowns are a custom `SelectMenu` listbox with themed opaque menus, keyboard
  navigation and a selected check. Replaced native selects in Settings, dashboard profile/
  sort/POS pickers, ModelPicker and the in-page part-of-speech picker. Restored the deleted
  `setBusy` helper, which had broken Load models, Test connection and Anki sync. Verified
  live against Groq: 5 chat models, auto-hydrated picker, saved config, real senses,
  `Connected` test pill; temporary test permission removed from the build.
- Model picking is fetch-first and visually its own field: shared `ModelPicker` (loading,
  error, retry, count badge, refresh icon, full-width mono select) used by Translation and
  preset Speech providers. Translation no longer renders a select until the provider list
  arrives; empty/error states explain why and offer one click to fetch. Dashboard harness
  now 35 checks (speech options, translation waits, API-key error).
- Multi-word selection: `selectionModifierKey` setting + options card; modifier selection
  translates one phrase token with `pos: phrase`; single-word selections and plain clicks
  upgrade to the longest saved 2–4 word phrase; `MatchPhrases` background route; 13 helper
  specs; browser harness now 41 checks. Fixed the mutation-pause/site-toggle repaint race.
- Model fields are real pickers: the Translation model `<select>` is filled from the
  provider's `/models` answer (saved id kept visible until refresh), and the Speech panel
  uses a select for preset providers instead of asking for a typed model id.
- Phase 3 Part A now has browser coverage: `.cache/e2e-sync.mjs` (13 checks) drives a
  stateful fake AnkiConnect through push, pull of a new note, newer-Anki adoption,
  newer-local review protection, `adoptSchedule` opt-in, orphan clearing and the
  `pull`/`pushGrades` toggles. No engine defects surfaced.
- UI redesign continued: Speech panel rebuilt on glass components, `revealKey` crash fixed,
  light-mode tokens restored in the content-script Shadow DOM, review card blank/bold
  treatment, full-width heatmap, a11y warnings, real "last export" pill.
- Dashboard harness updated and green at 32/32; Phase 1 harness 35/35; 256 specs; both
  browser builds pass.
- Phase 1 + dev HMR runner (`phase-1-mvp`), verified with 35 browser checks.
- Phase 2 dashboard (`phase-2-dashboard`): shell, review, collection, TTS, stats,
  import/export; 207 specs and 25 dashboard browser checks.
- Phase 3 Part A on `phase-3-anki-firefox`: two-way sync engine, adaptive polling,
  options sync UI, collection sync badge, settings UX; 236 specs.
- Settings model list now comes only from the provider's `GET /models` (commit `5789bc1`);
  verified against the real Groq key, which reports 4 chat models.
- Phase 3 Part B on `phase-3-apkg` (`b2dca8a`): `.apkg` export (schema 11 via `sql.js` +
  `jszip`), Data page button, CSP wasm allowance, 31 dashboard browser checks
  (package round-tripped through SQLite in the harness).
- Phase 3 Part C on `phase-3-firefox` (`8198067`): Firefox MV3 target, event-page parity,
  `extensionApi()` shim, cross-browser guard spec, `docs/BROWSER_DIFFERENCES.md`, AMO zip;
  256 specs, both builds green.
