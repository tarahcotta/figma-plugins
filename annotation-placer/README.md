# A11y Annotation Placer (Figma plugin)

Places accessibility annotations on a design: focus-order pins, skip links, focus traps, name/role/state markers, heading tags, landmark regions, alt-text, live-region and motion markers. Each one can come with a spec card in the margin.

- **Uses the A11y Annotations Kit** components when they're in the file (copy them in, or enable the kit as a library and place one instance first). Otherwise it draws identical annotations, so it works in any file.
- **Never edits your design.** Everything goes on an `A11y annotations` overlay layer at the top of the page, linked to its target layer.
- **Numbers in reading order** (top to bottom, left to right) or in the order you selected layers, and carries on from the highest number already on the page.
- **Renumber focus** closes gaps after you delete stops, and updates the matching cards.
- **Follow layers** moves markers after the design changes, and flags annotations whose layer was deleted (`⚠ orphan`).
- Spec cards come pre-filled: the layer name becomes the title, the role is guessed from the layer name (toggle → switch, tab → tab, field → textbox…), and the WCAG criteria are listed.

## Run it locally
1. Figma desktop app → **Plugins → Development → Import plugin from manifest…**
2. Choose `manifest.json` in this folder.
3. Select layers, pick a kind, press **Place on selection**.

No build step: `code.js` is plain JavaScript. The plugin has no network access.

## Publish to Community
Replace `"id"` in `manifest.json` with the ID Figma assigns when you choose **Publish**, then add a cover image and screenshots in the publish dialog.
