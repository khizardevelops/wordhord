# Wordhord — Shared Context (read this before any phase prompt)

> **How to use this pack:** You are an AI coding agent. The human will give you one phase
> prompt at a time (01 → 02 → 03 → 04). Always load this file (`00-context.md`) together
> with the phase prompt. This file is the **authoritative source** for the data model,
> architecture rules, security rules, and the Definition of Done. If a phase prompt and
> this file conflict, this file wins — then report the conflict to the human instead of
> silently picking one.

---

## 1. Product

**Wordhord** is an open-source, local-first, browser-extension language-immersion tool
(inspired by Masterlingo). While the user reads any web page in a language they are
learning, the extension:

1. Highlights saved vocabulary on the page (yellow = saved/not due, emerald = due for review).
2. Lets the user select any word/short phrase, translate it, and save it as an SRS flashcard.
3. Supports inline spaced-repetition review (Again / Good / Easy, FSRS scheduling).
4. Syncs with desktop Anki via AnkiConnect (one-way push in v1, two-way in v3).
5. Offers a companion dashboard with dedicated review, collection management, and stats.

**Hard principles:**

- **Local-first.** All user data lives on-device (IndexedDB). No backend. No accounts. No telemetry.
- **Client-side rendered, as much as possible.** Everything the user sees is rendered by
  the extension itself (content-script overlays, extension pages). Zero server-rendered surfaces.
- **Bring Your Own Keys (BYOK).** For anything requiring an external service (LLM
  translation, TTS), the user configures their own provider endpoint + API key in
  Settings. The extension ships with no keys and never proxies requests.
- **Zero-mutation page rendering.** Never inject `<span>` wrappers into host DOM. Use the
  CSS Custom Highlight API (`CSS.highlights` + `Range` + `::highlight()`) for all in-page marking.
- **Prod-ready from the first commit.** Strict TypeScript, tests, error states, and clean
  encoding. No "scaffold now, fix later".

## 2. Tech stack (pin exact versions at install time)

| Concern | Choice | Notes |
|---|---|---|
| Extension framework | **WXT** (Vite-based) | Targets: `chrome` in v1–v2; add `firefox` in v3 |
| UI framework | **Svelte 5** (Runes only: `$state`, `$derived`, `$effect`) | No legacy stores |
| Styling | **Tailwind CSS v4** + `shadcn-svelte` (Bits UI) | Glass design system (§ 9) |
| Local DB | **Dexie.js** (IndexedDB) | Cards, review logs, language profiles |
| Settings | `chrome.storage.local` | Lightweight flags + BYOK config. **Never** `chrome.storage.sync` for keys |
| FSRS scheduling | **`ts-fsrs`** (official open-spaced-repetition TS implementation) | Rust/Wasm scheduler is explicitly banned |
| Page matching | **Pure TypeScript Aho-Corasick** (hand-rolled, in-repo) | No Rust, no Wasm in v1. Port stays swappable (§ 4) |
| Tests | **Vitest** (+ `fake-indexeddb` for Dexie tests) | Every phase |
| Language | TypeScript `strict: true` | No `any` without a written justification comment |

**Version policy:** when installing, resolve the latest stable version of each dependency,
then pin the exact resolved version in `package.json`, and record the resolved set in
`docs/VERSIONS.md` with install date. Do not float ranges. Do not upgrade dependencies
mid-phase without telling the human.

## 3. Repository layout (hexagonal)

