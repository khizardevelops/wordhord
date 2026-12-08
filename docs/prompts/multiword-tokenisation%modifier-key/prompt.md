### Feature Specification: Multi-Word Tokenization & Modifier-Key Selection (Chrome & Firefox)

Update the content script selection logic (`src/entrypoints/content/`), settings schema (`00-context.md` § 5.5), and options UI (`src/entrypoints/options/`) to support multi-word phrase detection and manual multi-word token selection across both **Chrome and Firefox MV3**.

#### 1. Cross-Browser Settings & Configuration

* Add `selectionModifierKey: "Alt" | "Shift" | "Control" | "Meta"` to `ExtensionSettings` in `browser.storage.local` / `chrome.storage.local` (default: `"Alt"`).
* Expose a dropdown selector for this modifier key in the Options page (`src/entrypoints/options/`) with cross-platform labels (e.g., `Alt / Option`, `Shift`, `Ctrl`, `Cmd / Meta`) and broadcast updates to all tabs via `SettingsChanged`.

#### 2. Modifier-Key Multi-Word Token Selection

* On `mouseup` / selection completion in `src/entrypoints/content/`:
* Check if the user's configured `selectionModifierKey` is pressed (`event.altKey`, `event.shiftKey`, `event.ctrlKey`, or `event.metaKey`).
* Ensure the gesture works cleanly on both Chromium and Gecko (Firefox) selection models without triggering browser-native modifier side effects where avoidable (e.g., Firefox's `Alt` + drag link-text selection or `Ctrl`/`Cmd` multi-range selection—use `window.getSelection()` merged/trimmed text across ranges when Firefox produces multiple ranges under `Ctrl`/`Meta`).
* When pressed and a non-empty text selection exists:
* Treat the entire trimmed selection (normalized for internal whitespace) as a single lexical token rather than splitting it into individual words.
* Bypass automatic single-word boundary snapping.
* Immediately open the Shadow DOM translation popover for that exact string, pre-filling `lemma` with the trimmed selection and defaulting `pos` to `"phrase"` (so saving records the card under `(languageProfileId, lemma, "phrase")` and highlights the full phrase on future page scans via Aho-Corasick).





#### 3. Automatic Multi-Word Tokenization (Without Modifier Key)

* When a user clicks an unhighlighted word or makes a single-word selection without holding the modifier key:
* Extract a local context window of up to 4 words before and after the target word within the same block element (do not cross sentence punctuation or block boundaries).
* Generate candidate 2-to-4-word n-grams containing the target word (normalized with NFC + lowercase).
* Check candidate n-grams against:
1. The active profile's saved multi-word cards in the matcher.
2. Multi-word headwords in the installed offline lexicon (`OfflineLexiconTranslator`, if available for the active language pair).


* **Longest-match rule:** If one or more multi-word matches exist, select the longest matching phrase as the active token, expand the highlight/anchor range to cover that full phrase (using `caretPositionFromPoint` on Firefox with `caretRangeFromPoint` fallback on Chrome), and open the popover for that phrase. If no multi-word match is found, fall back to the single word.



#### 4. Constraints & Testing

* Respect the existing interactive-element guard (`a[href], button, input, select, textarea, [contenteditable]`) so modifier-clicking links or form controls does not interfere with native browser behavior in Chrome or Firefox.
* Ensure all new code passes `bun run build` (Chrome) and `bun run build:firefox` (Firefox) with no Chromium-only DOM/extension APIs.
* Add Vitest unit tests covering:
* N-gram window extraction (stopping at punctuation/block boundaries, longest-match selection across 2–4 word candidates).
* Modifier-key bypass behavior (including multi-range selection joining for Firefox `Ctrl`/`Meta` drag selections).
* Fallback to single-word selection when no multi-word match exists.