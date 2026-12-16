---
title: Display timing
description: Control when a skeleton appears, how long it stays visible, and how it swaps to content.
---

The skeleton mounts immediately to reserve space. CSS controls when it becomes visible. With `loading`, React also controls how long it stays mounted. With `suspense` alone, React can replace the fallback as soon as the content is ready.

## The three tokens

| Token                               | Default | Role                                                         |
| ----------------------------------- | ------- | ------------------------------------------------------------ |
| `--xr-skeleton-delay`               | `250ms` | Grace period before the skeleton becomes visible.            |
| `--xr-skeleton-min-duration`        | `300ms` | Minimum hold after the grace delay for controlled `loading`. |
| `--xr-skeleton-transition-duration` | `150ms` | Fade-in duration once the delay ends.                        |

- **Delay:** Keeps the skeleton hidden during the grace period. Fast loads that resolve within this window skip the skeleton completely.
- **Minimum duration:** Holds a visible skeleton long enough to read as intentional. Content arriving inside this window waits until the minimum duration completes; content arriving later swaps immediately.
- **Transition duration:** Controls how long the skeleton takes to fade in once the delay ends. The swap to content is instant.

## Customize timing

All three tokens are inheritable CSS custom properties, configured like any other [theming token](./theming.md):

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

## Nested skeletons

When a child takes over a Stitch, it can [continue the parent's Reveal](./nested-skeletons.md#continuous-reveal) without restarting the delay or fade. A controlled child also counts time spent as a Stitch toward its minimum hold. With the defaults, if the Stitch mounts at 0ms and the child takes over at 100ms, content ready at 300ms appears at 550ms. Content ready at 900ms appears immediately.

Set timing tokens on the parent's automatic boundary or a shared ancestor so they apply across the swap. A fresh load gets its own delay and hold. For streamed HTML, CSS handles the delay and fade before hydration. React counts the hold from the first client mount.

## Reduced motion

Under `prefers-reduced-motion: reduce`, the skeleton appears without a fade and bone pulse animations stop. The grace delay and minimum duration stay active because they prevent flashing rather than animating motion.