```
src/
├── core/                          # HEXAGON CENTER — zero knowledge of chrome.*, Dexie, fetch, Svelte
│   ├── domain/                    # Entities, value objects, pure functions
│   ├── ports/                     # Inbound + outbound interfaces
│   ├── application/               # Use-case interactors (implement inbound ports)
│   └── matching/                  # Pure-TS Aho-Corasick + text normalization (no deps)
├── adapters/                      # DRIVEN adapters (implement outbound ports)
│   ├── persistence/               # DexieVocabRepository
│   ├── anki/                      # AnkiConnectAdapter (v1), ApkgExportAdapter (v3), AnkiTwoWaySync (v3)
│   ├── translation/               # ChromeBuiltinTranslator, ByokOpenAiTranslator
│   ├── tts/                       # SpeechSynthesisTts (v2), ByokOpenAiTts (v2)
│   └── settings/                  # ChromeStorageSettingsAdapter
├── shared/                        # Message protocol types, result types, pure utils (importable by all layers)
├── entrypoints/                   # DRIVING adapters (WXT entrypoints)
│   ├── background.ts              # Composition root (DI), message router, owns matcher + DB
│   ├── content/                   # index.ts + overlay/ (Svelte 5 Shadow DOM popover)
│   ├── popup/                     # Toolbar popup
│   ├── options/                   # BYOK + AnkiConnect settings (v1)
│   └── dashboard/                 # Full-tab companion app (v2)
└── ui/                            # Shared Svelte 5 design-system components (v2 expands this)
```

**Architecture rules the agent must not break:**

- `src/core/**` must not import `chrome`, `browser`, `dexie`, `svelte`, `wxt`, `fetch`-using
  modules, or anything under `adapters/` or `entrypoints/`. CI (or a pretest script) should
  lint-import-check this; if tooling is awkward, add a Vitest test that fails on such imports.
- All external I/O (IndexedDB, AnkiConnect HTTP, translation providers, storage) goes through
  an outbound port interface defined in `core/ports/`.
- `entrypoints/background.ts` is the **single composition root**: it constructs adapters and
  injects them into use-case interactor constructors. No other file constructs adapters.
- The background script is the **single writer** for IndexedDB and the single owner of the
  matcher automaton. Content scripts never touch Dexie or fetch directly.

## 4. Ports (outbound) — stable signatures

```ts
// core/ports/MatcherEnginePort.ts
interface MatcherEnginePort {
  /** Rebuild the automaton from the given patterns (lemma::pos keys + surface variants). */
  setPatterns(patterns: string[]): void;
  /** Find all matches in text. Returns [start, end) offsets into the ORIGINAL text. */
  findMatches(text: string): Array<{ start: number; end: number }>;
}

// core/ports/VocabRepositoryPort.ts
interface VocabRepositoryPort {
  getCard(id: string): Promise<VocabCard | null>;
  findCardByIdentity(languageProfileId: string, lemma: string, pos: string): Promise<VocabCard | null>;
  listCards(languageProfileId: string): Promise<VocabCard[]>;
  dueCards(languageProfileId: string, now: Date): Promise<VocabCard[]>;
  putCard(card: VocabCard): Promise<void>;
  deleteCard(id: string): Promise<void>;
  listReviewLogs(cardId: string): Promise<ReviewLog[]>;
  appendReviewLog(log: ReviewLog): Promise<void>;
  /** v3 sync support */ getAllBlobs(): Promise<ExportBlob>;
  /** v3 sync support */ replaceAllFromBlob(blob: ExportBlob): Promise<void>;
}

// core/ports/TranslatorPort.ts
interface TranslatorPort {
  /** Returns ranked senses, e.g. [{ pos: "verb", glosses: ["remover", "desprender"] }] */
  translate(text: string, sourceLang: string, targetLang: string): Promise<Sense[]>;
  readonly name: string; // shown in UI + used for fallback ordering
  isAvailable(): Promise<boolean>;
}

// core/ports/TtsPort.ts            (introduced in v2)
// core/ports/AnkiGatewayPort.ts
interface AnkiGatewayPort {
  ping(): Promise<"ok" | "cors" | "down" | "unknown">;
  findNotes(deck: string, frontExact: string): Promise<number[]>;
  canAddNotes(deck: string, fronts: string[]): Promise<boolean[]>;
  addNotes(notes: NewAnkiNote[]): Promise<Array<number | null>>;
  notesInfo(ids: number[]): Promise<AnkiNoteInfo[]>;   // v3
  deckNames(): Promise<string[]>;                      // v2 settings UI
}
```

