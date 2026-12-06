<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Style

Document coding, naming, file organization, tooling, and communication preferences.

## Code Style

## File Organization

## Naming

## Preferred Tools

- **Package manager and script runner: bun** (installed, v1.3.5). Use `bun install`,
  `bun add <pkg>`, `bun add -d <pkg>`, `bun run <script>`, and `bunx <cli>`.
  Never use npm, pnpm, or yarn for project dependencies or scripts — the inception
  prompt pack in `docs/prompts/inception/` is written accordingly.
  - Lockfile is `bun.lock`; do not generate `package-lock.json`, `pnpm-lock.yaml`,
    or `yarn.lock`.
  - The only remaining `npx` in the docs is the third-party skills CLI (`npx skills`),
    which is not a project dependency.

## Preferred Patterns

## Communication
