---
title: Theming
description: Style skeleton bones and timing & motion with inheritable CSS custom properties.
---

xray themes skeletons through inheritable CSS custom properties. Set tokens on `:root`, a layout section, a Skeleton boundary, or a single leaf.

Tokens belong to three families: `--xr-bone-*` styles individual Bones, `--xr-frame-color` styles container Frames (the visible borders a card or row keeps while loading), and `--xr-skeleton-*` controls whole-skeleton [timing & motion](./display-timing.md).

| Token                                                         | Default                        | Role                                                                                                                                              |
| ------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--xr-bone-color`                                             | `light-dark(#e4e4e7, #3f3f46)` | Bone fill color.                                                                                                                                  |
| `--xr-bone-highlight-color`                                   | Derived from `--xr-bone-color` | Sheen highlight color.                                                                                                                            |
| `--xr-bone-border-radius`                                     | `4px`                          | Default Bone radius (plus `--xr-bone-text-line-border-radius: 999px`, `--xr-bone-text-block-border-radius`, and `--xr-bone-media-border-radius`). |
| `--xr-bone-text-height`                                       | `0.75em`                       | Text bar thickness; `1em` equals the captured text's font size.                                                                                   |
| `--xr-bone-animation-duration`                                | `1.2s`                         | Animation cycle duration.                                                                                                                         |
| `--xr-bone-pulse-opacity-min` / `--xr-bone-pulse-opacity-max` | `0.5` / `1`                    | Opacity range for pulse animation.                                                                                                                |
| `--xr-bone-animation`                                         | `xr-pulse`                     | Animation mode: `xr-pulse`, `none` (solid), or a custom `@keyframes` name.                                                                        |
| `--xr-bone-fill`                                              | `var(--xr-bone-color)`         | Custom Bone paint (for example, a sheen gradient).                                                                                                |
| `--xr-frame-color`                                            | `var(--xr-bone-color)`         | Frame border color; set to `transparent` to hide all Frames.                                                                                      |
| `--xr-skeleton-delay`                                         | `250ms`                        | Grace delay before showing the skeleton.                                                                                                          |
| `--xr-skeleton-min-duration`                                  | `300ms`                        | Minimum visible duration once shown.                                                                                                              |
| `--xr-skeleton-transition-duration`                           | `150ms`                        | Fade-in duration once the delay ends.                                                                                                             |
| `--xr-skeleton-resize-duration`                               | `200ms`                        | Time for the section below a swap to move into place.                                                                                             |

## Recipes

```css
/* Global defaults */
:root {
  --xr-bone-color: #dcdcdc;
  --xr-bone-border-radius: 6px;
}

/* Per-Plate */
[data-xr-boundary='news-feed'] {
  --xr-bone-color: #e9b8c4;
}
[data-xr-boundary='content-cards'] {
  --xr-bone-color: #b8d8c0;
}

/* Per-Leaf kind: style text bones separately from media bones */
[data-xr-boundary] .xr-leaf-text-line {
  --xr-bone-color: #c9b8e8;
}
[data-xr-boundary] .xr-leaf-media {
  --xr-bone-color: #b8d4d8;
}

/* Class-based dark mode (or rely on the light-dark() default) */
.dark {
  --xr-bone-color: #2a2a2e;
}

/* Sheen mode: unison highlight gradient built from Bone tokens */
[data-xr-boundary] {
  --xr-bone-color: light-dark(#e4e4e7, #3f3f46);
  --xr-bone-fill: linear-gradient(
    100deg,
    var(--xr-bone-color) 35%,
    var(--xr-bone-highlight-color) 50%,
    var(--xr-bone-color) 65%
  );
}
```

`data-xr-boundary` identifies a Plate by name. By default, `<Skeleton>` keeps it around ready content too; `root="manual"` fallbacks and [static HTML](./core.md) (`renderPlateHtml`) put it on the generated root.

To match a boundary only while it shows its own skeleton, check its direct children:

```css
[data-xr-boundary='news-feed']:has(> :is(.xr-node, [data-xr-stitch], [data-xr-piece])) {
  --xr-bone-animation: none;
}
```

To theme a single instance from JSX without adding a layout box, wrap `<Skeleton>` in a `display: contents` element:

```tsx
<div style={{ display: 'contents', '--xr-bone-color': '#8fd694' } as CSSProperties}>
  <Skeleton plate={plate} loading={loading}>
    {children}
  </Skeleton>
</div>
```

Custom properties resolve to the nearest ancestor that defines them, so rules on `[data-xr-boundary="..."]` or a leaf take precedence over an outer wrapper. The `CSSProperties` cast satisfies React's types for custom `--*` keys.

## Behavior notes

- **Light and dark mode:** `light-dark()` tracks your app's `color-scheme` rather than raw OS preference. Class-based themes can override `--xr-bone-color` directly.
- **Leaf kinds:** `.xr-leaf-text-line`, `.xr-leaf-text-block`, `.xr-leaf-media`, `.xr-leaf-box`, and `.xr-leaf-hidden` let you target each Bone kind independently. A text block paints one bar per line with a CSS `mask`; set `[data-xr-boundary] .xr-leaf-text-block { mask: none }` to paint it solid.
- **Text bars:** Bars scale with the captured text's font size, so headings render thicker than captions. `--xr-bone-text-height` accepts any CSS length and changes only bar thickness while each line keeps its original box height, so layout stays stable.
- **Forced colors:** In forced-colors mode, Bones and Frames paint in the system `GrayText` color regardless of custom property values.
- **Animation modes:** Built-in styles support solid (`none`), pulse (`xr-pulse`), and sheen (`--xr-bone-fill` gradient). A traveling wave shimmer and per-bone stagger are non-goals because Bones share one animation timeline under a `display: contents` root.
- **Progressive enhancement:** Plain bone fill plus opacity pulse is the baseline everywhere; features that can fail in older engines (`light-dark()`, relative color syntax) are `@supports`-guarded.
