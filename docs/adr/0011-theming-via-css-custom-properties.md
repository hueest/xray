---
status: accepted
---

# Theming via CSS custom properties and progressive enhancement

Skeletons need themeable color, radius, and animation, and must follow light and dark themes. Because a Skeleton is real CSS, theming is an inheritable `--xr-*` custom-property contract (using the `--xr-bone-*` and `--xr-skeleton-*` taxonomy in ADR 0017) with light/dark driven by `color-scheme` and `light-dark()` rather than component props or JS configuration.

## Design benefits

- **Cascade from any scope.** Setting `--xr-bone-color`, `--xr-bone-highlight-color`, `--xr-bone-fill`, `--xr-bone-border-radius` (plus `--xr-bone-text-line-border-radius` and `--xr-bone-media-border-radius`), `--xr-bone-animation`, `--xr-bone-animation-duration`, `--xr-bone-pulse-opacity-min`, and `--xr-bone-pulse-opacity-max` on `:root` or any ancestor inherits into every Skeleton below it.
- **Per-Plate scoping.** Because every root carries `data-xr-root="<name>"`, selectors like `[data-xr-root="news-feed"] { --xr-bone-color: ... }` theme individual Plates without extra API.
- **Light/dark without media queries.** `--xr-bone-color` defaults to `light-dark(#e4e4e7, #3f3f46)`, which resolves against the app's used `color-scheme` (inherited through the `display:contents` root) rather than raw OS preference. Class-themed apps override `--xr-bone-color` inside their theme selector.
- **Per-kind styling.** Leaves carry kind modifiers (`xr-leaf-text-line`, `xr-leaf-media`, `xr-leaf-box`) so text reads as rounded bars, media as blocks, and consumers can style kinds independently.

## Progressive-enhancement policy

The baseline (a visible Bone fill with an opacity pulse) relies only on universally supported CSS. Newer CSS features layer on top, guarded strictly by failure mode:

- **Graceful features are unguarded.** Unknown properties, at-rules, and media features (`@property`, `prefers-contrast`, `prefers-reduced-motion`, `forced-colors`) are ignored safely by older engines. The per-line mask on a text block falls here too: without the `lh` unit, the mask declaration drops and the block paints solid.
- **Catastrophic value features stay guarded.** An unrecognized value drops the entire declaration, so `light-dark()` stays inside `@supports` to prevent invisible Bones. The guard remains even once browsers widely support `light-dark()`, because CSS transformers targeting older browsers (like lightningcss under Vite's default targets) rewrite unguarded `light-dark(a, b)` into `var(--lightningcss-light, a) var(--lightningcss-dark, b)`, which only resolves alongside a transformed `color-scheme` declaration; without one, Bones paint nothing and Frames fall back to the text color. Inside `@supports`, the transformer leaves `light-dark()` intact. Relative color (`oklch(from ...)`, used for the sheen highlight) is non-critical and falls back to a static highlight.

## Animation modes

Supported modes are `solid` (`--xr-bone-animation: none`), `pulse` (default), and `sheen` (`--xr-bone-fill` set to a gradient between `--xr-bone-color` and `--xr-bone-highlight-color`, pulsing on the shared timeline). Traveling shimmer and per-Bone stagger are explicit non-goals: they require per-Leaf phase declarations that break ADR 0007's class sharing (on the opacity channel `--xr-o` owned by the pulse, ADR 0012), or a stacking box that the `display:contents` root deliberately avoids.

## Considered alternatives

- **Component props (`color`, `darkColor`, `animate`).** Rejected: forces theming through JS props instead of the CSS cascade and cannot scope naturally by subtree.
- **`@media (prefers-color-scheme: dark)` defaults.** Rejected: keys off OS preference instead of the app's active `color-scheme`.
- **Guarding every modern feature or none.** Rejected: guard only value-level features whose failure hides Bones.

## Consequences

- `--xr-*` tokens are public API; renaming a token is a breaking change.
- Base styles (`BASE_CSS`) include the guarded blocks and ship once per page via `virtual:xray/base.css` (or inline on the outermost view on the explicit-`css` path, ADR 0026).
- The relative-color `@supports` guard can be deleted once the feature reaches Baseline Widely Available; the `light-dark()` guard stays.
