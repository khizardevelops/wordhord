<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Built all of Phase 1 (Chrome MV3 MVP) on branch `phase-1-mvp`, one commit per milestone.
Session started by reading `docs/prompts/inception/README.md`, then switched the prompt pack
from pnpm to bun at the user's request, then implemented `00-context.md` + `01-mvp-prompt.md`.

Result: 145 Vitest specs passing across 14 files; `bun run typecheck`, `bun run lint` and
`bun run build` (chrome-mv3) all pass. Build output: `.output/chrome-mv3` (~336 kB total,
88 kB content script including the inlined Tailwind theme).

## Changed

- `docs/prompts/inception/*`: pnpm/npx → bun/bunx commands.
- New `src/` tree: core domain/ports/application/matching, adapters (persistence, settings,
  translation, anki), entrypoints (background, content + Shadow DOM overlay, popup, options),
  shared protocol/result/ids, `src/ui/theme.css`.
- Tooling: `wxt.config.ts`, `tsconfig.json`, `vitest.config.ts` (Svelte browser build + CSS
  processing for component tests), `eslint.config.js`, `.prettierrc`, `docs/VERSIONS.md`.
- Handoff memory rewritten to describe the built system.

## Tried But Did Not Finish

- **Automated browser smoke test**: blocked. `google-chrome-stable` 158 warns
  ``--disable-extensions-except is not allowed in Google Chrome`` and ignores
  `--load-extension`, so an unpacked extension cannot be loaded in headless branded Chrome.
  Needs Chrome for Testing or Chromium (both a ~150 MB download) or a human running Chrome.
  In exchange, the overlay is component-tested in jsdom (`overlay.spec.ts`).
- Manual acceptance script (§ 12) is therefore **not run**; every manual item is unverified.

## Next Steps

1. Load `.output/chrome-mv3` unpacked in Chrome and run the acceptance script; file any
   failure in `references/bugs.md` with a concrete next action.
2. Check the popover at scroll/resize edges and the focus-return path — jsdom cannot
   verify layout or real focus behaviour.
3. Only after acceptance: cut `phase-2-dashboard` from the accepted tip and start Phase 2.
