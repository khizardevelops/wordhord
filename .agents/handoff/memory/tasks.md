<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Tasks

Track current actionable work. Keep this scoped and ordered.

## Now

1. Human loads `.output/chrome-mv3` unpacked in Chrome stable and runs the Phase 1
   acceptance script (`docs/prompts/inception/01-mvp-prompt.md` § 12). Report failures as
   bugs; do not start Phase 2 until Phase 1 is accepted.
2. While running it, verify the things unit tests cannot: popover positioning at scroll
   edges, the translate pill timing, focus return after Esc, and Anki round-trip with a
   real AnkiConnect.
3. Record acceptance results in `memory/last-session.md` and, if anything fails, in
   `references/bugs.md`.

## Next

- Phase 2 (dashboard) only after Phase 1 acceptance.
- Consider extracting the duplicated `send()` client from `content/messaging.ts` into
  `src/shared/` so the popup/options do not import a content-script module.

## Done

- Phase 1 milestones 1–8: scaffold, core+matcher, Dexie, protocol/background,
  translators, content script, AnkiConnect, popup + options (commits on `phase-1-mvp`).
- 145 specs passing; `bun run typecheck`, `bun run lint`, `bun run build` green.
