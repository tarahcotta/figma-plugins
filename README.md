# Figma plugins and widgets

Plugins and widgets for UX research, accessibility and motion work in Figma and FigJam, by Tarah Cotta. Each folder is one plugin, with its own README, manifest and tests.

| Plugin | What it does | Status |
| --- | --- | --- |
| [Heuristic Review](heuristic-review) | Pin heuristic evaluation findings on the layers they're about, see which heuristics and screens have no findings yet, and export to the Heuristic Evaluation Board. Solo or team, with independent ratings until everyone is done. | [On Figma Community](https://www.figma.com/community/plugin/1714168513526785252) |
| [Prediction Tracker](prediction-tracker) | Widget for FigJam and Figma Design. Lock a usability test prediction before session 1, record each participant's result, and see whether it was met. | In review for Figma Community |
| [A11y Annotation Placer](annotation-placer) | Places accessibility annotations on a design: focus order, name/role/state, headings, landmarks, alt text, live regions and motion, each with an optional spec card. | Run from manifest |
| [Loop Doctor](loop-doctor) | Finds what breaks a Figma Motion loop before export, and fixes most of it in one click. | [Submitted to Community](https://www.figma.com/community/plugin/1714778386778101781/loop-doctor), in review |
| [Contrast in Context](contrast-in-context) | Widget that checks WCAG contrast for all text near it, including text on gradients and photos, and keeps the results on the canvas. | [Submitted to Community](https://www.figma.com/community/widget/1714780914706457626/contrast-in-context), in review |

State Coverage Checker and Token Sync live in [state-complete](https://github.com/tarahcotta/state-complete/tree/main/plugins/figma), because they read that design system's conventions and tokens.

## Run one locally

Figma desktop app → **Plugins → Development → Import plugin from manifest…** (for widgets in FigJam: **Widgets → Development → Import widget from manifest…**) → choose the plugin's `manifest.json`.

## Build and test

Heuristic Review, Prediction Tracker and Loop Doctor are TypeScript: edit `src/` (or `widget-src/`), never `code.js`.

```sh
cd heuristic-review
npm i --no-save esbuild@0.24 typescript@5 @figma/plugin-typings   # add @figma/widget-typings for prediction-tracker
npx tsc -p tsconfig.json   # typecheck
node test-logic.mjs        # logic tests
node build.mjs             # writes code.js
```

Annotation Placer and Contrast in Context are plain JavaScript with no build step. Contrast in Context's tests: `node contrast-in-context/test/run.js`.

CI runs all of this on every push and pull request, and fails if a committed `code.js` doesn't match its source.

## Conventions

- `documentAccess: "dynamic-page"` and no network access.
- Shared plugin data, not private plugin data, which fails in some hosts.
- The manifest ID is `<name>-dev` until the first publish. After that it is Figma's permanent ID: never change it, or Figma publishes a new plugin instead of an update.

## History

These moved here from [`state-complete/plugins/figma`](https://github.com/tarahcotta/state-complete) in December 2026, with their commit history.

## License

MIT
