---
title: Glossary
description: Every xray term defined, with the words each one replaces.
---

xray captures the real rendered DOM of components as you browse your dev server, then renders faithful skeleton loading states from those captures. This glossary keeps the rendered UI and the stored artifact distinct so the two never share a word. For design rationale behind these terms, see the [decision records on GitHub](https://github.com/hueest/xray/tree/main/docs/adr).

### Absorb

The only non-text merge: a painted surface (a box with a contrasting fill, any box-shadow, or a border side of 2px or more that shows against the surface under it) whose content reduces to a single Run and nothing else renders as one box Bone, subsuming that label. A second distinct shape inside, or any replaced media, keeps it as a container that draws its parts inside the surface frame.
_Avoid_: subsume, swallow, collapse, flatten

### Annotation

A field a Distil pass attaches to a Light-DOM node (`dropped`, `count`, `flattened`, `folded`, or a size override) without deleting, merging, or overwriting an earlier one. Annotations accumulate and compose, and Serialize realizes each one.
_Avoid_: hint (the author's DOM attribute), mutation, patch

### Bake

The build-time lowering of a committed Plate module (`src/plates/<name>.ts`) into its importer's chunk. The virtual module emits a tree-only default export plus its CSS imports per chunk, with no global registry.
_Avoid_: bundle (the broader seam), inline

### Blink

The one-shot dev visual confirming that a save changed the Plate on disk: a sharp negative invert framed by a soft shadow ring over the captured element's box. Under `prefers-reduced-motion: reduce`, Blink drops the invert and pulses only the ring. Dev-only.
_Avoid_: flash, exposure, blip

### Bone

A single placeholder shape inside a Skeleton, styled by `--xr-bone-*` tokens. A Bone is one of five kinds: `box` (a rounded rectangle carrying author border-radius), `text-line`, `text-block`, `media` (replaced content with its own radius token), or `hidden` (explicit-only via a Hint or Walker; holds its measured box without painting). A Bone sets no width of its own; copied page rules size it like its original element, and the captured content width caps how wide it grows on its own. A Bone is the on-screen rendering of a Plate's Leaf.
_Avoid_: leaf (the structural node), chip, block (alone; `text-block` is a kind), text (alone; the kind is `text-line`)

### Bundle

The build-time seam that applies host-coupled optimizations (such as opt-in Tailwind class passthrough) without storing host dependencies inside the committed Plate. Serialize writes the framework-agnostic Plate; Bundle couples it to the host app.
_Avoid_: build, pack, emit

### Capture

The dev-time act of serializing a live component's rendered subtree into a Plate as you browse. A Plate's name comes from its virtual-module specifier (`virtual:xray/plates/<name>`) and travels with the imported Plate; you never pass a name string at a call site.
_Avoid_: expose, snapshot, crawl, scan

### Chunk

The shipped render unit produced when a Plate's tree lowers at build time: pre-serialized HTML string runs with a mount point for each Stitch. Adapters inject strings instead of walking a tree, keeping framework serializers out of client bundles.
_Avoid_: fragment, block, node

### Classify

The content-addressing transform inside Serialize. Each distinct `(cascade-rank, media, declarations)` rule body becomes one per-plate class emitted once in cascade order, and nodes replace their IDs with class tokens. Distinct from Mark-ink, which classifies what a node paints.
_Avoid_: hash (names are sequential), dedup (the effect, not the act)

### Collect

The stage before Measure that decides what enters a capture: which elements are roots, where the walk stops (nested `<Skeleton>` elements become Stitches), and the breadth, depth, and node-count limits past which a capture is refused rather than truncated.
_Avoid_: walk, gather, cap

### Continuation

A standalone `<Skeleton>` that takes over a Stitch a parent skeleton was already rendering. Because the region was already visible on screen, it reveals immediately with no grace delay or fade. Detected through a live-stitch registry rather than wall-clock timing.
_Avoid_: handoff, remount, resume

### Coverage

The per-Plate record of which viewport-width bands hold a captured View and which are missing. Displayed in the HUD from committed plate files (including bands captured as empty). Running a Sweep fills Coverage automatically.
_Avoid_: completeness, progress

### Crop

The Distil pass that drops every Bone past the **fold** on either axis, per View. It also drops hidden Bones and empty containers past the fold so no empty container shell survives. A fold is 1.5 times the visible height or width of a Bone's nearest scrolling or clipping ancestor, or a fixed distance down and across from the Plate's top-left corner (2400px down and 1.5 View widths across by default, configurable via `crop`). Measuring from the Plate keeps visible skeleton content regardless of page position, and pinned elements (`position: fixed` or stuck `position: sticky`) are exempt from the Plate fold. No spacer is reserved because off-screen content causes no layout shift. Distinct from Superset (overlap) and Flatten (wrapper chains).
_Avoid_: fold (collides with Glyph-fold), clip, truncate, defer

### Diagnostic

A dev-only record of a capture degradation (such as an unreadable cross-origin stylesheet, a skipped pseudo-class, or a refused subtree). Diagnostics are logged as a single reduced-Fidelity report and never written to the committed Plate or shipped to production.
_Avoid_: warning, error, telemetry

### Distil

The stage between Measure and Serialize: a fixed pipeline of passes (Walker, Mark-ink, Glyph-fold, Flatten, Superset, Crop, Template) that reduces the measured Light-DOM to what a viewer perceives. Every pass except Template only adds Annotations that Serialize realizes; Template collapses uniform sibling runs in place and records the repeat count.
_Avoid_: reduce, optimize, minify, shrink, compress (Template's job)

### Fidelity

How accurately a Skeleton matches the layout, shape, and rhythm of the component it stands in for at a glance. Every capture decision and Distil pass balances Fidelity against payload size.
_Avoid_: accuracy, quality, pixel-perfection

### Fixture

Stored render-input `data` for a `<Skeleton>`, written during development into the plate module (`src/plates/<name>.ts`) as `export const fixture = ... as const`. A Fixture stores input data; a Plate stores rendered structure. Each Plate holds at most one viewport-independent Fixture, excluded from production builds. The generated `xray-env.gen.d.ts` derives its type so TypeScript flags stale Fixtures when your `data` type changes.
_Avoid_: mock, stub, snapshot, "captured fixture"

### Flatten

The Distil pass that collapses geometry-redundant wrapper chains (a wrapper whose box matches its child, or an ancestor that only adds spacing) while preserving accumulated spacing. Keeps wrappers that carry properties their box does not show, such as a border, a pinned line height, or an inherited alignment or direction. Preserves responsive layout and never crosses a Stitch.
_Avoid_: prune, contract, collapse, fuse

### Frame

A container's visible border, painted as a static line so cards and rows keep their outline while Bones pulse inside. Capture checks each side against the surface behind it and paints only visible sides, keeping hover- or active-only transparent borders out. Frames follow Reveal and never pulse. Style them with `--xr-frame-color`.
_Avoid_: outline, stroke, border Bone

### Gate

The `@media` rule (`display: none`) that restricts a View's Projection to the viewport-width range it owns. Serialize attaches Gates so the browser's CSS engine activates one View per width without JavaScript.
_Avoid_: breakpoint (the derived threshold), guard, switch

### Glyph-fold

The test and Distil pass that decides whether an inline mark (such as an icon-sized replaced element or inline-block) reads as a letter: sized within the surrounding text height and spaced within a word gap. Passing marks fold into the adjacent Run's text bar; failing marks stay separate box Bones.
_Avoid_: fold (alone), inline-merge, icon test

### Hint

A declarative DOM attribute you place on an element to shape capture: `data-xr-ignore` (drop the subtree and its space) or `data-xr-bone-kind` (collapse the subtree to one Bone of that kind, including `hidden`). Capture-only and inert in production. `data-xr-ignore` runs at Collect before measurement; a Walker overrides `data-xr-bone-kind`; neither crosses a Stitch.
_Avoid_: annotation (a pass-set IR field), directive, attribute

### Hot-swap

The dev-time update of a mounted Skeleton as soon as a capture writes, with no page reload: the tree arrives through the dev store over WebSocket, and the CSS arrives through Vite CSS HMR. Never re-triggers capture.
_Avoid_: live reload, HMR (only the CSS half)

### HUD

The opt-in dev deck displaying record and Light Box controls, a status ticker, guidance notices, and the plates list with per-Plate controls and Coverage segments. Rendered inside shadow DOM; dev-only.
_Avoid_: toolbar, overlay, devtools

### Ink

What an element visibly paints, as opposed to its bounding box. For text, Ink is the real glyph rectangles (from Range and pretext), which stretched or shrink-wrapped boxes often misreport. Grouping reads Ink rather than boxes.
_Avoid_: paint, pixels, glyphs, extent

### Leaf

A terminal node in a Plate's tree with no children, rendered on screen as a Bone. Non-terminal nodes are branches that preserve layout without painting.
_Avoid_: bone (the rendered shape), node

### Light Box

The dev-only mode (via HUD, URL parameter, or console) that forces mounted `<Skeleton>` components to display their skeletons in place of real content for visual inspection. Never ships to production.
_Avoid_: preview, force, view box, x-ray vision

### Light-DOM (the IR)

The in-memory tree Capture builds and distils, mirroring the rendered structure with snapshotted geometry, text Ink, and computed style. Measure is the only stage that reads the browser DOM; Distil annotates the Light-DOM (with Template collapsing runs), and Serialize projects it into the Plate. Its geometry is analysis-only and never ships.
_Avoid_: AST, virtual DOM, shadow tree, snapshot

### Mark-ink

The Distil pass that classifies what each Light-DOM node paints (glyph ink, replaced media, painted surface, invisible element, or transparent wrapper) and assigns the resulting Bone kind from the snapshot alone.
_Avoid_: classify, paint, detect

### Measure

The only stage of Capture that touches the browser DOM. It reads each node's geometry, text Ink, and computed style once, freezes them onto the Light-DOM, and lifts matching author CSS rules so later stages need no DOM access.
_Avoid_: walk, build, read, capture

### Plate

The serialized structural capture of a component's rendered DOM, committed to `src/plates/<name>.ts`. A Plate contains the tree only; its scoped CSS travels beside it as a sibling artifact. Import a Plate via `virtual:xray/plates/<name>` and pass it as the `plate` prop. A Plate can reference child Plates at Stitches through static imports rather than a global registry.
_Avoid_: cast, skull, snapshot, tree, orchard

### Projection

One View's complete tree serialized as a single gated island inside a Plate. Structural differences across widths are stored as whole-View Projections rather than gating individual subtrees inside a shared tree. CSS-driven responsiveness stays in the Plate's sibling CSS.
_Avoid_: fork, variant, breakpoint

### Readiness

The single condition that switches a `<Skeleton>` from skeleton to real content and, in dev, triggers Capture. Driven by the `loading` prop and React Suspense; there is no separate capture trigger, so what renders ready on screen is what gets captured.
_Avoid_: loaded, done, ready-state, capture trigger

### Record

The dev-time act of writing a `<Skeleton>` component's current `data` prop into its Fixture. Distinct from Capture: Record saves render input; Capture saves rendered DOM.
_Avoid_: capture, save, snapshot

### Replay

The dev-time act of passing a Fixture's data into a `<Skeleton>` render prop instead of live data so captures reflect a deterministic state. Replay changes only the data source; Readiness still triggers Capture.
_Avoid_: mock, restore, capture

### Reveal

The skeleton-to-content swap and its timing, controlled by `--xr-skeleton-*` CSS custom properties: a grace delay before showing the skeleton, a minimum visible duration once shown, and the fade-in when the skeleton appears. The swap to content is instant. Delay and fade run in pure CSS; the adapter enforces minimum visible duration by reading the same token.
_Avoid_: swap, unveil, transition (only the fade)

### Run

The text-grouping atom: the glyph Ink of a single inline formatting context (one block box's inline content) plus any inline replaced media folded by Glyph-fold. A Run spanning two or more baselines becomes a `text-block`; a single baseline becomes a `text-line`. Runs never merge across block boxes.
_Avoid_: line, span, fragment, chunk

### Serialize

The final Capture step that turns the distilled Light-DOM bundle into the stored Plate. It realizes Annotations, runs Classify to content-address CSS rules, and attaches `@media` Gates to each View. Runs in the browser so analysis-only geometry never crosses the wire.
_Avoid_: project, projection, emit, lower, merge

### Session

The unit of dev recording. While a Session is active, browsing, resizing, and Sweep widths accumulate Views into per-Plate bundles; stopping the Session writes each recorded Plate once using replace semantics. Manual Sessions end when you stop recording; a Sweep ends its own Session on success.
_Avoid_: batch, transaction, run

### Settle

The quiescence wait between Readiness and Capture: waits for fonts, decoded lazy images, a quiet `ResizeObserver`, and the configured delay, capped by `settleCap` so a busy subtree still captures.
_Avoid_: debounce, wait, stabilize, idle

### Site

A single mounted `<Skeleton>` boundary plus its Plate name. Capture coalesces per Site, and per-Site options (settle delay, Walker, Collect limits) attach as `<Skeleton>` props.
_Avoid_: instance, component, boundary

### Skeleton

The placeholder rendered while data loads, and the `<Skeleton>` component that renders it. Always refers to the runtime UI, never the stored Plate.
_Avoid_: ghost, placeholder, loader

### Stitch

A point in a Plate where Capture encountered a nested `<Skeleton>` boundary. Instead of serializing the child subtree, the parent records a `ref` to the child Plate by name and renders it in place. Every nested `<Skeleton>` is a Stitch: an independent unit of capture, edit, and Hot-swap.
_Avoid_: seam, reference, link, include, slot

### Superset

The Distil pass that drops a Bone whose box sits completely inside a solid Bone's box (such as an overlay caption over a thumbnail). Only the enclosing Bone needs to be solid; the dropped Bone can be any kind. Decided by Bone geometry, not DOM nesting.
_Avoid_: cull, contain, cover, occlude, eclipse, nest

### Sweep

Automated multi-width capture driven by the companion browser extension. Pressing record with the extension connected steps the viewport through every discovered width band, captures each View of every mounted Plate (including empty Views when absent), and ends the Session on success. A failed Sweep writes nothing.
_Avoid_: crawl, scan, resize loop, capture-all

### Template

The final Distil pass, providing lossless compression. Collapses a run of consecutive, structurally similar sibling cells (such as a feed or grid) in place into one representative cell with a repeat count, expanded back at render. Runs after removal passes so it compresses only surviving on-screen Bones, and never crosses a Stitch.
_Avoid_: cap, truncate, prune, dedup, repeat

### View

A viewport-width band whose structure a Capture targets (such as mobile, tablet, or desktop). Each View is captured whole inside the Plate and gated to its own width range; Views are never merged into a single tree.
_Avoid_: regime, breakpoint, variant

### Walker

A programmable capture-customization hook passed to `<Skeleton>` or `captureElement`. Inspects each non-boundary element top-down and chooses to drop the subtree, collapse it to one Bone, or defer to default classification. Works through helper methods rather than raw Plate nodes and never crosses a Stitch.
_Avoid_: visitor, plugin, override, transformer
