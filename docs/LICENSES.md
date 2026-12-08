# Licenses and attribution

Wordhord is licensed under the **GNU Affero General Public License, version 3.0 only**
(`AGPL-3.0-only`). The full text is in [`LICENSE`](../LICENSE).

Copyleft is intentional. Wordhord is a local-first tool, but if a modified version is run as
a network service, the AGPL requires its source to be offered under the same license.

This file records the third-party code, data and licenses the project relies on, and the
attribution each one requires. Keep it current whenever a dependency or a data source is
added or removed.

## Project license

| Component | License |
|---|---|
| Wordhord source code | AGPL-3.0-only |
| Pack files derived from Wiktionary (future Phase 4) | CC BY-SA 4.0 |

## Runtime and development dependencies

Exact versions are pinned in `package.json` and `bun.lock`.

| Package | License | Notes |
|---|---|---|
| `dexie` | Apache-2.0 | IndexedDB wrapper |
| `ts-fsrs` | MIT | FSRS scheduling |
| `@internationalized/date` | Apache-2.0 | calendar helpers |
| `sql.js` | MIT | SQLite compiled to WebAssembly (`.apkg` export) |
| `jszip` | MIT OR GPL-3.0-or-later | We use it under the **MIT** option |
| `wxt` | MIT | extension build framework |
| `svelte` | MIT | UI framework |
| `tailwindcss` | MIT | styling |
| `vitest`, `eslint`, `prettier`, `typescript` | MIT / Apache-2.0 | tooling; see each package |

## Linguistic data and adapted tables

These are **not** part of the extension bundle yet; they are recorded here because Stage 1
and later Phase 4 work depend on them. When a pack or table ships, its attribution must also
appear in the About/Settings surface and in the pack `NOTICE`.

### Yomitan deinflection tables

- **Source:** [Yomitan](https://github.com/yomidevs/yomitan), `ext/js/language/*` rule tables.
- **License:** GPL-3.0.
- **Use:** Wordhord adapts Yomitan's deinflection rule tables for morphological lemmatization
  (for example Spanish, French, German and Russian), instead of hand-writing the same rules.
- **Why this is compatible:** GPL-3.0 code may be combined into an AGPL-3.0 work under
  GPLv3 §13 / AGPLv3 §13. The combined work stays under AGPL-3.0-only. The adapted tables and
  the surrounding code remain under the AGPL-3.0 license that covers this repository.
- **Obligations:** retain copyright notices and attribution to Yomitan, state that the tables
  were adapted, and link to the GPL-3.0 license text. Yomitan's own license and notices must
  travel with any standalone redistribution of the adapted tables.
- **Changes:** Wordhord reformats and narrows the tables to the subset it uses; these changes
  are noted here and in the shipped `NOTICE`.

### Wiktionary data (via Kaikki / Wiktextract)

- **Source:** Wiktionary, extracted with [Kaikki](https://kaikki.org/dictionary/) /
  [Wiktextract](https://github.com/tatuylonen/wiktextract).
- **License:** CC BY-SA 4.0 (with GFDL terms from Wikimedia) — see the
  [Wikimedia dump licensing](https://dumps.wikimedia.org/legal.html).
- **Use:** builds per-language dictionary packs: lemma → part of speech → glosses and example
  sentences.
- **Obligations:** credit Wiktionary and the contributors, link to CC BY-SA 4.0, indicate the
  changes made (reduced to lemma→gloss, re-encoded as gzip JSON), and license the derived
  pack under CC BY-SA 4.0 with a `NOTICE`.
- **Scope:** the ShareAlike obligation applies to the data files, not to the extension's
  source code.

#### Shipped packs

| Pack | Source | License | Contents | Artifact |
|---|---|---|---|---|
| `es-en` | Kaikki Spanish extract (`es-extract.jsonl.gz`, retrieved 2026-12-07) | CC BY-SA 4.0 | 22,813 headwords / 22,692 normalized lemmas, 27,651 senses, 33,825 glosses, 4,667 examples | `packs/es-en.json.gz` — 647,090 B, sha256 `f2e2d950e19c65e8d0c5b1ece1af10139de0f1b29e441e6580475cb2bde70e8b` |

- Build: `bun run build:lexicon --input .cache/lexicon/es-extract.jsonl.gz --built 2026-12-08 --retrieved 2026-12-07`.
  The source dump is <https://kaikki.org/dictionary/downloads/es/es-extract.jsonl.gz>, 103,226,090 B,
  sha256 `0a7a02456ecf34dd3419e0d5adf4f18da5531487dde31829d126afe86eade861`.
- The pack header records the source URL, retrieval date, source hash, counts and license;
  `packs/es-en.meta.json` is the release manifest and `packs/NOTICE` travels with the download.
- Changes: keys are NFC-lowercased; entries are grouped by part of speech and sense; English
  glosses are deduplicated in source order; Spanish example sentences are kept where the source
  attaches them to a translated sense. No English translation text was added or edited.
- The memo's 22,818 count included five headwords taken from non-Spanish entries (`gl`, `arn`,
  `mul`) in the extract; the build filters `lang_code === 'es'`, so the shipped pack has 22,813
  Spanish headwords (22,692 after NFC-lowercasing folds 121 case variants).
- The pack is data, not source code; it is distributed under CC BY-SA 4.0 while Wordhord's code
  remains AGPL-3.0-only. Packs are hosted on GitHub Releases, not embedded in the extension zip.

### Tatoeba example sentences

- **Source:** [Tatoeba](https://tatoeba.org/en/downloads) (`spa` sentences and `spa-eng`
  links).
- **License:** CC BY 2.0 FR.
- **Use:** fallback example sentences when Wiktionary has none for a lemma.
- **Obligations:** credit Tatoeba and its contributors, and link to the license.

### Bergamot engine and Mozilla translation models (deferred)

- **Source:** [browsermt/bergamot-translator](https://github.com/browsermt/bergamot-translator)
  and [mozilla/translations](https://github.com/mozilla/translations).
- **License:** MPL-2.0.
- **Use:** deferred Option A (on-device NMT). If adopted, the wasm engine and model files ship
  with their MPL-2.0 text; the MPL's file-level copyleft does not reach Wordhord's own code.
- **Status:** not shipped; recorded so a later stage does not have to rediscover the
  obligations.

### Chrome built-in Translator API

- **Source:** the browser, not a bundled asset.
- **Use:** the on-device model is downloaded and managed by Chrome. Wordhord only asks the
  browser for availability and display/model-download consent. No Google data file is
  redistributed by this project.

## License compatibility summary

- **GPL-3.0 → AGPL-3.0:** allowed; the combined work is AGPL-3.0. This is the basis for
  adapting Yomitan's tables.
- **CC BY-SA 4.0 data + AGPL-3.0 code:** kept separate. The pack is data under CC BY-SA 4.0;
  the extension source stays AGPL-3.0. Attribution and the pack `NOTICE` satisfy ShareAlike.
- **MPL-2.0:** file-level copyleft; keep the license text with the wasm/models.
- **MIT / Apache-2.0 dependencies:** permissive; attribution retained in `package.json` and
  this file.

## If you redistribute a pack

Ship the pack with:

1. This `NOTICE` (or an equivalent file) including the source names, licenses and links.
2. The CC BY-SA 4.0 license text.
3. A one-line statement of changes, for example:
   *"Derived from Wiktionary via Kaikki; reduced to lemma→gloss and examples; re-encoded as
   gzip JSON. Licensed CC BY-SA 4.0."*
4. The Yomitan attribution if adapted deinflection tables are included.
