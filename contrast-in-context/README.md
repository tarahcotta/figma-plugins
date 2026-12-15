# Contrast in Context (FigJam + Figma widget)

Drop the widget on a board next to some text and press **Check nearby text**. It finds every text layer, sticky and shape-with-text within a set distance and reports WCAG 2.x contrast for each one. That includes text on gradients and photos, where it samples the real pixels behind the letters. Results stay on the canvas for the whole team to see, and they show when they were checked.

**Status:** [submitted to Community](https://www.figma.com/community/widget/1714780914706457626/contrast-in-context), in review. The contrast math, the sampling logic and every widget state pass the tests (`node test/run.js`, 15 tests). It hasn't been run inside Figma yet, so export and section handling still need a real board.

## What it does

- **Finds text near itself**: within 200, 400, 800 or 1600 px (toolbar dropdown), up to 40 layers, nearest first. Failures are listed first.
- **Solid backgrounds**: stickies and shapes use their own fill. Text layers get the same pixel path, which reports "solid background" when only one color is found.
- **Gradients and images**: it composites everything under the text (the page color, section fills, lower layers and the parent frame) and then removes the glyphs using the text layer's own alpha, plus a 1 px ring for anti-aliasing. What's left is the real background around the letters. Every remaining color is tested.
- **Verdict** = the worst background color covering at least 0.5% of the sampled area. The row also shows the range ("Ranges 2.1–8.3:1") and how much of the text fails ("Fails AA behind 42% of the text").
- **Says when it can't measure**, and why: gradient or image text fills, blend modes, see-through shapes, text that fills its whole box, or backgrounds too large to sample sharply.
- **WCAG rules**: 4.5:1 / 3:1 for AA and 7:1 / 4.5:1 for AAA. Large text is 24 px or larger, or 18.66 px and bold (700 or heavier). Ratios are truncated, not rounded, so 4.499 never shows as 4.50.
- Click a row to select and zoom to that layer.

## Run it locally

1. Figma desktop app, then open a FigJam board (or a Figma Design file).
2. **Widgets → Development → Import widget from manifest…** (in Figma Design: Plugins → Development → Import plugin from manifest…).
3. Choose `manifest.json` in this folder, then place the widget from **Widgets → Development**.

No build step: `code.js` is plain JavaScript and uses `figma.widget.h()` in place of JSX, the same setup as Annotation Placer. No network access.

Tests: `node test/run.js` (Node 18+, no dependencies).

## Files

- `manifest.json`: widget manifest for FigJam and Figma, with dynamic page access and no network access.
- `code.js`: the widget, which finds nearby text, exports the backdrop layers and renders results.
- `ui.html`: a hidden iframe that decodes the PNGs and does the pixel math, because the widget sandbox can't decode images. The WCAG math lives in its `<script id="core">` block, which the tests load.
- `test/run.js`: unit tests for the math and sampling, plus render tests for each widget state.

## Publish to Community

Submitted to Figma Community on 2026-12-15 as [Contrast in Context](https://www.figma.com/community/widget/1714780914706457626/contrast-in-context), widget id `1714780914706457626`, waiting for Figma's review. Keep this id in `manifest.json`: a different id publishes a new widget instead of updating this one.

Still open: **CC-2**. After you switch the toolbar to AAA or change the distance, the header shows the new setting but the rows keep their old results until you re-check. The fix is to store the level and distance with each result and show "Settings changed: re-check" when they no longer match.

To publish an update: Figma desktop app → **Widgets → Development → Contrast in Context → Publish new version**.

## Design trade-offs

**1. Not live, on purpose.** Widgets only run code while someone interacts with them. Figma gives an idle widget no document-change events, so a live widget would mean running constantly, which Figma blocks. The widget shows "Checked Dec 14, 1:40 PM. Results don't update on their own" instead of looking current when it isn't. *Heuristic: visibility of system status.* An out-of-date "Pass" is worse than no result.

**2. Worst case, with the specks ignored.** A strict minimum lets one stray anti-aliased pixel from a neighbouring shape fail the text. An average hides the bright corner of a photo where the headline vanishes. The widget uses the worst color that covers at least 0.5% of the sampled area, and also reports the share that fails. That share is what helps a designer decide: "fails behind 3%" means nudging the text, while "fails behind 60%" means adding a scrim.

**3. "Can't measure" instead of a guess.** WCAG 2.x defines contrast between two colors. Gradient text, blend modes and see-through shapes don't have one answer. Showing a number would look precise without being trustworthy, so those rows get an amber "Can't measure" with the reason. *Heuristic: help users recognize and recover from errors.* Each reason says what to change.

**4. Proximity instead of selection.** A plugin checks what you selected. A widget on a board checks what's around it, which matches how FigJam reviews work: one checker per section, pinned next to the work, visible to everyone. The cost is that "nearby" is fuzzy, so the search distance is in the toolbar and shown in the header.

**5. Reads the background around the letters, not under them.** The pixels under each glyph are covered by the glyph. The widget samples the gaps between and around the letters inside the text box. That's an accurate stand-in for what's directly behind them, except where a pattern changes faster than the gaps between letters (fine noise or halftones).

## Known limits

- Layers stacked *above* the text inside the same frame, such as an overlay, are read as background.
- Ancestor opacity is applied to the text but not to the exported backdrop.
- Sticky or shape text with mixed styles is reported as "can't measure".
- WCAG 2.x only. APCA (the draft WCAG 3 method) is a possible later toggle.

## Prior art (checked 2026-12-14)

- **Contrast by WillowTree** (Figma plugin, 534k users): already samples images and gradients behind a selection and passes text only if every sampled color passes. It also scans whole pages. It lives in a plugin panel, works on the current selection, and leaves nothing on the canvas.
- **Contrast Checker (Zach Inglis)** and **Color Contrast Checker (Nate Mandreza)** are the top widgets. You type or pick the two colors yourself. Neither finds text automatically or samples images.
- The gap this widget fills is a **persistent, shared, on-canvas** record that finds text automatically and measures image backgrounds. A comment on WillowTree's page asks for exactly this: a box of contrast values kept on the canvas.
