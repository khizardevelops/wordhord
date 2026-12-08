# Offline translation — decision memo (Phase 4, Part A)

Status: **approved by the human on 2026-12-08**. Part B may proceed under the sign-off below
(`docs/prompts/inception/04-offline-translation-prompt.md` § Part A).

Every size and coverage number below was measured on this machine on 2026-12-07 from the
real dumps, not estimated; each claim carries a URL. §3.2 is measured on the first 59 % of
the 3.4 GB English dump (2.05 M records) and says so; the extrapolation is stated and does
not change the recommendation.

## Human sign-off (2026-12-08)

The human approved the memo with the following binding changes. Where the text below predates
this sign-off and says otherwise, **this section wins**.

1. **Project license is AGPL-3.0.** Wordhord is now copyleft under `AGPL-3.0-only`. Update
   `LICENSE`, `package.json`, `README.md` and `docs/LICENSES.md`. Do **not** avoid GPL-3.0
   dependencies or data out of copyleft fear — linguistic accuracy is the top priority.
2. **Yomitan's GPL-3.0 deinflection tables may be adopted.** GPL-3.0 is compatible with an
   AGPL-3.0 work under GPLv3 §13 / AGPLv3 §13; the combined work is AGPL-3.0. Adapt Yomitan's
   mature, community-tested rule tables (24 languages, including `es`, `fr`, `de`, `ru`)
   instead of hand-writing ~120 Spanish rules. Keep attribution and notices.
3. **Scope:** ship **C + B for `es↔en` first**. Keep Bergamot NMT (A) deferred per §6.4.
4. **Multi-word expressions:** the lexicon pipeline must preserve compound headwords
   (`high school`, `crème de la crème`), and selection/click handling must snap to the longest
   matching multi-word entry. `Alt` + drag still forces any custom selection as one `phrase`.
5. **Bundling is allowed within reason.** Bundle compact deinflection tables and optionally the
   ~1.9 MB `es↔en` starter pack if it keeps the build lean. Keep larger/multi-language packs as
   optional on-demand downloads so the extension never bloats to 50+ MB.
6. **Hosting:** additional/large packs and `manifest.json` live on **GitHub Releases** as
   proposed.
7. **Pack framing:** publish standalone packs under **CC BY-SA 4.0** with full
   Wiktionary/Kaikki and Tatoeba attribution plus a `NOTICE`.
8. **Coverage floor:** ship the **full 22.8k-lemma `es→en` pack** — do not trim to 20k.
9. **Tier order:** default **"Prefer offline dictionary" to ON** when a pack exists for the
   active pair, and **skip BYOK automatically** when `navigator.onLine === false`.
10. **Next pairs:** prioritize **`fr↔en`, `de↔en`, `ru↔en`** using Yomitan's tables and the same
    Kaikki/Tatoeba pipeline.
11. **Start Stage 1** (`phase-4-builtin-honesty`) now: Solution C — availability states,
    progress, consent, and an e2e check.

## TL;DR — three workstreams, build two

