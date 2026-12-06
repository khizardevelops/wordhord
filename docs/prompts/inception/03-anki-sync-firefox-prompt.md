# Phase 3 — Two-Way Anki Sync, `.apkg` Export, Firefox Parity (v3)

> **Agent instructions:** Read `00-context.md` first (authoritative). Phases 1–2 are
> merged. This phase is three independent-looking but ordered milestones: (A) two-way
> Anki sync, (B) `.apkg` export, (C) Firefox parity. Do A and B on Chrome first; do C
> last, as a cross-cutting port. This phase is the riskiest in the project — when in
> doubt, shrink scope and report, never silently degrade correctness.

---

## 1. Objective

1. **Two-way sync:** cards reviewed in desktop/mobile Anki update Wordhord's FSRS
   state, highlights, and stats; cards saved in Wordhord appear in Anki; reviews in
   Wordhord flow back to Anki.
2. **`.apkg` export:** offline fallback for users without AnkiConnect (Firefox-only
   users, or Anki not running), without corrupting their collection.
3. **Firefox MV3 parity:** the same feature set running on Firefox via WXT's
   `firefox` target, respecting Firefox's real lifecycle differences.

## 2. Non-goals

Offline translation (Phase 4), Bergamot/StarDict, mobile app, AnkiDroid direct API
(Android runs AnkiConnect-compatible backends differently — out of scope; document it).

---

# PART A — Two-way Anki sync

## A1. Sync model (design first, then implement)

**Files:** `src/adapters/anki/anki-connect-adapter.ts` (extend: `notesInfo`,
`findNotes`, `updateNoteFields`, `addNoteTags`), `src/adapters/anki/sync-engine.ts`,
`src/core/application/AnkiSyncService.ts` (extend), `src/entrypoints/background.ts`
(alarm wiring), options page sync section.

State handling — **read this carefully, it is the correctness core of the phase:**

1. **Identity.** An Anki note maps to a card iff `note.fields.Front === ankiFront(card)`
   (context § 5.1) AND the note lives in the profile's deck. Store matched
   `ankiNoteId` on the card. Orphaned notes (deck renamed, user deleted) → clear
   `ankiNoteId`, card stays local-only.
2. **Pull (Anki → Wordhord).** On each poll, `findNotes(deck, "*")` (or incremental:
   `added:1 day` + full pass every 24h), `notesInfo` on changed ids. For each note:
   - If no local card → create one: parse Front back into lemma+pos, Back into
     translations (our own format), ContextSentence/SourceURL into `context`, state
     `New`, fsrs from ts-fsrs defaults, `source: "anki"` (add `origin` field to
     VocabCard: `"web" | "anki" | "import"`).
   - If local card exists and note was reviewed more recently than our last review log
     → **adopt** the Anki side: convert Anki's review state to our model via the
     mapping below.
3. **Push (Wordhord → Anki).** Cards with `ankiNoteId === null` → `addNotes`
   (dedup via `findNotes` first, per Phase 1). Reviews: Wordhord reviews are pushed
   as *metadata*, not fake reviews — **do not fabricate Anki review timestamps.**
   Instead, when a card was reviewed in Wordhord since last sync and the user enables
   it (default ON, per-profile toggle "Push review grades to Anki"), recompute the
   card's FSRS schedule locally and **update the note's fields only** — Anki's own
   scheduling of that note is untouched unless the user turns on "adopt Wordhord
   schedule" (per-profile toggle, default OFF, which uses `setSpecificValueOfCard`
   only with explicit consent UI). State this asymmetry in the options page in plain
   language: Anki's scheduler remains authoritative for Anki-side intervals by default.
4. **Conflict rule (single rule, test exhaustively):** for each card, the side with
   the latest review-log timestamp wins for FSRS state; card content fields
   (translations, context) merge last-write-wins by `updatedAt`. If timestamps tie
   (same second), Anki wins (it is the older, more fragile system — bias toward it).
