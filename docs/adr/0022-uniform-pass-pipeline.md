---
status: accepted
---

# Capture runs annotate-only passes and serializes each Plate once

> Extends [ADR 0021](./0021-ink-driven-grouping.md) §1 into a pass contract. Keeps [ADR 0004](./0004-dynamic-breakpoint-derivation.md) and [ADR 0008](./0008-framework-agnostic-core-thin-adapters.md) intact, and folds [ADR 0007](./0007-content-addressed-style-classes.md) content-addressing into Serialize.

Mixing destructive tree-mutating passes with non-destructive ones, reading live `CSSStyleDeclaration` objects inside passes, and splitting emission across the browser/server boundary causes tree-surgery bugs and fragile pass ordering. Instead, Measure snapshots the DOM once into a Light-DOM IR, Distil passes annotate it in a fixed order, and Serialize projects the finished Plate once in the browser.

## Decision

### 1. Core versus orchestration

The framework-agnostic core walks one element subtree and returns or augments a `PlateIR`. Stitches and Views belong to orchestration above the core: the framework adapter ([ADR 0008](./0008-framework-agnostic-core-thin-adapters.md)) and dev client invoke capture per `<Skeleton>` boundary and per View, combining results into one per-Plate bundle. Collect (choosing roots, stopping at nested `<Skeleton>` Stitches, and enforcing size limits) is owned by orchestration, not a pass.

### 2. Per-Plate IR bundle, serialized once in the browser

`PlateIR` holds a Plate's Views side by side (`{ views: ViewIR[] }`) without merging them into one tree ([ADR 0004](./0004-dynamic-breakpoint-derivation.md)). Views are captured in one Session over the same live DOM; any future cross-View pass can match nodes by element identity in-session without restructuring the pipeline.

Serialize runs once in the browser over the complete bundle. Analysis geometry never crosses the wire, and there is no server-side merge: re-capturing a Plate replaces the committed artifact.

### 3. Passes are whole-IR transforms in a fixed order

Passes have signature `PlateIR -> PlateIR` rather than acting as per-node visitors, because non-local passes (Superset, Template) need the full measured tree. The order is fixed and load-bearing:

**Walker -> Mark-ink -> Glyph-fold -> Flatten -> Superset -> Crop -> Template -> Serialize**

Each stage sees the annotations left by earlier stages: measure faithfully, classify ink and surfaces, drop imperceptible, covered, and off-screen Bones, then compress the surviving visible Bones with Template last so it counts on-screen survivors rather than raw DOM nodes.

- **IR-only reads:** passes read only snapshotted fields, never live DOM APIs. Fold bounds thread down the IR during Crop; ancestor signals that climb above the capture root (nearest painted background, base font size) are resolved once at Measure and inherited through the IR.
- **Effective geometry:** because earlier passes do not mutate structure, merging annotations record an effective box on the surviving node. Downstream geometry passes read the override when present (else raw `box`) and skip `dropped` nodes.
- **Opaque Stitches:** a Stitch has no box ([ADR 0006](./0006-nested-skeletons-stitch-by-reference.md)), so no pass treats it as a container, subset, fold target, flatten target, or crop candidate, and no pass descends into it.

### 4. Annotate-only passes; Serialize is the sole projection

With the single exception of Template collapsing a sibling run's cells in place and recording `count`, Distil passes only add annotations and never delete, restructure, or overwrite prior ones. Annotations compose: a node kept by one pass can still be marked `dropped` by a later pass, and `dropped` wins at Serialize.

| Annotation         | Set by                                       | Realized by Serialize as                         |
| ------------------ | -------------------------------------------- | ------------------------------------------------ |
| `dropped {reason}` | Walker, Mark-ink, Glyph-fold, Superset, Crop | omit the node and its entire subtree             |
| `count = N`        | Template                                     | expand the representative cell back to N         |
| `flattened`        | Flatten                                      | splice the wrapper out and hoist its children    |
| `folded {box,...}` | Glyph-fold                                   | resize the inner text bar to the icon+text union |
| size/dim override  | Template (median dimensions)                 | apply the override onto the surviving Bone       |

Drop reasons cover `ignored` (Walker `ctx.ignore()` only; `data-xr-ignore` is skipped at Collect and never enters the IR), `invisible` (`visibility: hidden` or near-zero opacity), `absorbed` (a painted surface reduced to one label), `collapsed` (`data-xr-bone-kind` or `ctx.bone()`), `folded` (glyph-sized inline media folded into a text bar), `subset` / `orphaned` (Superset), and `cropped` (Crop).

Serialize is the single place structure changes: it realizes every annotation, drops inert font and text declarations (keeping `line-height` for inline flow and `font-size` when relative units depend on it), content-addresses rules into shared classes ([ADR 0007](./0007-content-addressed-style-classes.md)), and attaches View Gates ([ADR 0004](./0004-dynamic-breakpoint-derivation.md)).

