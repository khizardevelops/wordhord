<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

1. **Phase 4 Part A sign-off (blocking).** `docs/OFFLINE_TRANSLATION_DECISION.md` is written
   and awaits the human. The three workstreams are C (honest builtin `Translator`, 1.5–2 d),
   B (per-pair dictionary + sentence pack, ~10 d for es↔en) and A (Bergamot wasm NMT, 10–14 d,
   deferred). Recommendation: C then B. **No Part B code before the memo is approved.**
2. Real Anki import of an exported `.apkg` (export from the Data page, import into a real
   Anki, confirm 2 cards in `LanguageImmersion::es`, grade one, re-export and re-import to
   prove the stable note ids update instead of duplicating).
3. Load `.output/firefox-mv3` in a real Firefox via `about:debugging` and run the Phase 1
   acceptance script; browser-check the Phase 3 Part A sync paths (pull, push, orphan
   clearing, conflict ties, sync toggles) — unit specs exist, browser coverage does not.
4. Groq checks with the real key at `/home/khizar/.keys/groq_api.txt`: "Load models",
   Test connection, deck suggestions from live Anki.

## Next

- After sign-off: stage 1 = `phase-4-builtin-honesty`, stage 2 = `phase-4-lexicon-pipeline`,
  stage 3 = `phase-4-offline-packs`, stage 4 = `phase-4-offline-translate` (see memo §10).
- Human checks for Phase 1/2 that automation cannot judge: popover placement at scroll
  edges, focus return, installed voices.
- Consider extracting the duplicated `send()` client from `content/messaging.ts` into
  `src/shared/` now that the dashboard also imports it.

## Done

- Phase 1 + dev HMR runner (`phase-1-mvp`), verified with 35 browser checks.
- Phase 2 dashboard (`phase-2-dashboard`): shell, review, collection, TTS, stats,
  import/export; 207 specs and 25 dashboard browser checks.
- Phase 3 Part A on `phase-3-anki-firefox`: two-way sync engine, adaptive polling,
  options sync UI, collection sync badge, settings UX; 236 specs.
- Settings model list now comes only from the provider's `GET /models` (commit `e60cfe1`);
  verified against the real Groq key, which reports 4 chat models.
- Phase 3 Part B on `phase-3-apkg` (`888a8e5`): `.apkg` export (schema 11 via `sql.js` +
  `jszip`), Data page button, CSP wasm allowance, 31 dashboard browser checks
  (package round-tripped through SQLite in the harness).
- Phase 3 Part C on `phase-3-firefox` (`e2ec774`): Firefox MV3 target, event-page parity,
  `extensionApi()` shim, cross-browser guard spec, `docs/BROWSER_DIFFERENCES.md`, AMO zip;
  256 specs, both builds green.
- Phase 3 merged into `main` (`e912554`).
- Phase 4 Part A (research memo) on `phase-4-offline-translation`: measured lexicon sizes,
  coverage, licenses, prior art (Yomitan/Migaku/TranslateLocally), Bergamot viability,
  per-language pack design; awaiting sign-off.
