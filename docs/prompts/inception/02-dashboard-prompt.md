# Phase 2 — Wordhord Dashboard (v2)

> **Agent instructions:** Read `00-context.md` first (authoritative). Phase 1 (Chrome
> MVP) is complete and merged. This phase adds the full-tab companion dashboard, the
> complete glass design system, BYOK TTS, and bulk import/export. Still Chrome-only.
> Do not start Phase 3 features (two-way sync, `.apkg`, Firefox).

---

## 1. Objective

A dedicated dashboard page (`dashboard.html`) that is pleasant enough to be the user's
daily review surface: keyboard-driven FSRS review, searchable collection with inline
editing, retention/growth statistics, full data import/export, and pronunciation via
TTS (browser builtin + BYOK OpenAI-compatible).

## 2. Non-goals (still)

Firefox, two-way Anki sync, `.apkg` export, offline translation, accounts/backend,
`chrome.alarms` (arrives in Phase 3 with sync polling).

## 3. Milestone 1 — Dashboard shell + design system

**Files:** `src/entrypoints/dashboard/*` (WXT full-tab entrypoint, Svelte 5),
`src/ui/components/*` (GlassCard, GlassPopover, HairlineButton, StatusPill,
StatTile, EmptyState, GlassInput, GlassSelect, ConfirmDialog),
`src/ui/sveltebits/*` (GradientWaves, installed via `bunx jsrepo add` from
`https://sveltebits.xyz/r/gradient-waves.json` — verify the URL resolves; if the
registry URL fails, implement a small canvas-gradient fallback and tell the human).

Requirements:

1. Full glass aesthetic per context § 9: GradientWaves/Aurora canvas at low amplitude
   behind frosted cards, hairline borders, specular top highlight, soft shadows,
   `JetBrains Mono`/`Geist Mono` for all numeric metadata.
2. Layout: centered window-style panel (max-width ~1100 px), top bar with view tabs
   (Review / Collection / Statistics / Data), active profile switcher (flag/language
   select) in the top-right, settings link to the options page.
