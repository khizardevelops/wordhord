# Pinned dependencies

Resolved on 2026-12-07 (install date). Ranges are not used; every entry is the exact
version resolved by bun and recorded in `bun.lock`. Do not upgrade mid-phase without
telling the human.

## Runtime

| Package | Version |
|---|---|
| `dexie` | 4.4.7 |
| `ts-fsrs` | 6.0.1 |
| `@internationalized/date` | 3.12.4 |
| `sql.js` | 1.17.0 |
| `jszip` | 3.10.2 |

## Development

| Package | Version |
|---|---|
| `wxt` | 0.21.5 |
| `svelte` | 5.60.2 |
| `@sveltejs/vite-plugin-svelte` | 7.3.3 |
| `@wxt-dev/module-svelte` | 2.0.5 |
| `tailwindcss` | 4.3.5 |
| `@tailwindcss/vite` | 4.3.5 |
| `typescript` | 6.0.3 |
| `vitest` | 5.1.2 |
| `@vitest/coverage-v8` | 5.1.2 |
| `fake-indexeddb` | 6.2.9 |
| `jsdom` | 31.0.1 |
| `eslint` | 10.16.0 |
| `typescript-eslint` | 8.74.0 |
| `prettier` | 3.10.2 |
| `prettier-plugin-svelte` | 4.2.0 |
| `@types/chrome` | 0.3.10 |
| `@types/node` | 26.6.11 |
| `@types/sql.js` | 1.16.1 |

## Deliberate deviations from "latest stable"

- **`typescript` is pinned to 6.0.3, not the 7.0.2 latest.** `typescript-eslint` 8.74.0
  refuses to load against TS 7 and ESLint cannot run at all, so the toolchain stays on
  the newest 6.x. Revisit when typescript-eslint supports TS 7.

## Toolchain

- Package manager / script runner: **bun 1.3.5** (no npm, pnpm or yarn lockfiles).
- Phase 2 design artifact: `GradientWaves.svelte` from the Svelte Bits registry
  (`https://sveltebits.xyz/r/gradient-waves`, added with `bunx jsrepo add` on 2026-12-07
  and moved to `src/ui/sveltebits/`). It adds no npm dependency; the canvas is plain
  DOM/canvas code and is lazy-loaded by the dashboard.
- Node runtime used for tooling: 22.22.3.
- Phase 3 Part B: `sql.js` (SQLite compiled to wasm) and `jszip` build the `.apkg`
  export; `@types/sql.js` supplies its types. The wasm module ships as a 688 kB asset
  fetched only when the user asks for a package, and the extension CSP adds
  `'wasm-unsafe-eval'` so it can instantiate.
- Browser target for this phase: Chrome MV3 (`chrome` WXT target only); Firefox parity
  arrives in Phase 3 Part C.
