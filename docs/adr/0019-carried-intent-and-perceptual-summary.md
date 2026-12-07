---
status: accepted
---

# Carried intent and perceptual summary

> Amends [ADR 0005](./0005-css-extraction-copies-author-rules.md) (removes its frozen `var()` and heuristic px-grid costs) and builds on [ADR 0004](./0004-dynamic-breakpoint-derivation.md) and [ADR 0007](./0007-content-addressed-style-classes.md). Adjacent-leaf grouping is superseded by [ADR 0021](./0021-ink-driven-grouping.md); carried intent, engine text reflow, and visual-only tests stand, and structural passes live in [ADR 0022](./0022-uniform-pass-pipeline.md).

Improving Fidelity by carrying responsive layout and text wrapping tends to grow Plates, while transcribing the DOM 1:1 already carries wasted weight. The resolution is to carry author intent plus a perceptual summary and let the browser re-derive the rest, instead of freezing computed values.

## Decision

### 1. Carry intent; freeze only the irreducible

ADR 0005 copied author rules over computed styles, but froze `var()` to capture-time values and reconstructed px-only grid tracks by heuristic. Both froze output where the author wrote intent.

Carry author custom-property definitions on the Plate's scoped root (or the node that redefines them) when a referenced token varies across `@media` or `@container` conditions. Inline constant tokens, which is smaller and equivalent. Self-containment (ADR 0003) stays intact because the Plate emits its own custom properties in its scoped stylesheet and depends on nothing in the consumer's build.

A frozen token takes the unconditional author definition in scope on the nearest matching ancestor of the reading element, with its own `var()` references resolved at that scope. Author text takes priority over computed style so aliases to carried tokens or expressions like `clamp()` stay live. If no definition is in scope, resolution falls back to the element's computed value and then the `var()` fallback, preventing subtree-scoped tokens from leaking across components. A rule matched by elements in different scopes splits into one rule per resolved value.

Freezing stays limited to the irreducible floor: content-measured leaf and text sizes (which no author rule defines) and genuinely unreadable sources such as cross-origin stylesheets, `env()`, and JS-set inline custom properties.

### 2. Text reflows in the engine; `pretext` is capture-side only

Text height depends on content, font, width, and line-breaking rules. Measuring widths in JS at render time breaks ADR 0004's no-JS, SSR-safe render model.

Ship a width-faithful profile the browser re-wraps: leaf-scoped, name-qualified `@container` line-count bands for wrapping runs, and a single-line bar otherwise. `@chenglou/pretext` runs strictly in the dev/build capture path to compute token widths and multi-width line counts offline; it never ships to runtime adapters or Plates.

Any injected query container is leaf-scoped, name-qualified, and placed only on a full-width block carrying the node's layout role. That prevents intercepting an author's `@container` chain or collapsing shrink-to-fit boxes. Reuse an existing author container when it is already the Bone's immediate sizing context.

Bands stop at the captured width. The wrapper keeps the width its run was captured at and can only narrow, so bands above that width never match.

### 3. Perceptual summary from measurable visual tests

A Plate is a perceptual summary, not a DOM transcription. Ink-driven grouping and Absorb live in [ADR 0021](./0021-ink-driven-grouping.md); structural distillation passes (Flatten, Superset, Crop, Template) live in [ADR 0022](./0022-uniform-pass-pipeline.md).

Two yes-or-no tests decide what reads as one, with no graded relevance score:

- **Glyph-fold:** an inline mark reads as a letter when it is text-height and sits within a word gap of the text beside it.
- **Absorb surface:** an element stands out when it paints a contrasting fill, any `box-shadow`, or a border side of 2px or more that shows against the surface under it. Measure answers this once per element and stores a single boolean on the Light-DOM node.

Both tests rely on measurable visual signals only, computed from the DOM tree, CSSOM, geometry, and resolved colors and fonts already collected during Measure. They never use rasterized pixels, computer vision, or semantic markup (`<button>`, landmarks, ARIA). Semantic roles neither correlate reliably with how an element looks nor appear consistently across real markup, and visual signals (size, contrast) guard themselves regardless of markup. Replaced-media tag checks are separate: they determine what an element paints, not whether it stands out.

## Considered alternatives

- **Keep freezing `var()` and px grids:** rejected. Responsive drift is the exact problem copied author rules exist to avoid.
- **Run a text-reflow model at render time:** rejected. Reintroduces JS width measurement and breaks SSR safety (ADR 0004).
- **Use semantic roles as visual signals or non-drop guards:** rejected. Semantic roles are unreliable on correlation and coverage, and visual signals (size, contrast) guard themselves regardless of markup.

## Consequences

- ADR 0005's frozen `var()` and grid-track heuristic trade-offs are replaced by conditional custom-property carrying.
- `@chenglou/pretext` is confined to dev/build capture; runtime adapters and shipped Plates stay free of it.
- There is no relevance score; Glyph-fold and Absorb surface detection each answer yes or no ([ADR 0021](./0021-ink-driven-grouping.md)), while structural passes are governed by [ADR 0022](./0022-uniform-pass-pipeline.md).
