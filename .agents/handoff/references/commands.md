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

Scripts (run with `bun run <script>` once they exist): `typecheck` (tsc --noEmit),
`test` (vitest run), `lint`, `build`, and in Phase 3 `build:firefox`, `zip:firefox`.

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
