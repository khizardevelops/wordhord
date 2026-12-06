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
- **Dev browser is Chrome for Testing driven over CDP** (`wxt.dev-runner.ts`). Branded
  Chrome 137+ ignores `--load-extension`, and WXT refuses to auto-open under WSL. The
  runner spawns the bundled binary with `--enable-unsafe-extension-debugging` and calls
  `Extensions.loadUnpacked`; WXT's dev websocket still owns HMR. Falls back to WXT's
  runner when `.cache/browsers` is absent.
- **The built-in translator is bounded at 10 s.** `Translator.create()` can hang forever
  while a model cannot be installed; without a deadline the popover never leaves
  "translating…" and the external-link fallback is unreachable.
- **Browser verification is a CDP harness, not Playwright** (`.cache/e2e.mjs`, gitignored).
  It needs no new dependency: Node's fetch + WebSocket speak CDP, and a local HTTP server
  impersonates AnkiConnect. The dashboard has its own harness
  (`.cache/e2e-dashboard.mjs`).
- **Phase 2 lands as one commit, not six.** Protocol, settings, background and the test
  doubles carry changes for every milestone at once; splitting them without interactive
  partial staging would produce commits that do not compile. Reported as a deviation.
- **The dashboard never touches Dexie.** Views call messages (`ListCards`, `UpdateCard`,
  `DeleteCards`, `ListReviewLogs`, `EraseAllData`) and the background keeps ownership of
  writes, matching the driving-adapter rule.
- **Dashboard logic is pure and unit-tested** (`review-session`, `collection-logic`,
  `stats/aggregate`, `data/import-export`); Svelte components stay thin. Virtualisation is
  hand-rolled fixed-row windowing (no dependency); charts are inline SVG.
- **`SpeechSynthesisTts` is a marker provider.** Availability must be decided in the page
  that owns `speechSynthesis`; the background only decides *which* provider answers and
  returns `provider: 'builtin'` for the page to speak.
- **Import/export redaction lives in the dashboard.** The file carries settings with every
  `apiKey` blanked and `redacted: true`; importing restores non-secret settings and keeps
  the local keys.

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
