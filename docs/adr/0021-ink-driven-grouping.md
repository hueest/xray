---
status: accepted
---

# Ink-driven grouping over a measured Light-DOM

> Supersedes [ADR 0019](./0019-carried-intent-and-perceptual-summary.md)'s adjacent-leaf merging. Builds on ADR 0019's carried intent, engine text reflow, and visual-only tests, [ADR 0004](./0004-dynamic-breakpoint-derivation.md), and [ADR 0007](./0007-content-addressed-style-classes.md). The pass pipeline contract is refined in [ADR 0022](./0022-uniform-pass-pipeline.md).

Grouping Leaves by walking the DOM and merging adjacent siblings tracked markup instead of appearance: bare text nodes had no element box to merge, flex-stretched labels shared box width even when their ink differed, and an extra wrapper `<div>` changed the resulting Bones. Group by what actually inks, bounded by the author's formatting structure, not element boxes or nesting depth.

## Decision

### 1. Capture is a pipeline of pure passes over one measured Light-DOM

Capture builds a **Light-DOM** (an in-memory IR, one per View) mirroring the rendered tree with each node's author CSS, computed style snapshot, bounding box, and `pretext`/`Range` text line dimensions. A fixed pipeline then distils it: **Measure -> Mark-ink -> Glyph-fold -> Flatten -> Superset -> Crop -> Template -> Serialize** ([ADR 0022](./0022-uniform-pass-pipeline.md)).

- Only Measure touches the browser. It snapshots everything downstream passes need in one synchronous walk, so every later pass is a pure IR transform.
- Passes are lossy, most-fidelity-preserving first; content-addressed classes at Serialize ([ADR 0007](./0007-content-addressed-style-classes.md)) serve as the final deduplication step.
- IR geometry is analysis-only and discarded at Serialize. Layout remains author-CSS-driven ([ADR 0019](./0019-carried-intent-and-perceptual-summary.md)); no Bone is positioned by captured coordinates. A Leaf's measured size, together with a text bar's leading, is the freeze floor from ADR 0019.

### 2. The grouping atom is the Run (one IFC's ink)

A **Run** is the glyph ink of a single inline formatting context (the inline content of one block box), plus any inline replaced media that reads as a glyph (height near the text height, gap within a word space). A Run spanning two or more baselines becomes a `text-block`; a single baseline becomes a `text-line`.

- **Runs never merge across block boxes.** Inline siblings are already one Run, while separate block boxes stay separate Runs. Stacked labels remain distinct while a wrapped paragraph becomes one `text-block`.
- **The IFC boundary separates Runs, not geometry.** Baseline-gap geometry alone cannot tell a wrapped paragraph from two labels stacked one line-height apart. Block-vs-inline reflects author intent and stays invariant under extra wrapper depth.
- **Glyph-fold** folds inline replaced media into an adjacent Run only when measured size and spacing match text; otherwise it stays its own shape.

### 3. Absorb is the only non-text merge

A painted surface (a box with a contrasting fill, any `box-shadow`, or a border side of 2px or more that shows against the surface under it) whose content reduces to a single Run and nothing else renders as one `box` Bone, absorbing that label. A second distinct shape or any replaced media keeps the surface as a framing container and draws the parts.

- Replaced media never absorbs: an image with overlaid text stays a `media` Bone plus text Bones.
- Absorb runs inside Mark-ink, before Glyph-fold, so one pure pass owns all paint and surface classification. As a result, a painted surface containing both a label and a non-flow icon stays a container rather than absorbing both.
- **A container's Frame is its own border.** A node that stays a container carries its border width, style, and radius for layout. Capture points each visible border side at `--xr-frame`: a side counts as visible when it has width and its alpha-blended color contrasts with the surface behind it (the element's fill composited over ancestor fills). When that surface cannot be reduced to one color (an image, gradient, or unpainted dark canvas), any non-transparent side paints. Hidden sides stay transparent so hover- or active-only borders paint nothing. Frames follow Reveal and never pulse, which is why Leaves omit them.

### 4. Five Bone kinds

The Light-DOM can carry any intermediate classification metadata needed by passes, but shipped Bones collapse to five kinds:

- `box`: non-text painted shapes and absorbed controls. Carries author `border-radius`, so circles, pills, rounded cards, and sharp rects fall out without extra kinds.
- `media`: replaced content, carrying author radius via `--xr-bone-media-border-radius`.
- `text-line`: rounded text bar.
- `text-block`: one rounded bar per line, drawn at render by a mask tiled every line height so the Plate still stores one box and a line count. Bars span the full width (ragged per-line ends from `pretext` widths remain an optional choice), and engines without the `lh` unit fall back to a solid block.
- `hidden`: explicit-only via Hint or Walker ([ADR 0018](./0018-capture-customization-hints-and-walker.md)), never inferred. Holds its measured box while painting nothing.

A text bar keeps the line box its text had. Alone on its line, it aligns to the top and carries half-leading as block margin so row height holds in normal flow as well as flex or grid items. The line box is the taller of the container's line-height and the text's own. Bars sharing a line with other measured boxes, in vertical writing modes, or inside `inline` or `display: contents` elements stay vertically centered. Any row holding text or an inline box pins its resolved px `line-height`.

## Considered alternatives

- **Tune adjacent-sibling merge thresholds:** rejected. Element boxes misrepresent ink on flex-stretched elements and bare text nodes, which thresholds cannot fix.
- **Pure-geometry ink clustering without IFC boundaries:** rejected. Wrapped paragraphs and stacked labels share identical baseline gaps.
- **Geometry-positioned bones (like boneyard's `[x, y, w, h, r]`):** rejected. Sacrifices author-CSS reflow ([ADR 0004](./0004-dynamic-breakpoint-derivation.md)).
- **More shipped Bone kinds:** rejected. Carried `border-radius` over five kinds covers circles, pills, cards, media, text, and hidden spacers without extra taxonomy.

## Consequences

- Adjacent-leaf merging from ADR 0019 is superseded, and there is no relevance score. Glyph-fold (size and spacing) and the Absorb surface test (fill, shadow, border) each answer yes or no ([ADR 0019](./0019-carried-intent-and-perceptual-summary.md)).
- Vocabulary added to `glossary.md`: Light-DOM, Run, Ink, Absorb, Glyph-fold, Mark-ink, Frame. Bone kinds are fixed at `box`, `text-line`, `text-block`, `media`, and `hidden`.
- Structural distillation passes (Flatten, Superset, Crop, Template) plug into this same pipeline ([ADR 0022](./0022-uniform-pass-pipeline.md)).