5. **Mapping Anki state → our model.** From `notesInfo` + `cardsInfo` of the note's
   first card: read Anki card `due`, `ivl`, `reps`, `lapsse?s` and queue. Map:
   queue `new` → our `New`; `learning`/`relearning` → `Learning`; `review` with
   `ivl >= 6` → `Known`; `ivl < 6` → `Learning`; suspended/buried → leave state,
   add no schedule. `Again` history is in Anki revlog — v3 does **not** pull Anki's
   full revlog (scope cut); we only need latest state. Document this cut.
6. **Polling.** `chrome.alarms`: period 5 min when the browser is "reading" (any
   content script active in last 10 min), 30 min otherwise. Respect MV3 minimum
   periods; if `chrome.alarms.create` clamps, log once. Poll = `version` ping +
   incremental pull. Alarm handler must be resilient: a failed poll never throws
   unhandled.
7. **User-visible states:** options page shows last sync time, per-profile toggle
   pair (pull / push grades), "Sync now" button, and a per-card sync badge in
   Collection ("synced", "pending push", "pull pending", "conflict resolved").

**Tests (the heart of this part):**
- `sync-identity.spec.ts`: Front round-trip (`lemma (pos)` parse/serialize, pos
  `other` round-trip, weird lemmas containing parentheses — decide escaping and test it).
- `sync-conflict.spec.ts`: the latest-timestamp rule — table-driven: newer local,
  newer anki, tie, no-reviews-on-one-side, card-created-on-both-sides-with-same-front
  (dedupe, keep earlier createdAt, merge surfaceForms).
- `anki-state-mapping.spec.ts`: every Anki queue/ivl combination from § A1.5 → our
  state; suspended → unchanged.
- `sync-engine.spec.ts`: mocked AnkiGateway — pull-creates card with `origin: "anki"`;
  push-creates note and stores id; orphaned note clears id; poll failure is swallowed
  and reported.

Commit: `feat(anki): two-way sync engine with conflict resolution and adaptive polling`.

---

# PART B — `.apkg` export

## B1. Implementation

**Files:** `src/adapters/anki/apkg-export-adapter.ts`, `src/shared/apkg/*` (schema
constants), dashboard Data page ("Export .apkg" button + progress state).

1. Use `sql.js` (Wasm SQLite compiled to JS) + `jszip` inside the **dashboard page**
   (not the service worker) so the Wasm CSP addition is scoped: add
   `'wasm-unsafe-eval'` to `extension_pages` CSP **in this phase only**, with a
   comment referencing this file. (If WXT supports per-page CSP or you can run
   sql.js from a bundled worker, prefer that and keep global CSP unchanged — report
   which you did.)
2. Build a minimal, valid Anki 2.1 `.apkg`:
   - `collection.anki2`: SQLite with Anki's schema (col, notes, cards, revlog, etc.).
     Copy the schema from Anki's published source (`anki/rsbackend`/pylib
     `collection.py` schema constant — fetch and record the source URL in
     `docs/APKG_SCHEMA.md`; do not guess column lists).
   - `media` JSON file (`{}`) at zip root.
   - Notes: our card fields → `WordhordBasic` model definition embedded in `col.models`
     (JSON in the `col` row); Front = identity front; deck = profile's Anki deck name.
   - GUIDs must be stable per card identity (deterministic from lemma+pos+lang, e.g.
     sha1 hex slice) so re-importing the same export updates rather than duplicates.
   - Cards: one card per note, due/ivl from local FSRS state.
3. Validate: after generation, re-open the produced file with sql.js and assert
   structural invariants (note count matches, schema tables exist, models JSON
   parses). Then a human-level test: import into real Anki and confirm counts +
   scheduling (include in acceptance script).

**Tests:** `apkg-export.spec.ts` — export N cards → reopen zip+sqlite → assert
schema, note count, Front fields, stable GUID across two exports, media file present;
failure path (Dexie error) → typed error, no partial file downloaded.