3. Dark/light via `prefers-color-scheme`; both must pass the token table.
4. All new components live in `src/ui/components` and are reusable — the popup and
   popover are NOT redesigned in this phase (that's a stretch goal; note if you did it).
5. Perf: dashboard cold start < 1.5 s to interactive (no blocking imports of the whole
   component library; lazy-load the GradientWaves canvas).

Commit: `feat(ui): dashboard shell + shared glass design system`.

## 4. Milestone 2 — Dedicated FSRS review

**Files:** `src/entrypoints/dashboard/review/*`, reuse `ReviewCardService`.

Requirements:

1. Session = all due cards of the active profile, newest-`due` first; live counters
   (remaining / done) in monospace.
2. Card shows: target-language word (large), pos chip, and either the context
   sentence with the word blanked (testing recall) or the sentence visible after flip.
   "Show answer" → reveals translations + sentence + source link.
3. Keyboard: `Space` flip, `1`/`2`/`3` = Again/Good/Easy, `s` = speak (TTS, § 6),
   `Esc` = session menu. Buttons show next-interval previews. Full keyboard-only
   operation must be possible; visible focus ring.
4. Grading goes through the same `ReviewCardService` (background owns writes;
   dashboard calls the background message API — **the dashboard must not write to
   Dexie directly**, it is a driving adapter like the content script).
5. Empty state: "No cards due — next due in Xh" with a "review ahead" option that
   pulls up to 20 not-yet-due cards and grades them with FSRS normally (no fake
   intervals).
6. Session summary at end: graded count, again count, accuracy %, streak (monospace).

**Tests:** `review-session.spec.ts` (ordering, preview computation passthrough,
"review ahead" exclusion of already-due, counters), via mocked repo + service.

Commit: `feat(dashboard): keyboard-driven fsrs review with tts hook`.

## 5. Milestone 3 — Collection manager

**Files:** `src/entrypoints/dashboard/collection/*`.

Requirements:

1. Virtualized table (5k+ rows smooth): columns word (`lemma`), pos, translations
   (truncated), state badge, due (relative + absolute on hover), reviews, source,
   edited-at. Search filters lemma/surfaceForms/translations (debounced 150 ms).
   Filter chips by state and pos. Sort by due/created/reviews/alpha.
2. Inline edit dialog (GlassCard): edit translations (rankable list), pos, senseNote,
   context sentence; "Add to Anki" / "Remove note" buttons disabled until Phase 3.
3. Delete card = inline confirm dialog, cascades review logs (transaction).
4. Bulk selection: delete selected; export selected to CSV.
5. Row click → preview popover reusing `GlassPopover` with context sentence and
   first-seen URL.

**Tests:** collection store logic tests (search debounce filter, filter chips
intersection, sort comparators, virtualization window math if hand-rolled — or use a
tiny library and test selection/bulk logic only).

Commit: `feat(dashboard): collection table with search, filters, inline editing`.

## 6. Milestone 4 — TTS (builtin + BYOK)

**Files:** `src/adapters/tts/speech-synthesis-tts.ts`, `src/adapters/tts/byok-openai-tts.ts`,
`src/core/ports/TtsPort.ts`, pipeline in `TtsController` (application layer), options
page TTS section.

Requirements:

1. `TtsPort`: `{ speak(text: string, lang: string): Promise<void>; name; isAvailable(): Promise<boolean> }`.
2. Builtin: Web Speech `speechSynthesis` with best-voice selection for the target
   language (pick a voice matching `lang` prefix; remember choice in settings).
3. BYOK: OpenAI-compatible `POST {baseUrl}/audio/speech` (works with OpenAI's
   `tts-1`/`gpt-4o-mini-tts`; if the user's provider has no audio endpoint, the test
   button must say so clearly — DeepSeek/OpenRouter do not serve TTS; do not pretend
   they do). Response (mp3 blob) played via an `<audio>` element in the background
   offscreen-free: use `chrome.runtime.getURL`-served audio in the dashboard page, or
   return the blob URL to the requesting UI page and play there. Same BYOK security
   rules as translation (background-only fetch, optional host permission, timeout,
   typed errors). Audio caching: LRU in-memory by (text, voice) for the session —
   do not persist audio.
4. TTS buttons: review card (`s` key), collection preview popover, inline review
   popover in content pages. Provider footer shows which TTS answered.
5. Options section mirrors the BYOK translation card: presets, masked key, test
   button that actually speaks on the options page.

**Tests:** `tts-pipeline.spec.ts` (builtin→BYOK fallback ordering, voice selection
logic with a mocked voice list, cache hit/miss), `byok-openai-tts.spec.ts` (mocked
fetch: audio blob; 404 → typed `UnsupportedError`; 401; timeout).

Commit: `feat(tts): builtin speechsynthesis + byok openai-compatible speech with fallback pipeline`.

## 7. Milestone 5 — Statistics

**Files:** `src/entrypoints/dashboard/stats/*` (pure-SVG/Svelte charts; no chart
library unless it is tiny and tree-shakeable — justify any dependency).

Panels:

1. **Retention heatmap:** GitHub-style daily grid (last 26 weeks) of reviews graded
   Good/Easy vs total; tooltip per day; empty days blank.
2. **Vocabulary growth:** cumulative saved-cards line + per-state stacked bars
   (New/Learning/Known/Forgotten) over time (daily snapshot from review logs; no new
   writes needed — derive).
3. **Forecast:** due-count histogram for the next 14 days from `fsrs.due`.
4. **Tile row:** total cards, due today, 7-day retention %, longest streak —
   monospace, animated counters allowed here (not in content overlays).
5. Profile switcher respected; empty-profile states designed, not blank.

**Tests:** aggregation logic tests (heatmap bucketing by local day, forecast buckets
independent of timezone traps, retention % denominator when a card is skipped).

Commit: `feat(dashboard): stats — heatmap, growth, forecast, tiles`.

## 8. Milestone 6 — Import/Export

**Files:** `src/entrypoints/dashboard/data/*` + repo blob methods (already in port
from Phase 1: `getAllBlobs` / `replaceAllFromBlob`).

1. Export JSON (full: profiles, cards, review logs, settings — **settings included but
   with `apiKey` stripped and a `"redacted": true` marker**; say so in the file
   footer/README field), export CSV (cards flat table, UTF-8 with BOM for Excel).
2. Import JSON: schema-validated (version field; additive migration notes), dry-run
   diff preview (added/updated/conflicting counts), import options (merge by card id
   / overwrite / skip), confirmation dialog. Import CSV: create-only, lemma+pos
   identity, clear error rows list.
3. Danger zone: "Erase all data" with typed confirmation phrase.

**Tests:** export/import round-trip (JSON, incl. `fsrs` blob fidelity), redaction
test (no `apiKey` substring in exported file), CSV parse edge cases (quotes, commas,
CRLF), merge-conflict resolution table test.

Commit: `feat(dashboard): json/csv import-export with key redaction`.

## 9. Failure modes table (this phase)

| Failure | Behavior |
|---|---|
| GradientWaves registry/jsrepo fails | Local canvas fallback + note to human in report |
| TTS provider unsupported/404 | `UnsupportedError` state on test button; pipeline falls back to builtin; buttons hide if neither available |
| speechSynthesis voices load async | Await `voiceschanged`; if none for target lang, button shows "no voice" |
| Chart with zero data | Designed empty states per panel |
| Import file corrupt/version newer | Typed validation error listing the first offending path; nothing written |
| Dashboard opened with no profile | Onboarding card linking to options profile creation |

## 10. Acceptance script (manual, include results)

1. Open dashboard from popup link: shell renders, GradientWaves at 60 fps, cold start
   < 1.5 s (log it).
2. Review 10 due cards keyboard-only without touching mouse; intervals shown match a
   manual ts-fsrs cross-check for 3 sampled cards.
3. Press `s`: builtin voice speaks the Spanish word; switch BYOK TTS to a fake
   endpoint → typed error; to a real OpenAI key → audio plays; provider footer correct.
4. Collection: search "bank" shows only matching cards incl. surface forms; edit a
   translation; bulk-delete 2 cards with confirm; review logs cascade.
5. Stats: heatmap/growth/forecast render with seeded data; empty profile shows designed
   empty states.
6. Export JSON with BYOK keys configured → grep the file for the key substring →
   absent. Import the same file → dry-run shows 0 changes.
7. `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build` pass; `docs/VERSIONS.md`
   updated with any new deps (e.g. jsrepo artifact).

**Final DoD** = global DoD + this script. Report deviations explicitly.