| # | Workstream | Size on disk | Effort | Works on Firefox? | Verdict |
|---|---|---|---|---|---|
| **C** | Make Chrome's builtin `Translator` honest: real availability states, model-download progress, consent | 0 (Chrome's own) | 1.5–2 days | no (Chromium only) | **Do it first** — cheapest quality tier, currently fails with a bare error |
| **B** | Per-language **dictionary + example-sentence pack**, downloaded only when the user opts into that pair | 0.7 MB (es→en) / 1.2 MB (en→es) | ~10 days for es↔en | **yes** | **Do it** — fits the product (senses + POS + examples), tiny, no network, no key |
| **A** | On-device **NMT** (Mozilla's Bergamot wasm + MPL-2.0 models) | 34 MB per direction | 10–14 days + spike | yes, with caveats | **Defer** until sentence-level translation is a product requirement |

**Recommendation:** ship **C**, then **B** for the first pair, and keep **A** behind a
written decision that a spike must unlock. A is technically achievable — I verified the engine
and model licenses — but it is 50× the size of B, it is worse than B at the thing Wordhord
actually does, and it costs a week more.

## 0. The constraint that decides this

Wordhord does not translate paragraphs. It translates **one word (or short phrase) inside a
sentence**, and the card stores a lemma, a part of speech, a list of senses, and the example
sentence. Machine translation collapses that to a single string; a dictionary preserves exactly
the four fields the card needs.

| | Dictionary pack (B) | NMT (A / builtin) |
|---|---|---|
| Output for `banco` | `nm. bench; bank; …` (POS-tagged, several senses) | one string, context-dependent |
| Senses column in the popover | filled | one candidate |
| Example sentence | included (Wikimedia examples) | not included |
| Cost | 0.7–1.2 MB | 34 MB |
| Latency | < 1 ms warm | 100–400 ms warm |

Council-of-war conclusion: **B is the primitive the product wants; A is the primitive a
paragraph translator wants.** C is worth doing because it is nearly free and gives Chromium
users a better tier than both.

## 1. What the browser and the OS already give us — and what they legally cannot

| Surface | Runs where | Key needed | Firefox | What it costs us | Verdict |
|---|---|---|---|---|---|
| Chrome/Edge `Translator` API | on-device models Chrome downloads | no | **absent** ([caniuse](https://caniuse.com/wf-translator): unsupported through 164) | 0 | Keep, make it honest (C) |
| Firefox built-in Translations (Bergamot) | on-device, inside the browser | no | yes, in the URL bar only | 0 | **Unreachable from an extension** — there is no WebExtension API; the engine and models live in Gecko internals + Remote Settings ([Fx source docs](https://firefox-source-docs.mozilla.org/toolkit/components/translations/resources/01_overview.html)) |
| Bergamot **wasm + models, shipped by us** | extension worker/page | no | yes (SIMD required, Fx/documented) | 5.24 MB engine + 34 MB/pair | Legal (MPL-2.0), see §6 (A) |
| OS/browser TTS via `speechSynthesis` | user's OS voices | no | yes | 0 | Already used; filter to `localService` voices (§3.5) |
| Chrome `tts` extension API | Chrome only | no | absent | 0 | Not worth a second code path |
| BYOK text/audio providers | vendor servers | yes | yes | user's quota | Already built; stays tier 1 |
| Google's network TTS voices (`Google US English`) | Google servers | no | n/a | text leaves the device | Allowed by the browser, but not "offline" — must be labelled |

**Direct answer to the Mozilla question:** we cannot call Firefox's own translation, because
Firefox exposes no extension API for it (the engine is `browser.translations`, chrome-privileged,
and the UI is the URL-bar panel). We *can* legally do the next best thing: use the exact same
engine (`bergamot-translator`, MPL-2.0) and the exact same model files (MPL-2.0) ourselves.
That is option A — real, but it is a 34 MB per-direction download and a week of plumbing.

## 2. Prior art — how the mature tools solved it

| Project | Model | What we take |
|---|---|---|
| **Yomitan** | Ships **zero** dictionaries. The user installs per-language packs (zip of `term_bank_*.json` + `index.json`), which are indexed into IndexedDB. Deinflection is a per-language suffix-rule table (`ext/js/language/{lang}` — 24 languages, including `es`, `fr`, `de`, `ru`). | Pack-manifest + per-language install UX; **adapt Yomitan's GPL-3.0 deinflection tables** (compatible with this AGPL-3.0 project under GPLv3 §13 / AGPLv3 §13; see §5.4 and the sign-off). |
| **Migaku** | Installation wizard per target language; supports Yomichan-format and its own JSON format; frequency lists and **conjugation data are separate optional installs** and are not available for every language. | Nothing is bundled per-language by default; "not available for this pair" must be a first-class UI state, not an error. |
| **TranslateLocally / Linguist (MV3)** | Bergamot wasm loaded from extension resources (`bergamot-translator-worker.wasm`), no special headers, MPL-2.0. | Proof that A is buildable in an MV3 extension without `SharedArrayBuffer` headers (§6.3). |
| **Firefox itself** | One-to-one single-direction models, **pivot through English** when a direct pair is missing (es→fr = es→en→en→fr), CLD2 for detection, SSE4.1 SIMD required. | Do not build an N×N model matrix; pivot on English, and refuse to run without SIMD. |

Common shape of every successful project: **one small pack per language pair, installed on
demand, versioned, and removable.** Nobody ships all languages. That is exactly the policy in
the brief and in this memo.

## 3. Measured data (this machine, 2026-12-07)

### 3.1 Spanish → English glossary

Source: Kaikki's Spanish extract, `es-extract.jsonl.gz`, 103,226,090 B (
<https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz>), a Wiktextract render of the
Spanish Wiktionary.

| Metric | Value |
|---|---|
| Records in dump | 1,016,609 |
| Distinct `word+pos` lemmas | 975,861 |
| Lemmas with ≥1 English translation | **22,818** |
| Compact `{lemma: [glosses]}` JSON | 2.02 MB |
| … gzip -9 | **0.71 MB** |
| … Brotli | 0.54 MB |

Coverage against a real frequency list ([hermitdave/FrequencyWords es_50k](https://github.com/hermitdave/FrequencyWords)),
stop-word noise included:

| Word range | Covered |
|---|---|
| Top 1,000 | 537 (53.7 %) |
| Top 5,000 | 2,007 (40.1 %) |
| Top 20,000 | 5,338 (26.7 %) |
| Top 50,000 | 8,904 (17.8 %) |

The misses at the top are function words (`a`, `es`, `un`) that no learner saves, so effective
vocabulary coverage is higher than 53 %; but this is **not** a general-purpose translator and
the UI must say so.

### 3.2 English → Spanish glossary

Source: Kaikki's English JSONL, 3,431,211,190 B (
<https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl>; the dedicated
`en-extract` file no longer exists — 404).

| Metric | Value |
|---|---|
| Records analysed | 2,050,000 (**59 %** of the 3.4 GB dump; the rest was still downloading) |
| Lemmas with ≥1 Spanish translation | **47,471** |
| Compact JSON | 1.78 MB |
| … gzip -9 | **0.70 MB** |
| … Brotli | 0.55 MB |
| Coverage: top 1k / 5k / 20k / 50k English words | **82.1 % / 69.6 % / 53.4 % / 38.5 %** |

A full pass extrapolates to ~80 k lemmas and **~1.2 MB gzipped** — still two orders of
magnitude under the 15 MB budget, and the coverage figures are already a lower bound
(later records are rarer words, so they add little to the top-50k hit rate).

### 3.3 Example sentences (the part that makes cards good)

| Source | Size | License | Yields |
|---|---|---|---|
| Wikimedia examples inside the Spanish extract | 0 (already in 3.1) | CC BY-SA 4.0 | **18,638 Spanish lemmas** with ≥1 example |
| [Tatoeba](https://tatoeba.org/en/downloads) `spa` sentences + `spa-eng` link table | 9.55 MB + 1.76 MB (bz2) | **CC BY 2.0 FR** | word-aligned es/en sentence pairs, independent of Wiktionary |

Both are offline-buildable into the same pack; Tatoeba is the fallback when Wiktionary has no
example for a lemma.

### 3.4 NMT pack (for option A)

| Component | Size | License |
|---|---|---|
| `bergamot-translator-worker.wasm` + JS (release `latest`, 2023-09-20) | 5.24 MB + 0.08 MB | **MPL-2.0** |
| Model `es→en` (`model.esen.intgemm.alphas.bin.gz`) | 23.3 MB gz (31.6 MB raw) | MPL-2.0 ([mozilla/translations](https://github.com/mozilla/translations) LICENSE) |
| Lexical shortlist `lex.50.50.esen.s2t.bin.gz` | 2.54 MB | same |
| SentencePiece `vocab.esen.spm.gz` | 0.41 MB | same |
| **Total per direction** | **≈ 34 MB** (+ 2.5 MB slack) | |

Registry coverage: 118 pairs declared, **52 released into English, 56 released from English**;
`ja→en` and `zh→en` are not released in English→X form (CJK models are X→en only), so a
Japanese learner would need a pivot through English. Sizes are uniform at 34.1 MB (46.3 MB for
CJK pairs), from the [Firefox model registry](https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json).

### 3.5 Licensing audit

| Asset | License | What it obliges us to do |
|---|---|---|
| Wiktionary text (via Kaikki) | **CC BY-SA 4.0** + GFDL ([Wikimedia legal](https://dumps.wikimedia.org/legal.html)) | Credit, link the license, **indicate changes**, and license the derived pack under CC BY-SA 4.0. Applies to the data files, **not** to the extension's source. |
| Wiktextract tooling | MIT | nothing |
| Tatoeba sentences | CC BY 2.0 FR | credit, link license |
| Bergamot engine + Firefox models | MPL-2.0 | keep license text with the wasm/models; no copyleft on our code |
| FreeDict `spa-eng` | **GPL-2.0-or-later** | would force GPL on the bundle → **rejected** (4,502 headwords, last updated 2018 — not worth it) |
| Yomitan rule tables | **GPL-3.0** | **may adapt** into this AGPL-3.0 project under GPLv3 §13 / AGPLv3 §13; keep copyright notices and attribution (§5.4, `docs/LICENSES.md`) |
| Chrome's network TTS voices | Google service terms | only usable through the browser; text leaves the device → must be disclosed, never called "offline" |

The practical consequence: the project itself is **AGPL-3.0**, so GPL-3.0 tables are
compatible and may be adapted. Our packs are data, published under CC BY-SA 4.0, downloaded at
runtime — so the pack's ShareAlike is satisfied by the pack files carrying the license and a
NOTICE, independent of the application's AGPL-3.0 source.

## 4. Solution C — make the builtin path honest (1.5–2 days)

Today `chrome-builtin-translator.ts` calls `availability()` and then `create()`, which silently
downloads a model and can take minutes; failures surface as "The model … does not exist",
exactly the bug that started this thread.

Changes:
1. `availability()` mapped to four UI states — `unavailable` (with *why*), `downloadable`,
   `downloading`, `available`; never call `create()` from a read-only path.
2. Use `Translator.create({ monitor(m) { m.addEventListener('downloadprogress', …) } })` and
   show a real progress bar with MB and a Cancel button in Settings.
3. First use asks for consent: "Chrome will download a ~xx MB Spanish model from Google.
   Chrome manages and can delete it. Continue?"
4. On browsers without the API, the Settings card links straight to the offline pack section
   instead of showing a dead toggle.
5. Add an end-to-end check to `.cache/e2e.mjs`: the card must render a state, never a raw error
   string from the platform.

Effort: 1.5 days code + 0.5 day harness/test.

## 5. Solution B — per-language dictionary + sentence pack (recommended core)

### 5.1 Pack format (versioned, boring on purpose)

```
pack/<src>-<tgt>.json   { "schema": 1, "pair": "es-en", "built": "2026-12-07",
                          "source": "Wiktionary 2026-11-01 via Kaikki; Tatoeba 2026-12-05",
                          "license": "CC BY-SA 4.0", "lemmas": { "banco": [
                            { "pos": "nm", "glosses": ["bench","bank"] },
                            { "pos": "nm", "glosses": ["bank (institution)"],
                              "examples": [{"es":"Fui al banco.","en":"I went to the bank."}] } ] } }
```

Rules: keys are NFC-lowercased lemmas; values are an array of POS-grouped senses; examples are
attached only to the sense they illustrate; the file is sorted so a rebuild diff is reviewable.

### 5.2 Build pipeline (reproducible, in-repo script)

`scripts/build-lexicon.ts` (Node, bun-runnable): stream the `.jsonl.gz` → keep entries whose
`translations[].code === target` → merge by lemma+pos → attach examples (Wiktionary first,
Tatoeba second) → write JSON → gzip → print `{lemmas, rawBytes, gzBytes, sha256}`. Pinned dump
date and Kaikki page hash are written into the pack header so a pack is auditable. Runs offline;
never part of the extension bundle.

### 5.3 Runtime (IndexedDB + `DecompressionStream`, no library)

- Store the **gzip blob** under `pack:<pair>@<version>` in IndexedDB (Dexie is already a
  dependency) and a small pointer row `pack:<pair>` with `{version, sha256, bytes, schema}`.
- First lookup: `new Response(blob.stream()).body.pipeThrough(new DecompressionStream('gzip'))`
  → `JSON.parse` → build `Map<lemma, senses>` (~20k entries, ~10–20 ms on a 2020 laptop).
- Lookup: exact map hit → inflected fallback (§5.4) → `null`. Never throws; never blocks the UI
  more than the initial warm.
- Cache the `Map` per worker lifetime; drop it on pack delete/update.

### 5.4 Deinflection (adapted from Yomitan's GPL-3.0 tables)

A rule table per source language, e.g. Spanish: `-ar/-er/-ir` conjugations (present,
preterite, imperfect, future, conditional, subjunctive, imperative, gerund, participle),
number/gender agreement (`-s`, `-es`, `-a/-o`), and enclitic pronouns (`dímelo` → `decir`).
Instead of hand-writing ~120 Spanish rules (and repeating that work per language), adapt
Yomitan's mature, community-tested tables for `es`, `fr`, `de`, `ru` and the rest. GPL-3.0 is
compatible with this AGPL-3.0 project (sign-off item 2); retain Yomitan's copyright notices,
state the changes, and record the attribution in `docs/LICENSES.md` and the shipped `NOTICE`.
The UI marks a hit as "matched from *dímelo*" so the learner sees the lemma change.

### 5.5 UI/UX

Settings → Language profile gains a **Discovery data** card per pair:

```
Spanish → English dictionary     0.7 MB   [ Download ]
  Wiktionary, CC BY-SA 4.0 · 22,818 words · example sentences included
```

States: *not installed* → *downloading (progress, cancel)* → *installed (Update / Remove)* →
*update available* → *failed (retry, reason)*. Removal is immediate and says what is lost.
Offline install from a file (`.json.gz`) is supported for users who cannot reach GitHub.

### 5.6 Attribution mechanics

- The pack card and the About panel show: *"Dictionary data derived from Wiktionary,
  CC BY-SA 4.0. Modified: reduced to lemma→gloss, re-encoded as gzip JSON."* with a link.
- The pack files are published in the download release under CC BY-SA 4.0 with a `NOTICE`,
  satisfying ShareAlike. The extension's own code is unaffected.

### 5.7 Effort

| Piece | Days |
|---|---|
| Pipeline + pack format + reproducibility | 2 |
| Storage/download manager (§7) | 3 |
| Lookup service + deinflection (es) + tests | 2 |
| Settings/download UI + states | 2 |
| E2E harness + docs | 1 |
| **es↔en** | **~10** |
| each further language | +2 (deinflection table + coverage test) |

## 6. Solution A — on-device NMT via Bergamot (deferred)

### 6.1 Why we cannot reuse the browser's copy
Firefox's translation is chrome-privileged (`TranslationsParent.sys.mjs`); there is no
WebExtension API, and the wasm is fetched over Remote Settings into the profile, not exposed to
content or extension contexts. Chrome's `Translator` is a different engine entirely and is
Chromium-only. So "use Mozilla's translation" can only mean "ship Mozilla's engine".

### 6.2 What shipping it looks like

`bergamot-translator-worker.wasm` (5.24 MB, MPL-2.0) in a dedicated worker, one model set per
direction (`model.esen.intgemm.alphas.bin` 31.6 MB, lexical shortlist 2.5 MB, vocab 0.4 MB),
`intgemm` 8-bit quantization, one sentence at a time, results cached in the worker.

### 6.3 Risks — these are the reason for "defer", not "no"

| Risk | Detail | Mitigation |
|---|---|---|
| Threads / `SharedArrayBuffer` | Bergamot's build uses pthreads, which needs cross-origin isolation (`COOP`/`COEP` headers an extension cannot set) | TranslateLocally-style single-threaded wasm build; 2–3× slower per sentence but fine for single words. **Must be proven in a spike first.** |
| SIMD | Firefox requires SSE4.1+ for its own engine | Chrome 91+/Fx 89+ all have wasm SIMD; detect and disable cleanly |
| Memory | ~250–400 MB peak per pair in a worker | One pair at a time; unload on idle |
| Model drift | Models are re-trained; registry entries change URL and hash | Pin `uncompressedHash` from the registry and store the full manifest in the pack |
| Size | 34 MB vs 0.7 MB for the dictionary | Download only on explicit opt-in, show size and quality tier |
| Quality vs B for single words | MT of one word is unstable (`banco` → "bank", losing *bench*) | Use NMT only for phrases/sentences; word lookups prefer B |

### 6.4 What would change the decision
1. The product adds **sentence/phrase translation** (e.g. translating the example sentence, or
   a paragraph selection) — then MT is required and B cannot substitute.
2. Beta feedback says dictionary coverage of 54 % (es→en) is too low for immersion.
3. A spike proves the single-threaded wasm builds and runs inside MV3 for both browsers in
   < 2 days.

### 6.5 Effort
Spike 2–3 d, engine/pack plumbing 3 d, worker + UI 3 d, quality eval + tests 2 d → **10–14 days**,
plus ~0.5 d per additional pair.

## 7. Per-language opt-in data manager (shared by A and B)

**Hosting without a backend.** Packs are GitHub Release assets of this repository:
`https://github.com/<owner>/wordhord/releases/download/packs-v1/<pair>.json.gz`, plus
`manifest.json` in the same release listing `{pair, version, bytes, sha256, schema, lemmaCount,
built, license}`. Immutable URLs, free hosting, no server to run; the manifest is the only
thing that changes between releases. `optional_host_permissions`
(`https://github.com/*`, `https://objects.githubusercontent.com/*`) are requested at download
time and released afterwards.

**Install state machine** (idempotent, resumable):

```
idle → fetching(0..100) → verifying(sha256) → writing → installed
                         ↘ failed(reason)   ↘ discarded (bad hash/schema)
```

- Download into memory, verify hash, then write the blob under a **versioned key**, then flip
  the pointer. A crash mid-write leaves the old version installed — never a half pack.
- On `QuotaExceededError`: report free space from `navigator.storage.estimate()` and offer
  Remove for other packs.
- On `schema` > known or `< 1`: refuse, explain, offer update of the extension.
- Corruption at read time (bad gzip/JSON): delete the pointer, keep the app usable, offer
  re-download. Never crash a translate request.
- Update check is manual (a button) — automatic checks every startup would be a network call
  users did not ask for.

**Privacy.** Packs are static files; no telemetry, no per-word queries. The only network
request is the pack download itself, which is a deliberate button press and disclosed in the
card copy.

**Firefox parity.** Same APIs (`fetch` with host permissions, IndexedDB, `DecompressionStream`
since Fx 113); no `chrome.offscreen` needed for dictionaries. NMT (§6) would need an
extension-page worker, which Firefox supports but memory-limit testing is required.

## 8. End-to-end flow after this work

```
selection
  → BYOK translator      (skipped when navigator.onLine === false, or tier disabled)
  → builtin Translator   (Chromium only; consent + progress; skipped when not available)
  → offline dictionary   (installed pack for this pair; senses + POS + examples)
  → external link        (always present in the popover footer)
```

Settings gains one switch: **Prefer offline dictionary** — when on, the pack goes before the
builtin tier, so a word lookup on a plane never waits 15 s for a doomed provider call. The
popover always shows which tier answered (`builtin · Chrome`, `offline · Wiktionary`).

## 9. Failure modes (each has a defined behaviour)

| Failure | Behaviour |
|---|---|
| No pack for the pair | Offline tier reports `not-installed`, popover shows a one-click "Download Spanish data" |
| Pair not buildable (no dictionary data) | Settings shows "not available for this pair" (Migaku lesson), never a download that 404s |
| Download interrupted | Old version stays active; retry resumes from the start (files ≤ 5 MB) |
| Hash mismatch | Pack discarded, `failed('integrity')`, existing version untouched |
| Storage full | Actionable message with free MB and a Remove shortcut |
| Corrupt pack at read | Pointer deleted, translate request continues to the next tier |
| Unknown pack schema after an update | Refuse to load, prompt re-download |
| Wasm unsupported (A) | Tier hidden with the reason, not a runtime crash |
| Wasm out of memory (A) | Worker terminated, one retry, then tier disabled for the session |
| Network lost mid-download | `failed('network')` with retry |
| `speechSynthesis` has only network voices | Voice labelled "network", consent before first use |

## 10. Sequencing

| Stage | Branch | Content |
|---|---|---|
| 1 | `phase-4-builtin-honesty` | Solution C: availability states, progress, consent, e2e check |
| 2 | `phase-4-lexicon-pipeline` | `scripts/build-lexicon.ts`, pack format, first es↔en pack, license NOTICE |
| 3 | `phase-4-offline-packs` | Download manager, Settings card, storage, corruption handling |
| 4 | `phase-4-offline-translate` | Translator tier + deinflection + preference switch + docs |
| (5) | `phase-4-nmt-spike` | Only if §6.4 is triggered: Bergamot wasm feasibility |

Acceptance tests for stages 1–4: pack download with a mocked 200/sha mismatch/quota error;
lookup latency < 5 ms p95 over the top 5k words; inflected lookups for 20 known verbs;
offline mode never touches the network (assert on a request counter); both CDP harnesses green;
`bun run typecheck && bun run lint && bun run test` green.

## 11. Open questions for the human (answered 2026-12-08)

All six were answered in the sign-off at the top: C+B for `es↔en`, GitHub Releases hosting,
CC BY-SA 4.0 packs, the full 22.8k-lemma pack, "Prefer offline dictionary" on by default with
BYOK skipped offline, and `fr/de/ru` next.

1. **Scope**: C + B for `es↔en` only in v4 (my recommendation), or also A behind a spike?
2. **Hosting**: GitHub Releases assets for the packs, with the manifest in the same release —
   acceptable, or do you want them on a domain you control?
3. **Pack framing**: publish packs as CC BY-SA 4.0 data (required by the source license) with
   the app under its current license — agreed?
4. **Coverage floor**: es→en covers 54 % of the top 1k words (function words dominate the
   misses). Do we ship the full 22.8k-lemma pack, or trim to the top 20k lemmas to keep the
   pack at ~0.4 MB and the hit rate honest?
5. **Tier order**: should "Prefer offline dictionary" default to on for users with a pack
   installed, and should BYOK be skipped automatically when the browser reports offline?
6. **Which pairs next**: `fr↔en`, `de↔en` (same pipeline, +2 days each), or CJK via a
   Japanese-first pack?

## Appendix — sources checked

- caniuse Web Translations API — <https://caniuse.com/wf-translator>
- Firefox Translations overview (Bergamot, pivot, SIMD) — <https://firefox-source-docs.mozilla.org/toolkit/components/translations/resources/01_overview.html>
- Firefox model registry — <https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json>
- Bergamot translator (MPL-2.0, wasm asset) — <https://github.com/browsermt/bergamot-translator>
- Mozilla translations (MPL-2.0) — <https://github.com/mozilla/translations>
- Kaikki Spanish extract — <https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz>
- Kaikki English dump — <https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl>
- Wikimedia dump licensing — <https://dumps.wikimedia.org/legal.html>
- Tatoeba downloads (CC BY 2.0 FR) — <https://tatoeba.org/en/downloads>
- Yomitan dictionary format — <https://github.com/yomidevs/yomitan/blob/master/docs/making-yomitan-dictionaries.md>
- Migaku dictionary manual (per-language installs, Yomichan format) — <https://github.com/migaku-official/Migaku-legacy-guides/blob/master/content/en/tools-guides/migaku-dictionary/manual.md>
- TranslateLocally WebExtension (Bergamot wasm in MV3) — <https://github.com/jelmervdl/translatelocally-web-ext>
- `SpeechSynthesisVoice.localService` — <https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService>
