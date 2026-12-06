<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Two sessions in one: finished Phase 1 and verified it end-to-end in a real browser.

1. Dev workflow: `bun run dev` now auto-launches Chrome for Testing with the extension
   installed and hot-reloads. `wxt.dev-runner.ts` spawns the bundled binary with
   `--enable-unsafe-extension-debugging` and loads the unpacked build through CDP
   `Extensions.loadUnpacked` (branded Chrome 137+ ignores `--load-extension`, and WXT
   refuses to auto-open a browser under WSL).
2. Acceptance: wrote an out-of-tree CDP harness that loads the production build, fakes
   AnkiConnect on `127.0.0.1:8765`, and drives the real UI. 34/34 checks pass. It found
   three real defects, all fixed and re-verified.

## Changed

- `wxt.dev-runner.ts` (new), `wxt.config.ts` (`config:resolved` runner hook), `package.json`
  (`dev:browser`), `.gitignore` (`.cache/`), `eslint.config.js` (ignore `.cache/`),
  `tsconfig.json` (include the runner).
- `src/entrypoints/content/overlay.ts`: `contains()` guards `instanceof Node` — a
  document-level `composedPath()` yields `Window`, which crashed every click handler.
- `src/entrypoints/background.ts`: the debounced matcher rebuild now broadcasts
  `SettingsChanged` when it finishes, so pages scanned against the still-empty automaton
  repaint.
- `src/adapters/translation/chrome-builtin-translator.ts`: 10 s bound on
  `Translator.create()`/`translate()`; it otherwise hangs forever when the on-device model
  cannot be installed, leaving the popover on "translating…" with no fallback link.
  New `chrome-builtin-translator.spec.ts`.
- Handoff memory: state, tasks, decisions, bugs.

## Verified

- `bun run test` 15 files / 151 specs, `bun run typecheck`, `bun run lint`,
  `bun run build` (336.72 kB) all pass.
- Browser E2E (headless Chrome for Testing 158, production build): extension loads,
  profile create/activate, Anki status + note model, save→Anki note fields, dedupe,
  highlight painting without DOM mutation, popover open/Esc, selection pill, translate
  fallback after the built-in translator times out, inline review (Good → Learning,
  Easy → 4 d), site toggle clears/repaints, export/import idempotence, delete, Anki
  outage detection, retry push on next ping, popup render, no uncaught exceptions.
- Not verified: visual layout/positioning at scroll edges, focus return, real AnkiConnect,
  a real BYOK provider (needs a key), and the options-page forms driven by clicks rather
  than messages.

## Next Steps

1. Phase 2 (dashboard) on a branch cut from `phase-1-mvp`.
2. Re-run the E2E harness (kept in `.cache/e2e.mjs`, gitignored) after Phase 2 changes.
