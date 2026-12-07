<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

   `node .cache/e2e-dashboard.mjs`) into a real Anki, confirm 2 cards land in
   `node .cache/e2e-dashboard.mjs`) into a real Anki, confirm 2 cards land in
   `LanguageImmersion::es`, grade one, then re-export and re-import to prove the stable
   note ids update instead of duplicating.
2. Browser-check Phase 3 Part A sync paths (pull, push, orphan clearing, conflict ties,
   sync toggles) in a harness; the engine has unit specs but no browser coverage yet.
   models" against the real Groq key, Test connection, deck suggestions from live Anki.
   models" against the real Groq key, Test connection, deck suggestions from live Anki.

## Next

- (nothing queued)
- Human checks for Phase 1/2 that automation cannot judge: popover placement at scroll
  edges, focus return, real AnkiConnect round-trip, installed voices.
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
- Phase 3 Part B on `phase-3-apkg` (`3f3b379`): `.apkg` export (schema 11 via `sql.js` +
  `jszip`), Data page button, CSP wasm allowance, 31 dashboard browser checks
  (package round-tripped through SQLite in the harness).
- Phase 3 Part C on `phase-3-firefox` (`e2ec774`): Firefox MV3 target, event-page parity,
  `extensionApi()` shim, cross-browser guard spec, `docs/BROWSER_DIFFERENCES.md`, AMO zip;
  256 specs, both builds green.