## 5. Data model (authoritative — implement exactly this)

### 5.1 VocabCard

```ts
type CardState = "New" | "Learning" | "Known" | "Forgotten";
type Pos = "noun" | "verb" | "adjective" | "adverb" | "phrase" | "other";

interface VocabCard {
  id: string;                      // uuid v7
  languageProfileId: string;
  /** NFC, lowercased, trimmed lemma — the dictionary headword */
  lemma: string;
  /** Part of speech. IDENTITY KEY is (languageProfileId, lemma, pos). */
  pos: Pos;
  /** Surface forms actually seen on pages, for matching only (e.g. "Bank", "banks", "banked") */
  surfaceForms: string[];
  /** User-selected translations in native language, ranked */
  translations: string[];
  /** Sense picked at save time if the translator returned several (informational, not identity) */
  senseNote?: string;
  context: { sentence: string; sourceUrl: string; sourceTitle: string; capturedAt: string };
  state: CardState;
  fsrs: FSRSCardData;              // whatever ts-fsrs needs persisted (due, stability, difficulty, last_review, reps, lapses, state)
  ankiNoteId: number | null;
  createdAt: string;               // ISO 8601 UTC
  updatedAt: string;
}
```

- **Identity = (languageProfileId, lemma, pos).** "bank (noun)" and "bank (verb)" are two
  cards. Enforce uniqueness with a Dexie compound unique index.
- **State machine (domain logic, unit-test in plain TS):**
  - `New` → first review → `Learning` (if interval < 6 days) or `Known` (if interval >= 6 days).
  - `Known` + grade `Again` → `Forgotten`.
  - `Forgotten` + review → `Learning`/`Known` by the same interval rule.
  - `New`/`Learning` + grade ≥ Good with interval >= 6 days → `Known`.
- **FSRS mapping (ts-fsrs):** `Again→Rating.Again`, `Good→Rating.Good`, `Easy→Rating.Easy`.
  Map ts-fsrs `State.New/Learning/Review/Relearning` onto our `CardState` via the interval rule above.
  Always compute scheduling through `ts-fsrs` — never hand-roll FSRS math.
- **Anki dedup key = `Front` field, built as `lemma (pos)`** (drop the ` (pos)` suffix only
  if pos is `other`/unknown). Example: `bank (noun)`, `correr (verb)`.

### 5.2 LanguageProfile

```ts
interface LanguageProfile {
  id: string; targetLang: string;   // BCP-47, e.g. "es", "de"
  nativeLang: string;               // BCP-47
  active: boolean;                  // at most one active at a time
  ankiDeck: string;                 // default: `LanguageImmersion::{targetLang}`
  createdAt: string;
}
```

### 5.3 ReviewLog

```ts
interface ReviewLog {
  id: string; cardId: string; grade: "Again" | "Good" | "Easy";
  reviewedAt: string;            // ISO UTC
  prevState: CardState; newState: CardState;
  scheduledIntervalDays: number;
  source: "inline" | "dashboard" | "anki-sync";  // anki-sync added in v3
}
```

### 5.4 Dexie schema v1 (version 1 — additive migrations only in later phases)

```
profiles:  "id, targetLang, active"
cards:     "id, languageProfileId, [languageProfileId+lemma+pos], state, fsrs.due, updatedAt"
reviewLogs: "id, cardId, reviewedAt"
```

### 5.5 Settings (chrome.storage.local, NOT sync)

```ts
interface ExtensionSettings {
  activeProfileId: string | null;
  siteToggles: Record<string, boolean>;        // hostname -> enabled
  highlight: { savedColor: string; dueColor: string; enabled: boolean };
  byok: {
    translation: ByokProviderConfig | null;    // null => not configured
    tts: ByokProviderConfig | null;            // used from v2
  };
  builtinTranslatorEnabled: boolean;
}
interface ByokProviderConfig {
  kind: "openai-compatible";
  label: string;              // user-facing, e.g. "DeepSeek", "OpenRouter"
  baseUrl: string;            // e.g. https://api.deepseek.com/v1
  apiKey: string;             // stored in chrome.storage.local ONLY
  model: string;
  /** extra headers, e.g. OpenRouter's HTTP-Referer/X-Title if user wants them */
  extraHeaders?: Record<string, string>;
}
```

