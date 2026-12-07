<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

1. Browser-verify Phase 3 Part A with the CDP harnesses: fake AnkiConnect pull/push,
   orphan clearing, conflict resolution, options sync toggles, collection sync badge.
   Add these checks to `.cache/e2e.mjs` / a Phase 3 harness before committing.
2. Human acceptance for the settings page: layout at narrow/wide widths, show/hide key in
   translation and speech, inline delete confirm, "Load models" against a real Groq key
   (the reported failure), Test connection round-trip, deck suggestions from live Anki.
3. Record acceptance results in `memory/last-session.md`; file failures in
   `references/bugs.md`.

## Next

- Phase 3 Part B: `.apkg` export via `sql.js` + `jszip` in the dashboard, with documented
  schema source; then Part C: WXT Firefox target, `docs/BROWSER_DIFFERENCES.md`.
- Human checks for Phase 1/2 that automation cannot judge: popover placement at scroll
  edges, focus return, real AnkiConnect round-trip, installed voices.
- Consider extracting the duplicated `send()` client from `content/messaging.ts` into
  `src/shared/` now that the dashboard also imports it.

## Done

- Phase 1 + dev HMR runner (`phase-1-mvp`), verified with 35 browser checks.
- Phase 2 dashboard (`phase-2-dashboard`): shell, review, collection, TTS, stats,
  import/export; 207 specs and 25 dashboard browser checks.
- Phase 3 Part A on `phase-3-anki-firefox`: two-way sync engine, adaptive polling,
  options sync UI, collection sync badge, Groq preset + settings UX; 236 specs,
  typecheck/lint/build green.
