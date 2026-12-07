<!-- agent-sesh: never rename, move or delete this file or its folder. Edit the content only. See .agents/handoff/README.md. -->

# Last Session

Write a clear handoff for the next agent.

## Summary

Continued the uncommitted "Glass on Solid" UI redesign on `ui-glass-foundation`. The
previous session had restyled the dashboard and most of the options page but stopped
mid-way: the Settings → Speech panel still used the old Phase 1 markup, the Translation
panel's key Show/Hide referenced an undeclared `revealKey`, the content-script popover had
lost its light-mode tokens, and a few dashboard details did not match the spec.

Finished now:

- `src/entrypoints/options/TtsSettings.svelte` rebuilt on the glass components: pick cards
  (Browser voices / BYOK TTS), provider/model/masked-key card with Load/Save/Test, browser
  voice select + master toggle, status pill. Public behaviour (SetSettings patches for
  `builtinTtsEnabled`, `ttsVoiceUri`, `byok.tts`) is unchanged.
- `revealKey` state added to `Options.svelte` (it was an implicit global, so the API-key
  field threw when shown). Highlight color pickers are now fixed-size swatches instead of
  full-width inputs.
- `src/ui/theme.css` + `overlay.ts`: tokens are now also scoped to `.wh-theme`, the
  wrapper the content script puts inside its Shadow DOM with its own resolved `data-theme`.
  `:root`/`html` selectors cannot match in a shadow tree, so the in-page popover had been
  rendering with unresolved `var()` fallbacks; a browser check now asserts the computed
  glass background/ink color. This was a real Phase 1 regression.
- Review stage follows the spec more closely: the front face no longer shows the answer
  word, the blank is a neutral underlined span, the back sentence bolds the saved word in
  ink (never pink), and Space only flips (it no longer grades Good).
- Statistics heatmap is now 26 full-width week columns of 13px cells with month labels,
  instead of a fixed 12px grid.
- Dashboard a11y build warnings removed (`nav role=tablist` → `div`, `main role=tabpanel` →
  `div`). Popup error/status colors use tokens instead of `dark:` variants.
- Data tab's "last export" pill shows the real session timestamp rather than a fake "today".
- `.cache/e2e-dashboard.mjs` updated for the redesign (no canvas is now the assertion,
  182 heatmap cells, Speech panel opened before its checks) and re-run.

## Also this session: sync browser coverage

Added `.cache/e2e-sync.mjs`, a stateful AnkiConnect double plus CDP driver for the Phase 3
Part A paths. It cuts fresh local/server state between scenarios and checks: push of a
local-only card (identity front + content + tag), pull of a new note (translations, context,
queue→state, words, tagging), newer-Anki review adoption, newer-local review protection,
`adoptSchedule` only calling `setSpecificValueOfCard` when opted in, orphan clearing without
same-pass re-creation, and the `pull` / `pushGrades` toggles. 13/13 checks pass; no engine
defects found.

## Also this session: model pickers

The Settings model fields no longer expect typed ids. Translation renders a `<select>` of
what the provider's `/models` answer returned (plus the saved value so it shows before a
refresh); Load/Refresh is the only mutation path. Speech uses a select for preset providers
and keeps an input only for custom TTS endpoints, which expose no model catalogue. Verified
by build/lint/typecheck, the 256 specs, the 32-check dashboard harness and a translation
screenshot showing the saved model selected in the dropdown.

## Verified

- `bun run typecheck`, `bun run lint`, `bun run test` (29 files / 256 specs).
- `bun run build:chrome`, `bun run build:firefox`.
- `.cache/e2e.mjs` 36/36 (added the popover-token check) and `.cache/e2e-dashboard.mjs`
  32/32.
- `.cache/screens.mjs` captures dashboard (Review/Collection/Statistics/Data) and every
  Settings panel in light, plus Review/Profiles in dark; screenshots were inspected and the
  highlights swatch layout fixed after the first pass.

## Tried But Did Not Finish

- No visual pass on the popup or the in-page popover (harness only proves they render and
  throw nothing).
- The old Phase 1 `docs/VERSIONS.md` / real-Anki / Firefox acceptance items are unchanged.

## Next Steps

1. Commit the UI branch (it is entirely uncommitted) once the four-combination screenshots
   are accepted.
2. Human acceptance on real Chrome/Firefox: theme toggle persistence, popup and in-page
   popover in both themes, Settings panels at narrow widths.
3. Optional: extract Heatmap/BarChart/GradeButton from the dashboard templates into
   `src/ui/components` — they work inline today and were not split.
