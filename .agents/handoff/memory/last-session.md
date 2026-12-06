<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

- Session started by reading `docs/prompts/inception/README.md` (the Wordhord phase
  index). No code exists in the repo yet — only planning docs, prompts, and this
  handoff brain.
- User directive: **use bun instead of npm.** Switched the inception prompt pack from
  pnpm/npx to bun (`bunx`, `bun install`, `bun add`, `bun add -d`, `bun run <script>`)
  and recorded the rule in `rules/style.md` + `references/commands.md`.
- No build, test, or lint could be run: there is no `package.json` and no source yet.

## Changed

- `docs/prompts/inception/00-context.md`, `01-mvp-prompt.md`, `02-dashboard-prompt.md`,
  `03-anki-sync-firefox-prompt.md`: pnpm/npx commands → bun equivalents.
- `.agents/handoff/rules/style.md`: Preferred Tools section now mandates bun.
- `.agents/handoff/references/commands.md`: added Tooling (bun) command block.

## Tried But Did Not Finish

## Next Steps

- Phase 1 is still unstarted. To begin, load `00-context.md` + `01-mvp-prompt.md`
  together and run milestone 1 (WXT scaffold, Chrome target only).
- Deliberately left alone: the `npx skills` mentions in `AGENTS.md` and
  `.agents/handoff/README.md`, since that is the skills CLI's own documented
  invocation, not a project package manager.