Commit: `feat(anki): offline .apkg export with validated schema and stable guids`.

---

# PART C — Firefox MV3 parity

## C1. Port work

**Files:** WXT config (add `firefox` target + AMO zip script), background lifecycle
shims, `docs/BROWSER_DIFFERENCES.md`.

1. WXT `firefox` target builds both; add `bun run build:firefox` and
   `bun run zip:firefox` (WXT's AMO-compliant source archive).
2. Background: Firefox MV3 uses **event pages**, not a persistent service worker.
   Audit every assumption:
   - No top-level long-lived state: move matcher automaton + Dexie handles into a
     lazy re-initializing module (rebuild on wake; automaton rebuild is fast by
     design, < 50 ms — this is where that decision pays off).
   - `chrome.runtime.getBackgroundPage` does not exist; everything already goes
     through messages — verify no SW-only API leaked in (`serviceWorker` globals,
     `chrome.offscreen` — which Firefox lacks entirely).
   - Alarms: Firefox MV3 supports `chrome.alarms`; re-test minimum periods, clamp
     per browser at runtime, record in docs.
3. Permissions: `host_permissions` for `127.0.0.1:8765` behaves the same;
   `optional_host_permissions` is supported (webRequest-independent) — verify and
   note differences. AnkiConnect CORS: `moz-extension://<uuid>` origins — the CORS
   snippet UX must show the actual runtime origin
   (`browser.runtime.getURL("/")`) for Firefox builds instead of the wildcard.
4. Content script: `all_frames`, `caretPositionFromPoint` (Firefox-native; keep
   the Chrome fallback), CSS Custom Highlight API (Firefox 140+ — feature-detect and
   degrade per Phase 1 table), Shadow DOM UI via WXT's Firefox-safe mounting.
5. Popup/options/dashboard: verify Tailwind v4 + Svelte 5 build outputs run in
   Firefox (no Chromium-only CSS/APIs; audit `backdrop-filter` — supported).
6. Add a tiny cross-browser shim module (`src/shared/browser.ts`) wrapping
   `chrome.*` vs `browser.*` if WXT's `browser` polyfill does not already cover it —
   prefer WXT's; do not add webextension-polyfill unless actually needed.
7. `docs/BROWSER_DIFFERENCES.md`: table of every behavioral difference you handled,
   with file references.

**Tests:** all existing suites run unchanged (they must — that is the point of the
ports). Add `cross-browser.spec.ts` asserting no module references
`chrome.offscreen` or `serviceWorker` globals directly (regex import scan).

Commit: `feat(firefox): event-page lifecycle, per-origin cors ux, full parity build`.

## C2. Firefox-specific failure modes

| Failure | Behavior |
|---|---|
| Event page killed mid-sync | Sync is idempotent per design; next wake re-syncs; log once |
| `browser.runtime` message port closed on sleep | Typed `PortClosedError` → retry once → surface in popup |
| Highlight API missing (Firefox < 140) | Existing degradation path from Phase 1 |
| AnkiConnect CORS on Firefox | Show real `moz-extension://` origin snippet per § C1.3 |

## C3. Acceptance script (manual, include results)

1. Chrome: run a 30-minute sync soak (grade cards in Anki, save words in browser,
   grade in dashboard) → states converge, no duplicate notes, conflict rule
   demonstrably followed in 3 seeded tie/older/newer cases.
2. `.apkg`: export → import into real Anki → note count matches, cards schedulable,
   re-export → Anki import updates instead of duplicating (stable GUID proof).
3. Firefox: load `bun run build:firefox` output via `about:debugging` — full Phase 1
   acceptance script passes again on Firefox; AMO zip builds; docs table complete.
4. `bun run test`, `typecheck`, `lint`, both builds pass.

**Final DoD** = global DoD + this script. If any sync-conflict or schema decision
changed versus this prompt, document it in the final report — those are exactly the
places where silent drift becomes data loss.
