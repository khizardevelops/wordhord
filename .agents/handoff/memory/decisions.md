<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Decisions

Record settled decisions and the reasoning behind them.

## Active Decisions

- **The project license is AGPL-3.0-only** (human decision, 2026-12-08). Copyleft is
  intentional, not accidental. GPL-3.0 code may be combined into this AGPL-3.0 work under
  GPLv3 §13 / AGPLv3 §13, so Yomitan's GPL-3.0 deinflection tables may be **adapted** (with
  attribution, change notes and notices) instead of re-deriving morphology from scratch.
  Dictionary packs stay data under CC BY-SA 4.0. Full audit: `docs/LICENSES.md`.
- **Phase 4 Part A was signed off and Stage 1 shipped.** The human approved C + B for
  `es↔en` (Bergamot NMT deferred), the full 22.8k-lemma `es→en` pack, GitHub Releases
  hosting, CC BY-SA 4.0 packs, "Prefer offline dictionary" on by default, and skipping BYOK
  when `navigator.onLine === false`; next pairs are `fr`, `de`, `ru`. Solution C makes the
  Chrome built-in translator honest: `Translator.availability()` maps to
  `unsupported`/`unavailable`/`downloadable`/`downloading`/`available`, Settings shows the
  state, a consent message, a real `downloadprogress` bar (MB + percent) and Cancel, and a
  translation request **never** starts a silent model download (`downloadable`/`downloading`
  are typed errors that point at Settings). See `docs/OFFLINE_TRANSLATION_DECISION.md`.
- **Branches follow the phase pack**: `main` holds the prompt pack baseline; each phase
  gets its own branch (`phase-1-mvp`), with one commit per milestone for bisecting.
- **Offline pack format v1 (Stage 2).** `packs/<pair>.json.gz`, schema 1: a header
  (`schema, pair, built, source, license, attribution, sources[], counts`) plus
  `lemmas: { <NFC-lowercased lemma>: [ { pos, glosses[], examples? } ] }`. Entries are
  grouped by part of speech and sense; English glosses keep source order and are
  deduplicated; Spanish examples are kept only where the source attaches them to that
  translated sense, with English text only when the source has it. The build is
  `scripts/build-lexicon.ts` (the prompt said `tools/`; the memo and roadmap say
  `scripts/`): stream the Kaikki JSONL, filter `lang_code === 'es'`, emit gzip -9 plus
  sha256, `.meta.json` and `NOTICE`. The research sample's 22,818 count included five
  non-Spanish entries (`gl`, `arn`, `mul`) and one mojibake key; the shipped pack is
  22,813 Spanish headwords / 22,692 lowercased lemmas. Packs are data under CC BY-SA 4.0,
  hosted on GitHub Releases, never bundled in the extension zip.
- **Stage 3 pack I/O lives in the options page.** Pack downloads are explicit user actions
  and can be tens of MB, so the options page fetches the public `packs-v1` catalogue and
  asset directly instead of routing the bytes through the background/service worker. Pack
  blobs live in a separate `wordhord-lexicon` IndexedDB, not the vocabulary Dexie schema:
  this avoids a Dexie migration, keeps a pack write from blocking card writes, and lets
  storage be cleared independently. A versioned blob is written and the small `packs`
  pointer is flipped in one transaction; a failed update leaves the old pointer/blob
  intact. Fixed `host_permissions` cover github.com and its release-asset redirect hosts.
  The download verifies catalogue byte length, SHA-256, pack schema and pair before
  storing; a local `.gz` can be installed through the same path. This is the one deliberate
  exception to "only the background performs network I/O": provider and Anki traffic still
  stays in the background.
- **Pack catalogue and pack are separate release assets.** `packs/manifest.json` is the
  small schema-1 catalogue (pair, version, file, bytes, SHA-256, schema, counts, license);
  the `.json.gz` is fetched only on an explicit install. A rebuild upserts the entry and
  must bump `--built` together with the hash. `release.ts` names the public `packs-v1`
  release; a fork overrides it and the fixed GitHub hosts.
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
- **Anki `mod` is the review timestamp.** AnkiConnect's `cardsInfo` does not expose a
  timestamped `due` for review cards, so `mod` (Unix seconds) is the newest-review proxy
  and due is reconstructed as `mod + interval * 86400`; both are documented approximations.
- **Conflict ties go to Anki.** Latest review timestamp wins FSRS state; equal timestamps
  prefer the Anki side. Content merges LWW by `updatedAt`, also preferring Anki on a tie.
- **No fabricated Anki reviews.** Wordhord review grades only update note fields unless the
  profile explicitly enables `adoptSchedule`, which is the sole path that calls
  `setSpecificValueOfCard`.
- **`origin` is required on `VocabCard`** (`web | anki | import`) so pulled and imported
  cards are distinguishable; the Dexie repository normalizes legacy rows to `import`.
- **Sync runs on `chrome.alarms`**, 5 min while a content script reported activity in the
  last 10 min and 30 min otherwise. Failed polls are caught and reported, never unhandled.
- **Presets carry no model ids.** `llama-3.3-70b-versatile` was rejected with
  `model_not_found` on the user's Groq account and the replacement guesses were equally
  unverifiable, so hardcoded lists were removed outright: the model suggestions are exactly
  the provider's `GET /models` answer for the user's key. A spec asserts presets contain
  only `id`, `label` and `baseUrl`, so a fabricated list cannot creep back in. The live
  Groq answer (4 chat models) and a real translation through `allam-2-7b` were verified.
