<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

1. Human acceptance of Phase 2 (`02-dashboard-prompt.md` § 10): open the dashboard from the
   popup, review 10 cards keyboard-only, test a BYOK TTS key, inspect the heatmap/growth
   panels visually, export a JSON with keys configured and grep it for the key substring.
2. Record acceptance results in `memory/last-session.md`; file failures in
   `references/bugs.md`.

## Next

- Phase 3 only after Phase 2 acceptance: Firefox target, two-way Anki sync, `.apkg`.
- Human checks for Phase 1 that automation cannot judge: popover placement at scroll edges,
  focus return, real AnkiConnect round-trip.
- Consider extracting the duplicated `send()` client from `content/messaging.ts` into
  `src/shared/` now that the dashboard also imports it.

## Done

- Phase 1 + dev HMR runner (`phase-1-mvp`), verified with 35 browser checks.
- Phase 2 dashboard (`phase-2-dashboard`): shell, review, collection, TTS, stats,
  import/export; 207 specs and 25 dashboard browser checks.
