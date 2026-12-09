---
status: accepted
---

# Content-addressed style classes

Per-node id-scoped rules (`[data-xr-root="name"] [data-xr="name:1234"] { ... }`) repeat identical declaration bodies and scope prefixes across hundreds of elements, inflating Plate CSS and style recalculation cost.

Instead, Classify (running inside Serialize, ADR 0022) content-addresses rules by `(layered, spec, media, container, declarations)`. Each distinct key becomes one per-Plate class emitted once as `[data-xr-root] .xr-<plate>-<n> { ... }` in cascade order. Nodes carry their `cls` token list with no per-node `data-xr` attribute; only `data-xr-root` and `data-xr-boundary` remain on roots and Stitch boundaries. Stored trees hold bare tokens without the repeating `xr-<plate>-` prefix, which otherwise dominates serialized tree size; chunk lowering restores the prefix from the Plate's name so rendered markup matches the full class names in CSS.

## Per-Plate sequential class names

Each distinct content key gets a per-Plate base36 counter name (`xr-<plate>-0`, `xr-<plate>-1`, ...) assigned in cascade-emit order. Identity comes from the content key; the counter is just the emitted token.

Sequential counters beat truncated content hashes on compressed size: low-entropy sequential tokens compress much better under gzip and brotli than hundreds of random hashes, require no collision guard, and stay fully deterministic by emit order. Losing cross-edit stability in class names costs nothing because Plate modules are regenerated on recapture and hashed by the bundler regardless.

## Isolation in the token, not the selector

Class names are namespaced by Plate (`xr-<plate>-...`). Two alternatives fail isolation:

- **Global content classes.** Two Plates that share a class (such as `img { height: auto }`) emit their CSS blocks in page order, so a later Plate's block can re-assert a lower-priority rule over an earlier Plate's winning rule. Keeping tokens per-Plate avoids cross-Plate cascade interference without hurting bundle size, since Plates are already separate modules.
- **Attribute-value scoping (`[data-xr-root="name"] .x`).** Breaks nested Stitches (ADR 0006): a child node sits inside both parent and child roots, so a parent's descendant selector leaks into any child sharing the token.

The name-to-prefix mapping must be injective so distinct Plate names never collide. `classBase` (`plate.ts`) encodes `/` as `--` (`product/card` to `product--card`), and `isValidPlateName` (`name.ts`) disallows literal `--`, doubled hyphens, and edge hyphens inside segments so names like `a/-b` and `a-/b` cannot encode to the same prefix.

## Unlayered rules ordered by cascade rank

Rules stay unlayered under `[data-xr-root] .token` (specificity `0,2,0`), reproducing the cascade purely by emission order (losers first, winners last): generated fallbacks first (so defaults like `width: fit-content` lose even to layered author rules like `width: 100%`), then layered rules (so rules captured inside `@layer` lose to unlayered ones), then by full specificity (`SPEC_FOLD = 'full'`), then by source order. Because cascade rank is part of the content key, two identical declaration bodies at different cascade positions become distinct classes with unambiguous relative order.

Using CSS `@layer` per cascade tier was rejected for three reasons: unlayered host-app resets override layered skeleton rules; `@layer` inverts `!important`, letting author `!important` rules defeat View `display:none !important` Gates; and document-wide layer ordering complicates multi-Plate composition with no payload win.

For plugin-imported Plates, `virtual:xray/base.css` is imported before each Plate's CSS module (ADR 0026), so captured node rules beat base `.xr-leaf` defaults by source order. On the explicit-`css` runtime path, the outermost view emits `BASE_CSS` first and nested Stitches omit it.

## Considered alternatives

- **Per-node id-scoped rules.** Correct, but repeats declaration bodies and scope prefixes heavily.
- **Unprefixed sequential classes (`.c0`).** Marginally smaller, but reintroduces cross-Stitch selector leaks.
- **Per-Plate class dictionaries.** Measured larger after gzip because class names already appear in CSS and gzip back-references them directly.
- **Atomic per-property or factored declaration classes.** Either freezes computed styles (rejected in ADR 0005) or replaces compressible repeated rule text with high-entropy per-node class lists that compress worse.
- **Open Shadow DOM per Plate.** Complicates layout, capture, and intra-Plate sharing; Shadow DOM is reserved for the HUD.

## Consequences

- Rendering stays framework-agnostic and SSR-safe (ADR 0008): every node is an element with `className` and children, plus scoped CSS and `data-xr-root`.
- Classify owns the full rule-deduplication and token-assignment step inside Serialize, producing deterministic, reproducible output.
