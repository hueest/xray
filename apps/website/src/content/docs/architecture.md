---
title: Architecture
description: How xray's Capture and Render halves work together around a single committed Plate artifact.
---

xray captures the real rendered DOM of your components as you browse your dev server and renders skeleton loading states from those captures. You do not hand-write placeholders, run a separate headless browser, or maintain fixed-height wrappers.

Two halves meet at one artifact:

1. **Capture** (dev only) turns a live component subtree into a committed Plate file at `src/plates/<name>.ts`.
2. **Render** (dev and production) lowers that Plate into the skeleton rendered on screen.

The Vite plugin, HUD, theming, and validation all support one of these two halves. See the [glossary](/glossary/) for term definitions, the [roadmap](/roadmap/) for planned work, and the [decision records on GitHub](https://github.com/hueest/xray/tree/main/docs/adr) for design rationale.

Unlike tools such as [boneyard](https://github.com/0xGF/boneyard), which store flat `{x, y, w, h}` rectangles and replay them with absolute positioning from a headless browser, xray captures structural DOM plus copied author CSS directly from your active dev session. Skeletons reflow with the viewport instead of drifting from hardcoded heights.

## Capture: from live DOM to disk

```mermaid
flowchart TD
    ready["&lt;Skeleton&gt; renders real content (Readiness)"]
    settle["Settle: fonts, images, ResizeObserver, delay"]
    collect["Collect: roots, Stitch boundaries, size limits"]
    measure["Measure (DOM): snapshot geometry, style, ink; lift author CSS"]
    bundle[("Per-Plate IR bundle (one Light-DOM tree per View)")]
    distil["Distil: Walker -> Mark-ink -> Glyph-fold -> Flatten -> Superset -> Crop -> Template"]
    serialize["Serialize: realize Annotations, Classify rules, Gate Views by @media"]
    post["POST /__xray { plate, diagnostics? }"]
    write["Validate (parseStoredPlate) and write"]
    artifact[("src/plates/&lt;name&gt;.ts")]
    feedback["Blink on captured element + Hot-swap (store + CSS-HMR)"]

    ready --> settle --> collect --> measure --> bundle --> distil --> serialize --> post --> write
    write --> artifact
    write -.-> feedback
```

**Readiness** is the only capture trigger: the same condition that switches `<Skeleton>` from skeleton to content fires Capture in dev, so what renders on screen is what gets captured. **Settle** waits for fonts, lazy images, layout stability (`ResizeObserver`), and any configured delay, capped by `settleCap` so a busy subtree still captures.

Capture then runs four stages:

- **Collect** chooses capture roots, stops at nested `<Skeleton>` boundaries (recording each as a **Stitch** reference), and enforces breadth, depth, and node-count limits by refusing oversized subtrees instead of truncating them.
- **Measure** is the only stage that touches the browser DOM. It walks the subtree once, snapshots geometry, text Ink, and computed styles onto the **Light-DOM** intermediate representation (IR), and copies matching author CSS rules rewritten to plate-local identifiers while preserving cascade order. Browser margins and list indentation that a `div` would lose sit below author rules and resets.
- **Distil** trims the IR through a fixed sequence of passes: `Walker` (custom rules), `Mark-ink` (classify what each node paints), `Glyph-fold` (fold letter-sized icons into text runs), `Flatten` (collapse redundant wrappers), `Superset` (drop Bones covered by a solid Bone), `Crop` (drop Bones past the visible fold), and `Template` (compress uniform sibling runs). Every pass except `Template` only attaches **Annotations**; `Template` collapses matching sibling cells in place and records the repeat count.
- **Serialize** runs in the browser over the full per-Plate bundle so analysis geometry never crosses the wire. It realizes Annotations, content-addresses CSS rules into per-plate classes (**Classify**), and attaches `@media` **Gates** to each View.

A single Plate holds multiple **Views** without any manual breakpoints config. Breakpoints derive automatically from matched `@media` rules and intercepted `matchMedia` calls. During a **Sweep** (recording with the companion extension connected), xray steps through every derived width band in one **Session**, recording empty Views where a component is absent, and Serialize folds identical adjacent Views.

The dev server's `POST /__xray` endpoint treats every payload as untrusted. `parseStoredPlate` validates both HTTP writes and disk reads, enforces size and depth caps, and blocks CSS sequences that could close a `<style>` tag. **Diagnostics** travel alongside the payload and log to the console without touching disk.

Recording runs as a Session: engaging capture in the HUD accumulates Views as you browse and resize, and stopping writes each buffered Plate. A write that changes a Plate triggers a **Blink** over the captured element and **Hot-swaps** mounted skeletons (tree via the dev store, CSS via Vite CSS HMR) without reloading the page or re-firing capture.

## Render: from disk to the page

```mermaid
flowchart TD
    artifact[("src/plates/&lt;name&gt;.ts")]
    vm["virtual:xray/plates/&lt;name&gt; (Bake)"]
    tree["Tree-only Plate lowered to Chunk[] in importing JS chunk"]
    css["Side-effect imports: base.css + plate CSS via Vite CSS pipeline"]
    sk["&lt;Skeleton plate={plate} loading={loading}&gt;"]
    bones["Skeleton: inject Chunks; mount child Plates at Stitches"]
    content["Content: mount children (and trigger Capture in dev)"]
    gates["@media Gates show one View per width (no JS, SSR-safe)"]
    reveal["Reveal: grace delay, minimum hold, continuous for Stitches"]

    artifact --> vm
    vm --> tree --> sk
    vm --> css
    sk -->|"loading / suspended"| bones
    sk -->|ready| content
    bones --> gates
    css --> gates
    gates --> reveal
```

Importing `virtual:xray/plates/<name>` triggers the **Bake**. The plugin reads `src/plates/<name>.ts` and turns each top-level branch into a Chunk. Static children travel as HTML strings, while Stitches and Template counts stay structured so the adapter can mount or repeat them. Vite extracts the Plate's scoped CSS and deduplicates the shared `virtual:xray/base.css` import.

At runtime, `<Skeleton>` displays the skeleton while `loading` or suspended. Browser `@media` Gates pick the matching View without JavaScript width measurement. CSS controls the grace delay and fade. The React adapter enforces a minimum hold for explicit `loading`.

To animate [height changes](/guides/display-timing/#height-changes) by default, the React adapter measures the vertical space occupied by the fallback during layout cleanup. When more swaps follow in the same commit, xray measures pending siblings together to avoid forcing layout after each removal. After the commit, one round of microtasks measures incoming content and another starts the animations.

The boundary stays `display: contents`. Its temporary `::after` pseudo-element animates the difference in space using the Web Animations API. The calculation accounts for adjoining bottom and top margins in block flow or the extra gap in a flex column. Incoming elements keep their natural size and can briefly overlap the next section. If a nested `<Skeleton>` resolves during an outer animation, xray retargets the outer animation from its current position.

Every automatic `<Skeleton>`, with or without Stitches, keeps one `display: contents` `<div data-xr-boundary="<name>">` outside its Suspense boundary. Direct generated `.xr-node` branches carry `aria-hidden="true"`, and generated Stitches carry `data-xr-stitch`. Manual roots have no persistent wrapper; manual fallbacks and static HTML carry `data-xr-boundary` alongside `data-xr-root` on `.xr-root`.

For Plates with Stitches, `data-xr-host` lists descendant Plate names on that same automatic boundary. CSS tracks Reveal progress by Stitch name there, so [Continuations](/guides/nested-skeletons/#continuous-reveal) keep their delay and fade across streamed replacements before hydration. React starts the hold clock when the generated fallback mounts, even if a child suspends independently, and a controlled replacement inherits the remaining [minimum hold](/guides/display-timing/).

When using `@hueest/xray/core` outside the Vite plugin, CSS passes explicitly: `captureElement` returns `{ plate, css }`, which renders via `renderPlateHtml(plate, composeCss(css))` or `<Skeleton css={composeCss(css)}>`.

## Core design principles

- **Plate vs. Skeleton:** A Plate is the stored capture on disk; a Skeleton is the runtime UI rendered from it.
- **Pass Plates by reference:** Import `virtual:xray/plates/<name>` and pass it as the `plate` prop. The Plate carries its own identity with no global name registry.
- **Readiness drives display and capture:** `loading` and opt-in `suspense` govern both content mounting and dev capture.
- **Self-contained two-artifact Plates:** Each Plate pairs a tree with scoped CSS under plate-local identifiers, independent of the host app's stylesheet.
- **Whole Views gated by `@media`:** Each width band keeps its own Projection rather than attempting to merge divergent DOM trees.
- **Copied author CSS:** Copying matching rules instead of freezing computed styles lets skeletons reflow across viewports.
- **Inline alignment:** `media` Bones keep the bottom baseline of replaced elements. `text-line` Bones beside other inline boxes use a zero-width space to follow the font's baseline.
- **Every `<Skeleton>` is a Stitch:** Parent Plates reference child Plates by name, bounding capture size and enabling independent Hot-swaps.
- **Content-addressed classes:** Turning styles into sequential class tokens keeps runtime adapters small.

## Integration and Vite plugin

Your app connects to xray in two places: `xrayVitePlugin()` in `vite.config.ts`, and `<Skeleton plate={plate}>` around each loading boundary.

```tsx
import { Skeleton } from '@hueest/xray/react'
import plate from 'virtual:xray/plates/my-banner'
;<Skeleton plate={plate} loading={loading}>
  <RealBanner data={data} />
</Skeleton>
```

Vite's `dev.capture` sets project defaults. Each Site can override individual keys with `<Skeleton capture={...}>`, including `controls`, `ornaments`, `frames`, `paragraphs`, `collect`, `crop`, and `delay`, and supply a `walker`. React, Vite, and `captureElement` share the same [presets](/guides/capture-customization/#presets). Capture applies them before Serialize, so Render needs only the Plate ([ADR 0039](https://github.com/hueest/xray/blob/main/docs/adr/0039-capture-presets.md)).

`xrayVitePlugin` registers two Vite plugins:

- **`xray:data`** (always active): Resolves `virtual:xray/plates/*` and emits the Bake (tree chunks plus CSS imports) in dev and build. An imported Plate with no capture fails the build and warns in dev unless its module opts out with `export const plate = 'uncaptured'` ([ADR 0034](https://github.com/hueest/xray/blob/main/docs/adr/0034-plate-modules.md)).
- **`xray:dev`** (`apply: 'serve'` only): Starts the dev client, serves `POST /__xray`, and aliases `@hueest/xray/react` to `@hueest/xray/react/dev` unless `dev: 'off'`. Production builds use the lean production adapter with zero dev code.

The plugin injects the client through `transformIndexHtml` and prepends a static import to browser JS/TS entries declared in Vite's top-level or client environment build input. The dev React adapter also imports the client statically in the browser. All paths share one installation. If the adapter loads late, an [explicit first import](/guides/getting-started/#server-rendered-apps) catches earlier `matchMedia` calls.

In dev, React renders matching automatic capture boundaries on the server and in the browser, independent of client startup ([ADR 0036](https://github.com/hueest/xray/blob/main/docs/adr/0036-dev-client-startup.md)).

Virtual modules deliberately skip `this.addWatchFile` so capture writes do not trigger reload loops. A dedicated plates-directory watcher handles manual edits and git checkouts instead. When a capture writes, both virtual modules invalidate, yet only the `.css` module reloads over HMR so the component tree does not remount and re-capture.

## Dev tools

- **HUD:** Opt-in shadow-DOM deck showing record and Light Box controls, status ticker, and per-Plate Coverage bands.
- **Light Box:** Forces mounted `<Skeleton>` components to display their skeletons globally or per Plate. Persists per tab in `sessionStorage`, activates via `?xray-lightbox`, and scripts via `__XRAY__.lightbox(true)`.
- **Session and Blink:** Recording accumulates captures in memory and writes on stop. Blink confirms each save that changed a Plate on disk.
- **Sweep:** Drives viewport widths through the companion extension to capture all Views in one press.
- **Agent calls:** `status()`, `capture()`, `stop()`, `sweep()`, and `lightbox()` on `__XRAY__` drive the same Session and Light Box from an eval and return plain JSON. Without the extension, `capture()` returns the remaining widths to visit so you resize the viewport between calls. Internal stores for the adapter and HUD live under `__XRAY__.internal` (see the [agent calls guide](/guides/agents/)).
- **Agent skill:** `skills/xray` at the repo root holds `SKILL.md` with the guides and the glossary as its references, which the site also renders as pages. The package bundles the skill for its version, and the site serves the latest at `/.well-known/agent-skills/` for the `skills` CLI and lists it in `/llms.txt` (see [the agent skill](/guides/agents/#the-agent-skill)).
- **Fixtures:** Record render-input `data` alongside the Plate and Replay it for deterministic captures.

## Theming

All skeleton visuals and display timings cascade from inheritable CSS custom properties (`--xr-bone-*` for Bones, `--xr-frame-color` for container Frames, and `--xr-skeleton-*` for Reveal timing), with no JS config or theme props. Value-level enhancements (`light-dark()`, relative color syntax) are `@supports`-guarded over a plain fill-and-pulse baseline, and Bones share one animation timeline under a `display: contents` root. See the [theming guide](/guides/theming/) for the token table and recipes.

## Package exports

| Export                   | Environment        | Purpose                                                                            |
| ------------------------ | ------------------ | ---------------------------------------------------------------------------------- |
| `@hueest/xray`           | Node (Vite)        | Vite plugin (`xrayVitePlugin`) for virtual modules, Bake, dev endpoint, and HMR.   |
| `@hueest/xray/client`    | Browser (dev)      | Starts the dev client before other browser entry imports.                          |
| `@hueest/xray/react`     | Browser, SSR       | Production `<Skeleton>` adapter with Reveal timing, Suspense, and static Stitches. |
| `@hueest/xray/react/dev` | Browser, SSR (dev) | Dev `<Skeleton>` adapter (aliased automatically in serve) for capture and HUD.     |
| `@hueest/xray/core`      | Browser            | Framework-neutral `captureElement`, `composeCss`, and `renderPlateHtml` APIs.      |
| `@hueest/xray/presets`   | Node, browser      | Frozen capture options: `MINIMAL` (default), `BALANCED`, and `DETAILED`.           |
