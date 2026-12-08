<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Bugs

This is the active queue for observed or suspected defects that can be fixed within the project's current foundational technology. These problems require investigation, repair, and verification.

> **Agent rule:** Every current bug is unresolved work. Keep it visible and give it a concrete Next action until a fix is verified. Never close or reclassify a bug merely because it is difficult, low priority, or has a workaround.

## File Boundary

- Foundational technology means the core database, auth provider, framework or runtime, infrastructure platform, protocol, or fundamental algorithmic approach on which the project is built.
- Keep a problem here when it can be fixed through code, configuration, schemas, integrations, or supported upgrades without replacing that foundation.
- Difficulty does not determine the file. An extra-hard defect remains a bug if the current foundation can support a correct implementation.
- Move a problem to known-issues.md only when evidence shows that a correct fix requires replacing or re-architecting foundational technology. Carry over the evidence and identify the required foundational change.
- A workaround reduces impact but does not resolve or close a bug.
- After a fix is verified, move the entry to Fixed Bugs. Do not mark a bug fixed based only on a code change.
- When a bug is part of the current work plan, memory/tasks.md may reference its bug ID instead of duplicating its details.

## Current Bugs

Difficulty describes the likely scope and uncertainty of the fix, not its severity or priority. Reclassify a bug when new evidence changes the estimate. Within each section, order bugs by severity and then age.

### Needs Triage

Use this section when a report is not yet reproducible or there is not enough evidence to estimate the fix. Record the smallest next investigation step, then move the bug to a difficulty section once its scope is understood.

### Easy Fix

The cause is understood and localized. The fix should be a small change with focused verification.

### Hard Fix

The bug needs substantial investigation or coordinated changes across multiple parts of the system.

### Extra Hard Fix

The root cause is unclear or the repair needs broad, coordinated work, but a correct fix is still possible within the current foundational technology. Record the smallest useful experiment instead of guessing at a solution.

<!--
Current bug entry:

#### BUG-001 — Short title
- Severity: low | medium | high | critical
- Status: reported | reproduced | investigating | fixing | blocked
- Area:
- Reported: YYYY-MM-DD
- Reproduction:
- Expected:
- Actual:
- Evidence:
- Workaround: none
- Next action:
-->

## Fixed Bugs

Keep a concise, verifiable history here. Add newly fixed bugs first.

### BUG-010 — Groq `/models` showed "Could not reach Groq" after a momentary drop
- Fixed: 2026-12-08
- Cause: `listProviderModels` made exactly one `fetch`. A transient network drop
  (the live extension failed once, then the same saved key fetched five models seconds
  later) surfaced as "Could not reach Groq" and left the picker in an error state until the
  user pressed Fetch models again.
- Resolution: one retry after 500 ms, bounded by the same 15 s deadline; a timeout still
  fails immediately without a retry.
- Verification: live Groq call with the saved key returns five models; specs cover a
  transient drop then success, two failures, and a timeout that is not retried.
- Reference: `src/adapters/translation/provider-models.ts`

### BUG-009 — Selected model never reached the saved provider config
- Fixed: 2026-12-08
- Cause: `ensurePermission` always called `permissions.request` even when the origin was
  already granted. In the headless/real flow that request could be refused or left the async
  save before `SetSettings`, so the old model (`llama-3.3-70b-versatile`) stayed saved and
  every translation failed with `model_not_found`. The ModelPicker also only relied on a
  two-hop `bind:` chain, with no explicit change callback.
- Resolution: `ensurePermission` checks `permissions.contains` first and only prompts when
  the origin is missing; ModelPicker now emits an explicit `onchange` that Options and
  Speech assign to their state before saving.
- Verification: live Groq harness picks `openai/gpt-oss-120b`, saves through the real UI,
  asserts `GetSettings` stores it, and re-translates successfully with that model.
- Reference: `src/entrypoints/options/Options.svelte`, `src/ui/components/ModelPicker.svelte`


### BUG-008 — Clicking the translate pill dismissed it before translating
- Fixed: 2026-12-08
- Cause: the document `mouseup` listener treated any mouse release as a new selection. A
  real click into the Shadow DOM pill first collapses the page selection in the browser, so
  `handleSelection` closed the pill on `mouseup`; its own `click` never got to translate.
  Programmatic `.click()` in the harness had bypassed the mouse sequence, hiding it.
- Resolution: `handleSelection` now ignores events whose composed path is inside the popover
  host, just like `handleClick`.
- Verification: the E2E harness collapses the selection, dispatches real `mousedown`/`mouseup`
  on the pill button, and asserts the button stays connected with the pill visible.