- **`.apkg` is built in the dashboard page, not the worker.** It needs a 688 kB SQLite wasm
  module; keeping it out of the service worker and off the initial page load means the
  bundle grows only when a package is requested. The extension CSP therefore allows
  `'wasm-unsafe-eval'` (WebAssembly only, no string-to-JS eval).
- **Package ids are deterministic and `guid` is the card id**, so Anki's GUID-based import
  updates the same notes instead of duplicating them on re-export. Note ids are
  `exportSeconds * 1000 + index`, distinct from real Anki ids.
- **Anki's `crt` is written as the 0 sentinel** instead of a guessed collection-creation
  day. With `crt === 0` Anki treats a card's due value as an absolute timestamp, so due
  dates are written as `unixSeconds - 1e9` and the schedule survives without decoding
  `crt`. The deck record keeps its full `Parent::Child` name because Anki rebuilds the
  hierarchy from it.
- **Firefox is a first-class target, not a fork.** Both browsers run the same modules; the
  only browser-shaped pieces are one accessor (`extensionApi()` in `shared/browser.ts`),
  one download helper (Firefox only honours `<a download>` on attached anchors) and the
  existence of an event page instead of a worker. `webextension-polyfill` was not added:
  both engines already return promises for the APIs used, and the guard spec
  (`src/cross-browser.spec.ts`) enforces the boundary instead.
- **Speech offers OpenAI and Custom only** (`BYOK_TTS_PRESETS`). The other presets are chat
  models with no `/audio/speech` endpoint, so offering them only produced a predictable
  "unsupported" error. Speech has its own model defaults (`gpt-4o-mini-tts`, `tts-1`,
  `tts-1-hd`) because chat catalogue answers say nothing about speech support.
- **Options page favours guidance over a bare form**: sticky section nav, one-line
  descriptions, a current-provider summary, show/hide for the key draft, and inline delete
  confirmation instead of a blocking `window.confirm`.
- **Settings are dropdown-first**: languages come from `options/language-options.ts`, decks
  from the Anki status response, providers from the preset list, and **models are a real
  `select`** inside a shared `ModelPicker` holding only what the provider's `/models`
  returned. The picker fetches before it renders a select and shows loading/error/retry states
  otherwise; a saved id is kept after a refresh if the provider stopped listing it. A user
  never types a translation model id, and the refresh action is the only way the list
  changes. The one exception is a custom speech endpoint, which exposes no model catalogue,
  so its model id stays an input.
- **Provider model lists are fetched in the background** (`ListProviderModels` →
  `adapters/translation/provider-models.ts` → `GET {baseUrl}/models`). Only the background
  performs network I/O; the options page requests the origin permission first and shows a
  "Loaded N models" status. Presets show the base URL read-only; only Custom exposes it.

- **"Glass on Solid" is the UI direction** (`src/ui/theme.css`): one flat zero-hue
  ground (`#f2f2f4` light, `#050506` dark), translucent neutral glass panels, and a single
  hot-pink accent reserved for primary/grade buttons, toggles, focus rings, progress, the
  growth line and the forecast peak. No canvas, gradients, glow pools or tinted neutrals.
  The old GradientWaves background is gone; the harness now asserts there is no canvas.
- **Tokens are defined on `:root, html[data-theme='light']` and overridden by
  `html[data-theme='dark']`, with an extra `.wh-theme` scope for the content script.**
  `:root`/`html` selectors cannot match inside a shadow tree, so `overlay.ts` wraps its
  mount target in `.wh-theme` and sets `data-theme` on it (`prefers-color-scheme`, kept in
  sync with a media-query listener). That wrapper is what gives the in-page popover a real
  glass background instead of unresolved `var()` fallbacks. Theme choice for extension
  pages is `localStorage("wh-theme")` (applied by `src/ui/theme.ts` before first paint),
  falling back to `prefers-color-scheme`.
- **Legacy Phase 1 token names are aliases** (`--glass-text`, `--glass-bg`,
  `--glass-border`, `--glass-blur`, `--shadow-glass`, `--specular-top`, `--highlight-*`),
  so the popup and in-page overlay picked up the new palette without a rewrite.
- **`PickCard` is a real `<button>` with `aria-pressed`** rather than a radio group: the
  translation and speech pages allow both providers to be usable at once (BYOK first, then
  built-in fallback), and the selected look is only an accent hairline plus a pink dot.
- **The Settings → Speech panel is a component (`TtsSettings.svelte`) on the shared design
  system**, but the settings page still owns its data: it re-reads settings on mount and
  writes patches through `SetSettings`, keeping the "background is the only writer to
  storage" rule.

- **Multi-word selection is gesture-first.** Holding `selectionModifierKey` (default Alt)
  treats the whole selection as one `phrase` token and opens translation directly; there is
  no separate "add phrase" mode. Without the modifier, a single word or plain click asks the
  background for the longest saved 2–4 word phrase around it and only falls back to the
  word. Candidates stop at sentence punctuation and are compared with `normalizeTerm`, so
  case/NFC differences do not matter. The background reads cards per lookup instead of
  keeping another index; profile libraries are small enough that this stays a single Dexie
  read and avoids a second matcher to invalidate.

- **Dropdowns are custom listboxes, not native `<select>`.** One `SelectMenu` component
  owns the trigger, popover, keyboard model and check mark, because native option menus
  cannot be themed and were the ugliest surface in the app. Menu surfaces use the opaque
  `--menu-bg` token so dense dashboard rows cannot bleed through. The content popover
  passes `menuUp` and no longer clips the card. Language/deck inputs stay `<datalist>`
  comboboxes because they need free text.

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