### 5. Measure is the only browser-coupled stage

Measure reads `getComputedStyle`, bounding boxes, scroll dimensions, resolved colors, and `pretext` line widths once per node (eager-loading lazy images and awaiting `decode()` within the Settle cap, [ADR 0025](./0025-capture-performance.md)), and snapshots the needed computed properties into a frozen `LiteStyleDeclaration` plain object. Passes receive no live `CSSStyleDeclaration`, making DOM isolation structural and allowing unit tests to feed synthetic IRs.

Measure keeps only the skips that cannot wait: Stitch boundaries, `data-xr-ignore`, and `display: none`. All classification (paint kind, Bone kind, invisibility, Absorb, Glyph-fold, Walker) runs post-Measure.

## Pass semantics

- **Glyph-fold:** merges a glyph-sized media icon into an adjacent label's inner synthetic `text-line` bar inside non-wrapping horizontal flex rows (`flex` / `inline-flex`, `flex-direction: row`, `flex-wrap: nowrap`, fixed column gap, without `space-between` / `space-around` / `space-evenly`). Annotating the inner bar rather than the outer element preserves outer `flex`, margin, and line-box rules. Declines when dropping the icon would shift siblings or tracks (grid/table rows, painted surfaces, padded/bordered/horizontally-margined/fixed-width labels, fractional `flex-grow < 1`, multiple growing siblings, trailing icons after a growing label, or childless element-backed `text-line` Hints) and preserves the line-height cap on `--xr-b`.
- **Flatten:** removes passthrough or coincident wrapper chains while preserving layout and accumulated spacing; never crosses a Stitch. Keeps wrappers carrying properties their box does not show: a border, a pinned `line-height`, an author `width`, `min-width`, or `max-width` (since a Bone takes its width from surrounding rules, ADR 0019), or a `text-align`, `direction`, or `writing-mode` differing from the parent.
- **Superset:** drops any Bone whose box lies wholly inside a solid (`box` or `media`) Bone's box, regardless of stacking or opacity. Outline or paint-less containers keep their children.
- **Crop:** drops Bones, hidden Bones, and empty containers past the bottom or right fold, then prunes orphaned containers with no spacer because off-screen content causes no layout shift (LTR-first horizontally). Dropping unpainted nodes prevents empty containers and their Frames from surviving orphan pruning, and nodes with no area fall back to their nearest boxed ancestor. Two folds apply:
  - **Clipping ancestors:** scrolling or `overflow`-clipping ancestors fold at `CROP_BUFFER` times their visible height and width from their own top-left corner.
  - **Plate fold:** measured from the Plate's top-left corner (the minimum top and left of its outermost boxes, descending through `display: contents` roots) rather than the viewport so off-screen components do not capture empty. Defaults to `2400px` vertically (matching Sweep height for consistent cross-machine Plates) and `'150vw'` horizontally.
  - **Pinned elements:** `position: fixed` elements and `position: sticky` elements resting at their `top` inset neither set the Plate corner nor get dropped by the Plate fold (clipping ancestors inside them still fold their content). Unstuck sticky elements crop normally; `bottom`-stuck elements are not detected because the pass has no window height.
  - **Configuration:** `crop.height` and `crop.width` set axis limits in Vite's `dev.capture`, the React `capture` prop, and `captureElement` options, accepting pixel numbers, capture-time CSS lengths, or `Infinity`.
- **Template:** collapses a run of consecutive similar sibling cells to one representative cell plus `count` when at least two-thirds match, preventing a minority variant from distorting the run.

## Considered alternatives

- **Single-walk per-node plugins:** rejected. Non-local passes (Superset, Template) need the complete tree.
- **In-place mutating passes:** rejected. Causes tree-surgery bugs and hidden pass coupling.
- **Keeping live `CSSStyleDeclaration` on IR nodes:** rejected. Ties passes to the live DOM and breaks async or offline testing.
- **Server-side merge after per-View emission:** rejected. Splits projection across the wire and forces geometry or partial state onto disk.
- **Forced-aligned multi-View tree:** rejected. Reintroduces the unreliable cross-View tree alignment rejected in [ADR 0004](./0004-dynamic-breakpoint-derivation.md).
- **Additional lossy passes:** atomic CSS factoring was rejected (brotli payloads grew due to longer class lists); Depth-LOD was shelved (subtree depth does not correlate with visual importance); Quantize was postponed (coarse rounding compounds vertical-rhythm drift); sub-threshold ink drop is held pending a relevance guard against localized reflow.

## Consequences

- The end-to-end pipeline is **Collect -> Measure -> Distil -> Serialize -> Bundle**. Serialize writes the gated `StoredPlate` to `src/plates/`; Bundle performs build-time host-coupled lowering without mutating committed Plates.
- Captured output is judged by visual Fidelity and behavioral tests rather than byte stability.
- Cross-View deduplication passes remain deferred, with `PlateIR` ready if needed later.