## 6. BYOK model (authoritative)

Supported out of the box for **any OpenAI-compatible endpoint**:

- OpenAI: `https://api.openai.com/v1`, models like `gpt-4o-mini`
- DeepSeek: `https://api.deepseek.com/v1`
- OpenRouter: `https://openrouter.ai/api/v1`
- Any self-hosted / custom endpoint exposing `POST {baseUrl}/chat/completions`

**Rules:**

1. Keys are entered in the options page, stored in `chrome.storage.local`, **never** in
   `chrome.storage.sync`, never logged, never included in error reports, and displayed
   masked (`sk-…abcd`).
2. All provider HTTP calls are made **only** from the background script. Content scripts
   ask the background via the message protocol.
3. Network egress to a user-configured provider uses **optional host permissions**:
   manifest declares `"optional_host_permissions": ["https://*/*"]`; when the user adds a
   provider, request permission for that specific origin (e.g. `https://api.deepseek.com/*`)
   via `chrome.permissions.request()`. Explain in the UI why the permission is needed.
4. All BYOK calls use `AbortController` with a 30s timeout, one retry on network error with
   exponential backoff, and map HTTP 401/403 to a "check your API key" state, 429 to a
   "rate limited" state.
5. Translation request template (system prompt):

```
You are a dictionary API. For the given {sourceLang} text, return JSON:
{"senses":[{"pos":"noun|verb|adjective|adverb|phrase|other","glosses":["translation in {targetLang}", ...]}]}
Rules: 1-4 senses max; 1-4 glosses per sense; glosses must be natural {targetLang};
include the part of speech; if the text is a phrase, return one sense with pos "phrase".
```

   Use `response_format: {"type":"json_object"}` when the provider supports it; otherwise
   parse defensively (strip code fences, find first `{`/last `}`), and on parse failure
   surface a translation error state, never crash.

## 7. Security & privacy rules

- CSP: do **not** add `wasm-unsafe-eval` in v1/v2 (no Wasm). If v3's `.apkg` (sql.js)
  needs it, add it only in the v3 phase with a comment.
- Never fetch anything except: AnkiConnect at `http://127.0.0.1:8765` and the user's
  configured BYOK origins.
- The content script must not leak page content anywhere: page text goes only to the
  background worker; page text is only ever sent off-device if the user explicitly
  requests a translation from their own configured provider.
- No analytics, no remote code, no eval.

## 8. Performance budgets (end-to-end, not just the matcher)

| Operation | Budget | Measured how |
|---|---|---|
| Matcher call (10k patterns, 50k-token page text) | < 5 ms | Vitest perf test |
| Automaton rebuild (10k patterns) | < 50 ms, off the scan path, debounced 2 s after last save | Vitest perf test |
| Page scan pipeline (content→bg→content, 50k-token page) | < 50 ms on a 2019 laptop | manual dev-tools timing log |
| Popover open | < 5 ms perceived; no WebGL in content overlays | manual |
| Dashboard cold start | < 1.5 s to interactive | manual |

Scan safety valve: pages whose extracted text exceeds **150,000 characters** are skipped
(silent; popup shows "page too large — not scanned"). Frames: process all frames
(`all_frames: true`); each frame scans independently, top frame is not special.

## 9. Design system (glass tokens)

**v1/v2 ("core glass") tokens — define as Tailwind v4 CSS variables in `ui/theme.css`:**

```
--glass-bg-light: rgba(255,255,255,0.72);        --glass-bg-dark: rgba(24,24,27,0.72);
--glass-border-light: rgba(255,255,255,0.45);    --glass-border-dark: rgba(255,255,255,0.10);
--glass-blur: 20px;  --glass-saturate: 160%;
--shadow-glass: 0 12px 32px -8px rgba(15,23,42,0.12);
--specular-top: inset 0 1px 0 0 rgba(255,255,255,0.6);
```

