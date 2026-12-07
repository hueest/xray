---
title: Display timing
description: Control when a skeleton appears, how long it stays visible, and how it swaps to content.
---

A skeleton can flicker in two ways: flashing briefly during a fast load, or vanishing right after becoming visible. xray guards against both by default.

The skeleton mounts immediately so layout space is reserved from the first frame with zero shift. Timing tokens control only its visual Reveal.

## The three tokens

| Token                               | Default | Role                                                           |
| ----------------------------------- | ------- | -------------------------------------------------------------- |
| `--xr-skeleton-delay`               | `250ms` | Grace period before the skeleton becomes visible.              |
| `--xr-skeleton-min-duration`        | `300ms` | Minimum visible duration once shown, measured from visibility. |
| `--xr-skeleton-transition-duration` | `150ms` | Fade-in duration once the delay ends.                          |

- **Delay:** Keeps the skeleton hidden during the grace period. Fast loads that resolve within this window skip the skeleton completely.
- **Minimum duration:** Holds a visible skeleton long enough to read as intentional. Content arriving inside this window waits until the minimum duration completes; content arriving later swaps immediately.
- **Transition duration:** Controls how long the skeleton takes to fade in once the delay ends. The swap to content is instant.

## Customize timing

All three tokens are inheritable CSS custom properties, configured like any other [theming token](/guides/theming/):

```css
/* Global defaults */
:root {
  --xr-skeleton-delay: 150ms;
  --xr-skeleton-min-duration: 400ms;
}

/* Per-Plate override scoped by Plate name */
[data-xr-root='news-feed'] {
  --xr-skeleton-delay: 0ms;
}
```

Set `--xr-skeleton-min-duration: 0ms` to disable the minimum hold and swap synchronously when content is ready.

## Nested skeletons reveal immediately

When a parent skeleton resolves and a nested `<Skeleton>` takes over a Stitch that was already on screen, that child acts as a **Continuation**. It appears immediately with no grace delay and no fade, avoiding a blank gap for a region the user already saw. This behavior is automatic.

## Reduced motion

Under `prefers-reduced-motion: reduce`, the skeleton appears without a fade and bone pulse animations stop. The grace delay and minimum duration stay active because they prevent flashing rather than animating motion.
