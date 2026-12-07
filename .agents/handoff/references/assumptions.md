<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Assumptions

Record what this project takes as true but has not proven. An assumption written down can be challenged; an unwritten one silently breaks things.

## Active Assumptions

- Chrome stable supports `CSS.highlights`, `caretPositionFromPoint`, IndexedDB in MV3 service
  workers, and `chrome.permissions.request` from the options page.
- AnkiConnect is reachable at `http://127.0.0.1:8765` and returns CORS-permitted responses
  once the extension origin is in `webCorsOriginList`.
- The on-device `Translator` API is optional: when absent the pipeline degrades to BYOK or
  the external Google Translate link.
- The 150k-character valve plus per-frame scanning keeps worst-case pages responsive at
  60 fps-ish scrolling; only synthetic measurements exist so far.
- AnkiConnect `cardsInfo` gives us enough to reconstruct FSRS state: `queue`, `type`,
  `interval`, `reps`, `lapses`, and `mod`. The `mod + interval` due approximation is
  accepted until AnkiConnect exposes a timestamped due.
- Groq's OpenAI-compatible surface accepts `response_format: {type: "json_object"}` for
  the chat models its `/models` endpoint reports, and `/models` reflects what the key can
  actually call (unverified — `llama-3.3-70b-versatile` was already rejected with
  `model_not_found`).
- `chrome.alarms` minimums do not clamp our 5/30 min periods in current Chrome.

## Needs Verification

- That "Load models" returns the user's chat models for the OpenAI, DeepSeek, OpenRouter and
  Custom endpoints and that every listed id is accepted by `/chat/completions`. Verified for
  Groq with the user's key (four chat models; a real translation through `allam-2-7b`
  parsed cleanly).

- **Everything in the Phase 1 acceptance script** — nothing has been run in a real browser.
- That the popover stays inside the viewport at scroll edges and above the fold.
- That focus returns to the previously focused element after Esc in all host pages.
- That the Aho-Corasick build for ~10k real cards stays under the 50 ms rebuild budget
  (only the scan path is measured).
- That the mutation-storm pause behaves on a real SPA (Gmail/chat apps).

## Invalidated

- *"Headless Chrome can load an unpacked extension with `--load-extension`."* Branded
  Chrome 158 ignores that flag; automated acceptance needs Chrome for Testing/Chromium.
