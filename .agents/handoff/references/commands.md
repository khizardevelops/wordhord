<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Project Commands

Document the all essential and relevant commands for working on this project. Keep this file updated as the project evolves.

## Tooling (bun)

bun is the package manager and script runner. No source exists yet, so the
commands below are the ones the Phase 1 scaffold creates/uses.

```bash
bunx wxt@latest init . --template svelte   # scaffold (Phase 1, milestone 1)
bun install
bun add dexie ts-fsrs @internationalized/date
bun add -d vitest fake-indexeddb @vitest/coverage-v8 eslint prettier typescript
bunx jsrepo add                           # GradientWaves (Phase 2)
```

Scripts (all exist now):

```bash
bun run dev         # WXT dev server with HMR
bun run build       # chrome-mv3 build -> .output/chrome-mv3
bun run typecheck   # tsc --noEmit
bun run test        # vitest run (145 specs)
bun run lint        # eslint .
bun run format      # prettier --write .
```

Load `.output/chrome-mv3` via `chrome://extensions` → Developer mode → Load unpacked.

Phase 3 adds `bun run build:firefox` and `bun run zip:firefox`.

## Frontend

## Backend

<!--
Feel free to add more and custom headings like:
    ## Database
    ## Testing
    ## Build / Deploy
    ## Linting / Formatting
    ## Utility Scripts
    ## Custom Workflows

etc...
-->
