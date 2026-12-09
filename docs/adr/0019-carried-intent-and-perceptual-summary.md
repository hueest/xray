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

Freezing stays limited to the irreducible floor: what a Bone's lost content measured and genuinely unreadable sources such as cross-origin stylesheets, `env()`, and JS-set inline custom properties.

- **Freeze content width, never the outer box.** Most elements take their width from their container (`width: auto`, stretched flex or grid items) without an explicit author rule. A Bone sets no width of its own so copied page rules size it like the original element. To replace the missing content, the Bone records its captured content-box width (or ink width for a single-line text bar) in `--xr-iw`, which base CSS holds as an empty grid column (`minmax(0, var(--xr-iw))`). Content-sized boxes take that width, filling boxes fill, and shrinking boxes shrink. A single-line text bar also sets `min-width` to the narrowest its text can get (its longest word, or its full width when wrapping is disabled), keeping tight rows from overflowing and `nowrap` tab rows scrollable.
- **Match heights to the element kind.** A `box` Bone keeps its captured height in its own `box-sizing`, and a `content-box` Bone keeps its padding and border widths (covering UA defaults on form controls). Images, SVGs, videos, and canvases keep their `aspect-ratio` instead of a fixed height so an author width or height still derives the other axis. Form controls and iframes emit captured height as a fallback beneath author rules so explicit rules like `height: 100%` inside a ratio box win. A non-inline image outside a flex or grid container gets `width: fit-content` as a fallback under all author rules (layered or not), since a `div` fills its row where an image shrinks to itself. Display overrides needed for sizing (`inline-block` for inline elements) sit with size declarations above author rules. Empty unpainted elements keep only height. Freezing a full box only matches capture width, overflowing narrower in its band and falling short wider up.
- **Known gaps.** A `display: block` button shrinks to its label on the page but fills its row as a Bone; distinguishing it requires a tag check. A `box` Bone whose label wrapped at capture inside a content-sized box records the squeezed width and does not grow past it.

### 2. Text reflows in the engine; `pretext` is capture-side only

Text height depends on content, font, width, and line-breaking rules. Measuring widths in JS at render time breaks ADR 0004's no-JS, SSR-safe render model.

Ship a width-faithful profile the browser re-wraps: leaf-scoped, name-qualified `@container` line-count bands for wrapping runs, and a single-line bar otherwise. `@chenglou/pretext` runs strictly in the dev/build capture path to compute token widths and multi-width line counts offline; it never ships to runtime adapters or Plates.

Any injected query container is leaf-scoped, name-qualified, and placed only on a full-width block carrying the node's layout role. That prevents intercepting an author's `@container` chain or collapsing shrink-to-fit boxes. Reuse an existing author container when it is already the Bone's immediate sizing context.

The wrapper fills the run's box like the original text: an `inline-grid` at `width: 100%` holding the query container in a single `minmax(<longest word>, <one-line width>)` column. Because the bar is empty, that column stands in for the text inside content-sized boxes (such as floats or table cells), bounded between the longest word and the single-line width. Placing the query container inside the column keeps size containment from collapsing the wrapper's intrinsic width.

Bands run from the run's longest word up to the width where it fits on one line. Because `pretext` breaks words wider than the line like `overflow-wrap: break-word` while pages overflow by default, its line counts below the longest word do not match the page; the narrowest band holds the line count at the longest-word width (even under `overflow-wrap: break-word` or `anywhere`, where sub-word slots are not worth emitting rules for). Step boundaries come from binary search since line counts decrease monotonically with width. A run falls back to a fixed-height bar when its line count stays constant across that range, when its longest word exceeds its box, or when its captured line count exceeds the band cap (where a capped baseline would be too short).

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
