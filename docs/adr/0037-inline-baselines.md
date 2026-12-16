---
status: accepted
---

# Preserve inline baselines with CSS

The browser uses the first flex item's baseline to align an `inline-flex` control with its line. An SVG contributes its bottom edge, whereas an empty grid that gives a `media` Bone its intrinsic width can contribute its top edge instead. The icon keeps its size while shifting the control and the following row.

Filling the `media` Bone's height puts the grid's baseline at the bottom. This keeps the intrinsic width hint without overriding the control's alignment or adding layout containment.

On a shared line, `vertical-align: middle` centers a `text-line` bar on the parent's x-height rather than the text it replaces. A single-line Run supplies a zero-width space to the same grid, with line height equal to the bar thickness, so the browser supplies the font baseline without storing font metrics. The [line box and margins](0021-ink-driven-grouping.md) still reserve the captured space, and solo bars stay top-aligned.
