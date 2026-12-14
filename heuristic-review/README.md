# Heuristic Review (Figma plugin)

Pin heuristic evaluation findings on the layers they're about, see what you haven't checked yet, and paste the results into the [Heuristic Evaluation Board](https://www.figma.com/community/file/1714063056378856103). Works for one evaluator or a team; in team mode, ratings stay independent until everyone is done.

![The panel: Add, Findings, team mode, Coverage, Export, Re-rate](preview.png)

## Use it
1. Open a Figma Design file with the screens you're evaluating and run **Plugins → Heuristic Review**.
2. **Add:** select the layer the problem is about, pick the heuristic and a severity (the 0–4 scale is spelled out as you choose), write the problem and an optional fix. ⌘/Ctrl + Enter adds it.
3. **Findings:** everything you've found, by screen, worst first. **Go to layer** selects and zooms to it. Selecting a pin on the canvas opens its finding.
4. **Coverage:** heuristics with no findings and screens with no findings on this page. An empty heuristic usually means it hasn't been checked yet, not that it passes.
5. **Export:** the Severity counts table, the Fix first table (severity 3 and 4) and the findings as sticky text, in the board's exact columns. Copy, then paste into the board.

### On your own
- Findings show on the canvas as small pins next to the layer: **H5 · 3** means heuristic 5, severity 3.
- **Re-rate with fresh eyes** (in Findings): later, rate your findings again with your first ratings hidden. Where the two differ, you choose which holds. It's the closest one person gets to a second opinion: you're independent of your first impression.

### As a team
1. Switch to **Team** before anyone starts.
2. Each evaluator runs the plugin and adds findings. You only see your own, and nothing goes on the canvas (it's shared, so pins would give ratings away).
3. When you're finished, select **My pass is done**. Everyone sees who is done.
4. When all are done, select **Reveal everyone's findings**. Pins appear for everyone.
5. **Possible duplicates** groups findings on the same screen and heuristic, with every rating ("rated 2, 3, 4"). A spread of 2 or more is marked **Discuss**. Tick **Same problem: count once** and set the agreed severity; the export then counts it once and keeps all the ratings on the sticky.

Each evaluator's findings are stored separately in the file, so people working at the same time never overwrite each other. Hidden means hidden in the plugin: anyone who inspects the file's plugin data could find them. It keeps an honest team independent; it isn't a lock.

## Develop
```
cd plugins/figma/heuristic-review
npm i --no-save esbuild@0.24 typescript@5 @figma/plugin-typings
npx tsc -p tsconfig.json   # typecheck
node build.mjs             # writes code.js
node test-logic.mjs        # grouping, coverage and export tests
```
Edit `src/` and `ui.html`, never `code.js`. CI typechecks, runs the tests and fails if `code.js` is out of date.

Try it: Figma desktop app → open a Design file → **Plugins → Development → Import plugin from manifest…** → choose `manifest.json`.

## Publish
Figma desktop app → **Plugins → Manage plugins** → Publish. Figma assigns the plugin's ID on first publish; put it in `manifest.json` in place of `heuristic-review-dev` and commit it, or later updates publish as a new plugin.

No network access. Your Figma name is stored with your findings so teammates can see who found what.
