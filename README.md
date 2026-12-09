# Wordhord

**Turn the web into your vocabulary notebook.**

Wordhord is a browser extension for language learners. As you read in the language you are
learning, it quietly highlights the words you already know, helps you translate and save new
ones in a click, and brings them back for review at exactly the right moment — using spaced
repetition. Everything stays on your device.

> Read. Tap a word. Save it. Remember it.

---

## The problem

You read articles, watch subtitles, scroll social media — and every few lines there is a word
you *almost* know. You look it up, you forget it, you look it up again. Flashcards feel like a
second job, disconnected from the pages you actually enjoy.

Wordhord puts the flashcard inside the reading. No separate study session required.

## How it works

1. **Read anything.** Open a news article, a blog post, a forum thread — any page in your
   target language.
2. **Your known words light up.** Words you have saved are highlighted in place: yellow for
   saved, green when they are due for review. No spans injected, no page breakage.
3. **Meet a new word? Select it.** A small popover shows the meaning, part of speech and an
   example sentence. Save it as a card with one click.
4. **Review where you read.** Due cards appear as green highlights. Click one and grade
   yourself — Again, Good or Easy — without leaving the page.
5. **See your progress.** The dashboard shows your collection, review history and stats. Sync
   to desktop Anki if that is your workflow.

That is the whole loop. Read more, look things up less.

## Features

### Built for real reading
- Highlights saved vocabulary directly on the page, in your own reading flow.
- Works on any site, with a per-site on/off switch in the popup.
- Never modifies the pages you visit — highlighting uses the browser's native CSS Custom
  Highlight API, so text stays selectable, links keep working, and nothing shifts around.

### Save words your way
- Translate a single word or a whole short phrase.
- Card identity keeps homographs apart: *bank (noun)* and *bank (verb)* are separate cards.
- Multi-word selection: hold `Alt` (configurable) while selecting to save an entire phrase as
  one card. Plain selections also snap to the longest saved phrase around the word.
- Each card stores senses, part of speech, an example sentence and the language profile it
  belongs to.

### Smart review, not busywork
- Spaced repetition powered by **FSRS**, the modern open scheduling algorithm.
- Review inline on the page, from the toolbar popup, or in the full dashboard.
- Due dates adapt to how well you actually know each word.

### Translate the way you want
- **Bring your own AI translator** — use OpenAI, DeepSeek, Groq, OpenRouter or any
  OpenAI-compatible endpoint with your own key.
- **Or use your browser's built-in translator** where available.
- Model choices are fetched live from your provider, so you are never stuck with a stale list.

### Listen and speak
- Hear pronunciations through your device's built-in voices, or a BYOK speech provider.

### Optional Anki sync
- Two-way sync with desktop Anki over AnkiConnect, with sensible conflict handling.
- Export your collection as an `.apkg` package that imports cleanly into Anki — and updates
  instead of duplicating when you re-export.

### A companion dashboard
- **Review** — a focused study session for due cards.
- **Collection** — browse, search and edit every card you have saved.
- **Statistics** — streaks, heatmaps, forecasts and grade breakdowns.
- **Data** — export and import your collection; nothing is locked in.

### Made to feel good
- A clean glass interface with light and dark themes that follow your system.
- Fast, keyboard-friendly menus and dialogs.
- Dozens of language pairs suggested out of the box, or enter any language code you need.

## Privacy by default

Wordhord is **local-first**:

- Your cards, reviews and settings live on your device. There is no account and no backend.
- **No telemetry.** Nobody tracks what you read or study.
- API keys stay in your browser's local storage and are used only to call the provider you
  chose.
- The extension talks to the internet only when *you* configure a translation or speech
  provider, or connect to your own local Anki.

Your reading habit is yours.

## Get Wordhord

Wordhord is under active development and is currently loaded as an unpacked extension.
You will need [bun](https://bun.sh) and Node.js 22.

```bash
bun install
bun run build:chrome      # or: bun run build:firefox
```

Then load it:

- **Chrome / Edge:** open `chrome://extensions`, enable **Developer mode**, choose
  **Load unpacked**, and select `.output/chrome-mv3`.
- **Firefox:** open `about:debugging`, choose **This Firefox** → **Load Temporary Add-on**,
  and select `.output/firefox-mv3/manifest.json`.

Prefer to hack on it? `bun run dev` launches a browser with the extension loaded and hot
reloading.

## Set up in a minute

1. Open **Settings** and add a **language profile** (for example Spanish → English).
2. *Optional:* add a **translation provider** and key if you want AI-quality translations.
3. *Optional:* connect **Anki** for sync, and pick a speech provider if you want audio.
4. Head to any page in your target language and start reading.

## Frequently asked questions

**Does it upload my reading history?**
No. Scanning and review happen locally. Only text you explicitly translate is sent to the
provider you configured.

**Do I need an API key?**
No. The browser's built-in translation works without one. An API key gives you better
translations and speech.

**Do I need Anki?**
No. Anki sync is optional; Wordhord has its own review system and dashboard.

**Will it break the websites I visit?**
No. It never inserts elements into pages — highlights are painted by the browser and behave
like normal text selection.

**Which browsers are supported?**
Chrome/Edge (Manifest V3) and Firefox. Same features on both.

**Which languages?**
Any pair your translation provider supports, with 45+ common languages suggested in Settings.

## Roadmap

Wordhord already covers the core reading-and-review loop, the dashboard, Anki sync and
Firefox support. Offline translation is in development: the Spanish → English Wiktionary
pack pipeline and the download manager are in place, with French, German and Russian to
follow. See the [offline translation decision](docs/OFFLINE_TRANSLATION_DECISION.md) and the
[planning backlog](docs/planning/) for what is next.

## For developers

Wordhord is built with WXT, Svelte 5, Tailwind CSS v4, Dexie and `ts-fsrs`, using a hexagonal
architecture with a strict boundary between the pure domain core and browser adapters.

```bash
bun run dev            # dev server with hot reload
bun run typecheck      # TypeScript
bun run lint           # ESLint
bun run test           # Vitest
bun run build:firefox  # Firefox build
```

- Architecture and stack details: [docs/prompts/inception/00-context.md](docs/prompts/inception/00-context.md)
- Pinned dependency versions: [docs/VERSIONS.md](docs/VERSIONS.md)
- Chrome/Firefox differences: [docs/BROWSER_DIFFERENCES.md](docs/BROWSER_DIFFERENCES.md)
- Agent/session memory: [.agents/handoff/](.agents/handoff/)

## License

Wordhord is free software licensed under the **GNU Affero General Public License v3.0**
(AGPL-3.0-only). You may use, study, share and modify it, and if you run a modified version
as a network service you must offer its source under the same license.

Third-party components and the linguistic data packs carry their own licenses (for example,
adapted deinflection tables from Yomitan under GPL-3.0, and Wiktionary-derived dictionary
packs under CC BY-SA 4.0). See [docs/LICENSES.md](docs/LICENSES.md) for the full attribution
and notices.
