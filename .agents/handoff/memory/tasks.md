<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

1. Phase 2 (dashboard) on `phase-2-dashboard`, cut from `phase-1-mvp`; follow
   `docs/prompts/inception/02-dashboard-prompt.md` and record deviations.
2. Re-run the CDP acceptance harness after the dashboard lands (it lives in
   `.cache/e2e.mjs` and is gitignored; it loads `.output/chrome-mv3`).

## Next

- Human review of the items automation cannot judge: popover placement at scroll edges,
  focus return after Esc, and a real AnkiConnect + BYOK provider round-trip.
- Consider extracting the duplicated `send()` client from `content/messaging.ts` into
  `src/shared/` so popup/options stop importing a content-script module.

## Done

- Phase 1 milestones 1–8 plus the dev HMR runner (`phase-1-mvp`).
- Automated browser acceptance: 34/34 checks; three defects found and fixed
  (click crash on `Window` in `composedPath`, stale automaton repaint, unbounded built-in
  translator).
- 151 specs passing; `bun run typecheck`, `bun run lint`, `bun run build` green.
