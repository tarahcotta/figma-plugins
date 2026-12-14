# Loop Doctor (Figma plugin)

Finds what breaks a Figma Motion loop before you export it, and fixes most of it in one click: tracks that don't end where they start, keyframes on the frame's own size, loops that are too long, exports that will blur or time out, and content outside the frame.

## Use it
1. Open a Design file and select a frame with a Motion timeline, or any layer inside one. Run **Plugins → Loop Doctor**.
2. The panel scans the frame's top-level timeline and lists problems in five groups. Each is labelled **Breaks the loop**, **Risk** or **Check**, and the label is written out, so colour isn't the only cue.
3. Pick a fix, or **Select layer** to see it on the canvas. Every fix is one undo step (⌘Z / Ctrl+Z).
4. **Ignore, it's intended** hides a finding you've decided is fine. It's saved on the layer, so it stays hidden for anyone who opens the file. Ignored findings are listed under **Ignored**, where you can restore them.
5. **Copy report** copies every finding as text, to paste into a review or a handoff note.

Selecting another frame scans it again.

### What it checks

| Group | Check | One-click fix |
|---|---|---|
| Frame | Keyframes on the top frame's own **width or height**. Figma records these when you resize a frame with the timeline open, and the frame then resizes while it plays (1920 → 1080). Any other keyframes on the top frame are flagged too. | **Keep W×H**: removes the keyframes and fixes the frame at the start or end size |
| Length | A timeline of **30 s or longer**. Figma rejected a loop of exactly 30 s, so the limit is "under 30". | **Retime to 29 s**: scales every keyframe and animation style, so the motion keeps its shape |
| Loop seams | A track whose **value at the end differs from its start** (position, scale, opacity, colour, effects, everything that has keyframes) | **Return to start**: edits the last keyframe, or adds one at the loop end |
| | A **rotation** that doesn't end on a full turn | **Snap to full turns**: stretches all keyframes evenly. If the angle divides 360 (60°, 36°…) it's shown as *Check*, with **Mark as 6-fold symmetric** |
| | A **position** shift that's a whole fraction of the layer's size (a 640 px star field moving 320 px) | **Mark as repeating every 320 px**: marks it as a seamless tiled pattern |
| | **Keyframes after the loop end**. These never play, so the loop cuts in mid-move. | **Trim to loop end** |
| | **Animation styles** (timing only; see the limits below) | – |
| Export | The frame is too small for your **export width**. Video export stops at 10× the frame's size. | **Make a 2160 px copy**: a rescaled copy beside the original; rescaling scales the motion too |
| | **Blur, background blur, glass**, or shadows and glows on more than 4 layers, or animated effects. These caused export timeouts. | **Turn these effects off**: hides them and keeps them in the file |
| | More than 1,500 layers, 400 vector layers or 10,000 keyframes | – (flatten or rasterize what doesn't move) |
| Bounds | **Clip content** is off on the frame | **Turn on Clip content** |
| | Layers that sit **entirely outside** the frame and don't move: never seen, still rendered | **Hide them** |

Set your export width and the limits under **Settings**. They're saved on your computer.

### Loops it knows are fine
A seam check that only compares each layer with itself gets three kinds of loop wrong. Loop Doctor doesn't flag them:
- **Hidden at the loop point.** If a layer (or a parent) is at opacity 0 at both the start and the end, it can jump unseen.
- **Hand-offs.** Ring 1 ends exactly where ring 6 started, as in a tunnel where every ring moves one slot. Each layer jumps, but the picture doesn't. Loop Doctor checks for a sibling with the same type, size and position whose start values match this layer's end values.
- **Symmetry and tiles you've confirmed.** Once you confirm that a layer repeats every 60° or 320 px, it's saved on the layer.

### Limits of the Plugin API
These were checked against Figma's Plugin API (typings 1.143, Motion is in beta):
- **Animation styles**: the API returns a style's offset and duration, but not its end values in an editable form, so Loop Doctor checks that a style ends inside the loop. You have to check its seam by eye.
- **Visibility keyframes**: Figma currently throws "Unsupported base value type" when it reads keyframes on a layer with visibility keyframes. Loop Doctor lists such layers as "Can't read the keyframes" and checks the rest.
- **Between keyframes** values are estimated linearly, which ignores easing. Seams use the keyframes themselves, which are exact; only the cut value from **Trim to loop end** is an estimate.
- **Export**: the plugin can't run or measure a video export. The 10× cap, the effects and the layer counts are known causes of failed exports, not a guarantee.
- **Motion off**: Motion's plugin API is in beta. If it isn't enabled for your account, the panel says so instead of scanning.

## Develop
```
cd plugins/figma/loop-doctor
npm i --no-save esbuild@0.24 typescript@5 @figma/plugin-typings
npx tsc -p tsconfig.json   # typecheck
node build.mjs             # writes code.js
node test-logic.mjs        # seam, rotation, tile, hand-off, retime and export tests
```
Edit `src/` and `ui.html`, never `code.js`.
- `src/logic.ts`: pure logic (seams, fixes as new tracks, report text). No `figma` global, so the tests run in Node.
- `src/scan.ts`: reads a frame and turns it into findings; applies fixes.
- `src/code.ts`: panel messages, selection, settings, ignored findings.
- `ui.html`: the panel. It renders what `code.ts` sends.

Try it: Figma desktop app → open a Design file → **Plugins → Development → Import plugin from manifest…** → choose `manifest.json`.

To add it to the repo's CI, add a step like the Heuristic Review one to `.github/workflows/check.yml`:
```yaml
      - name: Loop Doctor plugin (typecheck, logic tests, code.js up to date)
        working-directory: plugins/figma/loop-doctor
        run: |
          npm i --no-save --no-audit --no-fund esbuild@0.24 typescript@5 @figma/plugin-typings
          npx tsc -p tsconfig.json
          node test-logic.mjs
          node build.mjs
          git diff --exit-code code.js || (echo "::error::Run 'node plugins/figma/loop-doctor/build.mjs' and commit code.js." && exit 1)
```

## Publish
1. Test it in the desktop app on a few real loops, including one with a fix you then undo.
2. Prepare the listing: an icon, a cover image, a tagline (for example *"Find and fix what breaks a Motion loop before you export"*) and a description. The table above works as the description.
3. Figma desktop app → **Plugins → Manage plugins** → Loop Doctor → **Publish**. Figma reviews plugins before they appear on Community.
4. Figma gives the plugin a permanent ID the first time. Put it in `manifest.json` in place of `loop-doctor-dev` and commit it. Keep it: changing it publishes a new plugin instead of updating this one.

No network access. The plugin stores only two things in the file: findings you've ignored, and symmetry or tile sizes you've confirmed, both as shared plugin data on the layer (namespace `loopdoctor`).
