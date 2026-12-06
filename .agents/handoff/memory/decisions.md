<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Decisions

Record settled decisions and the reasoning behind them.

## Active Decisions

- **Branches follow the phase pack**: `main` holds the prompt pack baseline; each phase
  gets its own branch (`phase-1-mvp`), with one commit per milestone for bisecting.
- **bun is the only package manager**; `bun.lock` is the only lockfile.
- **TypeScript pinned to 6.0.3**, not 7.x: typescript-eslint 8.74 refuses to load TS 7,
  which would disable linting entirely. Revisit when typescript-eslint supports TS 7.
- **ts-fsrs classic API** (`fsrs()`, `repeat`, `next`) rather than the newer
  `DefaultScheduler`: it maps 1:1 onto the spec's persisted FSRS fields
  (`due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state`).
  The library marks it deprecated; migrating later is a `cardState.ts`-local change.
- **Card identity index is unique in Dexie** (`&[languageProfileId+lemma+pos]`). The spec's
  schema string omitted the `&`, but uniqueness is the stated requirement, and the DB is
  the right place to enforce it.
- **`ankiPushFailedAt` added to `VocabCard`** as an optional field. § 5.1 lists no such
  field but § 9.4 requires storing failed pushes; the optional field satisfies both.
- **Shadow DOM is created manually** (`host.attachShadow`) instead of
  `createShadowRootUi`. The Tailwind v4 theme is imported with `?inline` and injected as a
  `<style>`, which is deterministic in content scripts and testable in jsdom.
- **Message protocol extended additively** beyond the phase-1 table for surfaces the UI
  physically needs: `DeleteCard`, `GetStats`, `GetProfiles`, `PutProfile`, `DeleteProfile`,
  `SetActiveProfile`, `CreateAnkiNoteModel`, `ExportData`, `ImportData`,
  `TestByokTranslation`, `ReportScanStatus`, `GetScanStatus`. No existing message changed
  shape; `ScanMatch` gained `due`, `ScanStatus` gained `not-scanned`.
- **Options-page tests target extracted logic** (`settings-logic.ts`) rather than mounting
  the page. The overlay *is* component-tested in jsdom.
- **Settings open in a full tab**: WXT hardcodes `open_in_tab: false`, so
  `build:manifestGenerated` patches it.

## Rejected Options

- shadcn-svelte CLI: its init assumes a standalone SvelteKit layout and rewrites the global
  stylesheet; the hand-written glass components keep the bundle small and the Shadow DOM
  story simple. Native `<select>`/checkbox keep a11y correct without extra deps.
- Rust/Wasm matcher and scheduler: banned by the spec; the port stays swappable.
- `chrome.storage.sync` for settings: would replicate BYOK keys to Google.

## Revisit Later

- Whether the single-column `fsrs.due` index is enough once multiple profiles have
  thousands of cards (due query currently filters by profile after the index scan).
- Whether to adopt ts-fsrs' `DefaultScheduler` API once its types stabilise.
