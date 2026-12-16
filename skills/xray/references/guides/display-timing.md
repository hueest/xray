---
title: Timing & motion
description: Control when a skeleton appears, how long it stays visible, and how it swaps to content.
---

The skeleton mounts immediately to reserve space. CSS controls when it becomes visible. With `loading`, React also controls how long it stays mounted. With `suspense` alone, React can replace the fallback as soon as the content is ready.

## Timing tokens

| Token                               | Default | Role                                                         |
| ----------------------------------- | ------- | ------------------------------------------------------------ |
| `--xr-skeleton-delay`               | `250ms` | Grace period before the skeleton becomes visible.            |
| `--xr-skeleton-min-duration`        | `300ms` | Minimum hold after the grace delay for controlled `loading`. |
| `--xr-skeleton-transition-duration` | `150ms` | Fade-in duration once the delay ends.                        |
| `--xr-skeleton-resize-duration`     | `200ms` | Time for the section below a swap to move into place.        |

- **Delay:** Keeps the skeleton hidden during the grace period. Fast loads that resolve within this window skip the skeleton completely.
- **Minimum duration:** Holds a visible skeleton long enough to read as intentional. Content arriving inside this window waits until the minimum duration completes; content arriving later swaps immediately.
- **Transition duration:** Controls how long the skeleton takes to fade in once the delay ends.

## Customize timing

These tokens are inheritable CSS custom properties, configured like any other [theming token](./theming.md):

```css
/* Global defaults */
:root {
  --xr-skeleton-delay: 150ms;
  --xr-skeleton-min-duration: 400ms;
}

/* Per-Plate override scoped by Plate name */
[data-xr-boundary='news-feed'] {
  --xr-skeleton-delay: 0ms;
}
```

Set `--xr-skeleton-min-duration: 0ms` to disable the minimum hold and swap synchronously when content is ready.

## Height changes

When the content and its skeleton differ in height by more than 4px, xray moves the section below them into place over 200ms. React mounts the content immediately at its natural size. Growing content can briefly overlap the section below it. Moving focus into the region ends the animation.

Keep the same automatic `<Skeleton>` mounted and use `loading` or `suspense` on it. The animation works with vertically stacked elements in ordinary block flow or a non-wrapping flex column. Grid items, flex rows, [manual roots](./capture-customization.md#manual-root), and streamed replacements before hydration swap instantly.

Set `--xr-skeleton-resize-duration: 0ms` on `:root` to disable height animation everywhere, or on a single boundary:

```css
[data-xr-boundary='recommendations'] {
  --xr-skeleton-resize-duration: 0ms;
}
```

Measuring height takes layout work even when the sizes match. Setting the duration to `0ms` skips these measurements. Moving content can still contribute to layout shift.

## Nested skeletons

When a child takes over a Stitch, it can [continue the parent's Reveal](./nested-skeletons.md#continuous-reveal) without restarting the delay or fade. A controlled child also counts time spent as a Stitch toward its minimum hold. With the defaults, if the Stitch mounts at 0ms and the child takes over at 100ms, content ready at 300ms appears at 550ms. Content ready at 900ms appears immediately.

Set timing tokens on the parent's automatic boundary or a shared ancestor so they apply across the swap. A child that mounts directly (rather than taking over a Stitch) gets its own delay and hold. For streamed HTML, CSS handles the delay and fade before hydration. React counts the hold from the first client mount.

## Reduced motion

Under `prefers-reduced-motion: reduce`, the skeleton appears without a fade, Bones stop pulsing, and height changes are instant. The grace delay and minimum duration stay active because they prevent flashing rather than animating motion.