- Reference: `src/entrypoints/content/index.ts`


### BUG-006 — Settings actions threw `setBusy is not defined`
- Fixed: 2026-12-08
- Cause: the "Glass on Solid" commit deleted the local `setBusy` helper while leaving its
  calls. `tsc` does not check `.svelte` files, so the build stayed green; at runtime the
  Load models, Test connection and Anki sync buttons threw before doing any work. This was
  the real reason the model list stayed empty even after pressing Load models.
- Resolution: restored `setBusy` in `Options.svelte`; `hydrateModels` also clears its
  loading flag in a `finally` so a failed refresh cannot leave the picker spinning.
- Verification: live Groq harness loads five chat models, auto-hydrates the options picker,
  saves config, returns real translation senses and reports "Connected" from the UI button.
- Reference: `src/entrypoints/options/Options.svelte`

### BUG-007 — Chat-model filter dropped `safeguard` models
- Fixed: 2026-12-08
- Cause: the non-chat name filter matched a bare `guard`, so Groq's
  `openai/gpt-oss-safeguard-20b` was hidden along with real moderation helpers.
- Resolution: only `prompt-guard` and separator-prefixed guard ids (`llama-guard`) are
  filtered; `safeguard` stays selectable. Spec covers both cases.
- Verification: live Groq list returns five chat models including the safeguard model.
- Reference: `src/adapters/translation/provider-models.ts`

### BUG-004 — Built-in TTS was never considered available
- Fixed: 2026-12-07
- Cause: availability was probed inside the service worker, which never has
  `speechSynthesis`, so the built-in provider always reported "unavailable" and every
  speech request failed even in a page with voices.
- Resolution: `SpeechSynthesisTts` is now a marker provider (`isAvailable` true,
  `synthesize` null); the requesting page validates the engine and the voice and reports
  "No <lang> voice is installed" when none matches.
- Verification: dashboard/options harness exercises the speak button; the page shows the
  graceful voice error in headless Chrome, and unit tests cover voice selection.
- Reference: `src/adapters/tts/speech-synthesis-tts.ts`, `src/ui/speak.ts`

### BUG-005 — `ImportData` response was wrapped twice
- Fixed: 2026-12-07
- Cause: the route returned a `Result` from `LibraryService` inside `run()`, which wrapped
  it again, so `imported.value.cards` was undefined for callers.
- Resolution: unwrap the service result in the route before returning the summary.
- Verification: the Phase 1 browser harness reimports an export and asserts idempotence.
- Reference: `src/entrypoints/background.ts`

### BUG-003 — Built-in translator could hang forever
- Fixed: 2026-12-07
- Cause: `Translator.create()` / `instance.translate()` had no deadline. When the
  on-device model is not installed and cannot be downloaded, the promise never settles, so
  the popover stayed on "translating…" with no error and no external-link fallback, and the
  background request leaked.
- Resolution: `ChromeBuiltinTranslator` bounds creation and translation at 10 s and throws
  `TranslatorError('translation-timeout', …)`; a translator that arrives after the timeout
  is destroyed.
- Verification: `chrome-builtin-translator.spec.ts` (hang on create, hang on translate,
  late-create cleanup) plus the E2E check that the popover shows the message and
  "Open in Google Translate" after the timeout.
- Reference: `src/adapters/translation/chrome-builtin-translator.ts`

### BUG-002 — Pages scanned before a matcher rebuild never repainted
- Fixed: 2026-12-07
- Cause: saving a card debounced the automaton rebuild, but settings were broadcast (and
  the page rescanned) before the rebuild completed, so the scan matched nothing and no
  later event triggered a repaint.
- Resolution: the debounced rebuild broadcasts `SettingsChanged` once the new automaton is
  live; content scripts rescan and paint.
- Verification: E2E saves a card while a page is open and asserts a highlight appears.
- Reference: `src/entrypoints/background.ts`

### BUG-001 — Clicking anywhere on a page threw when the popover was open
- Fixed: 2026-12-07
- Cause: `isOverlayEvent()` mapped every `composedPath()` entry through
  `overlay.contains(node)`, but document-level paths include `Window`, and
  `Node.contains(Window)` throws `TypeError`.
- Resolution: `overlay.contains` only accepts `Node` instances.
- Verification: E2E has zero uncaught exceptions in the page while opening, clicking and
  closing the popover; highlight hit-testing works.
- Reference: `src/entrypoints/content/overlay.ts`

<!--
Fixed bug entry:

### BUG-001 — Short title
- Fixed: YYYY-MM-DD
- Cause:
- Resolution:
- Verification:
- Reference: commit, PR, or issue
-->
