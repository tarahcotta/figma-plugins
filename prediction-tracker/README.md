# Prediction Tracker (widget for FigJam and Figma Design)

Write down what you expect a usability test task to show **before** the first session, lock it, record each participant's result, and see whether the prediction was met. It is the Check/Explore method from the [Usability Test Synthesis Board](https://www.figma.com/community/file/1714087993026211524) as a widget.

**Get it:** [Prediction Tracker on Figma Community](https://www.figma.com/community/widget/1714155276466300113/prediction-tracker)

![The widget in each state](preview.png)

## Why lock?
A prediction written after the sessions always looks right. Locking stamps the time and your name and makes the prediction read-only, so the result can't quietly move it. To change a prediction, add a new tracker; the old one stays as the record of what you expected.

## Use it
1. Add **Prediction Tracker** from the widgets menu, one per task. It works in FigJam boards and in Figma Design files, where it can sit next to the screen being tested.
2. **Check task** (the default): write the task, set the prediction (*At least 4 of 5 pass without help*) and what you'll do if it isn't met. Select **Lock prediction**.
   **Explore task** (switch the type in the widget's toolbar): write the question instead. No pass line, just the count.
3. During or after each session, set that participant's result: **Pass**, **Pass with help**, **Fail** or **No-show**. Tap a selected result again to clear it.
4. The verdict updates as you go: *Not decided yet*, *Met already* or *Can't be met* (decided before the last session), then *Met* or *Not met*.
5. **Post result** puts a summary next to the widget: a sticky in FigJam, a small card in a Design file (Design files have no stickies). Same text either way, ready for Findings to fixes.

Counting rules: each participant counts once. *Pass without help* doesn't count help; *pass, with or without help* does. No-shows don't count toward the result, but the prediction's number doesn't change, so a no-show can make it unreachable. That's on purpose: it shows the test ran short.

Add more participants from the toolbar after locking.

## Develop
```
cd plugins/figma/prediction-tracker
npm i --no-save esbuild@0.24 typescript@5 @figma/widget-typings @figma/plugin-typings
npx tsc -p tsconfig.json   # typecheck
node build.mjs             # writes code.js
node test-logic.mjs        # verdict logic tests
```
Edit `widget-src/`, never `code.js`. CI typechecks, runs the tests and fails if `code.js` is out of date.

Try it: Figma desktop app → open a FigJam or Design file → **Widgets → Development → Import widget from manifest…** → choose `manifest.json`.

## Publish
Figma desktop app → **Widgets → Development → Prediction Tracker → Publish**. The widget's published ID (`1714155276466300113`) is in `manifest.json`. Keep it: changing it publishes a new widget instead of updating this one.

No network access, no data leaves the file. It reads your name only to stamp who locked the prediction.