- Floating popovers/cards: `backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate))`,
  translucent surface + hairline border + specular top inset + soft shadow. **No harsh
  black shadows, no opaque color blocks, no Material-style ripples.**
- Metadata/numbers (intervals, FSRS stability, counts): `JetBrains Mono` or `Geist Mono`.
- Highlight palettes (in `content`, injected via a `<style>` in the page for
  `::highlight()` rules):
  - `::highlight(ml-saved)`: `background-color: rgba(250,204,21,0.24); text-decoration: underline; text-decoration-color: rgba(234,179,8,0.65); text-decoration-thickness: 1.5px;`
  - `::highlight(ml-due)`: `background-color: rgba(52,211,153,0.24); text-decoration: underline; text-decoration-color: rgba(16,185,129,0.75); text-decoration-thickness: 1.5px;`
- Full aesthetic (Svelte Bits `GradientWaves`/Aurora, animated counters) is **v2 only**;
  keep content overlays shader-free in every phase.

## 10. Coding, testing, and delivery standards

- **Encoding:** every file is UTF-8, LF line endings. Never produce mojibake. Em-dashes
  and box-drawing characters are fine in UTF-8; if you ever see `вЂ”`/`в”Ђ`-style garbage,
  stop and tell the human.
- **No placeholders.** No `TODO`, `XXX`, `【…】`, "not implemented yet", or empty function
  bodies in delivered code. If something genuinely cannot be finished, say so explicitly
  in the final report instead of hiding it.
- **Conventional Commits** (`feat:`, `fix:`, `test:`, `chore:`, `docs:`) — one commit per
  milestone below, so the human can bisect.
- **Tests:** every phase lists named Vitest specs. All must pass before you declare done.
  Run `bun run test`, `bun run typecheck`, `bun run lint` and include the actual output summary in
  your final report.
- **Failure-mode policy:** every feature that depends on an external dependency (IndexedDB,
  AnkiConnect, Translator, BYOK provider, oversized page) must implement a defined
  degraded state from the phase's failure-mode table. Sunny-day-only code is not done.
- **Accessibility (all UI, especially content overlays):** `role="dialog"` +
  `aria-label` on popovers; `Esc` closes; focus moves into the popover on open and returns
  to the previously focused element on close; Tab cycles within the popover while open;
  all interactive elements keyboard-reachable; visible focus ring that survives the glass aesthetic.
- **Definition of Done (global, every phase):**
  1. All listed files created, no stubs; 2. all named tests pass; 3. `bun run build` succeeds
  for the current phase's browser target; 4. the extension loads unpacked in that browser
  and the phase's manual acceptance script passes; 5. `docs/VERSIONS.md` updated;
  6. final report lists: what was built, test output, any deviations from this context
  file, and any known gaps.

## 11. Phase map and standing non-goals

| Phase | File | Adds | Explicitly NOT in this phase |
|---|---|---|---|
| 1 (MVP) | `01-mvp-prompt.md` | Chrome MV3: domain+FSRS, JS matcher, scanning+highlights, popover, inline review, one-way AnkiConnect push, BYOK translation, options page, popup | Firefox, dashboard, two-way sync, `.apkg`, offline/Bergamot, BYOK TTS, stats |
| 2 | `02-dashboard-prompt.md` | Dashboard app: dedicated review, collection, stats, import/export JSON+CSV, full glass design + GradientWaves, BYOK TTS | Firefox, two-way sync, `.apkg`, offline translation |
| 3 | `03-anki-sync-firefox-prompt.md` | Two-way Anki sync, `.apkg` export, Firefox parity | Offline translation |
| 4 | `04-offline-translation-prompt.md` | Offline/on-device translation for browsers without the builtin Translator | — |

Standing non-goals for the whole project: user accounts, server components, telemetry,
multi-user sync, mobile browsers, PDF-viewer support.
