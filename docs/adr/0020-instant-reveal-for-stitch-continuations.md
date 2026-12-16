---
status: accepted
---

# Continuous Reveal for Stitches

When a parent resolves, a pending child can replace a Stitch that the parent Skeleton was rendering. Restarting [Reveal](./0016-skeleton-display-timing.md) from zero on the replacement hides a visible region for another grace delay. Forcing it immediately visible cuts short an in-progress delay or fade. React can stream this replacement before hydration, when no client effects can coordinate it.

## Decision

Wrap both branches of a stitched automatic `<Skeleton>` in a persistent `display: contents` `<div>` host. The host sits outside the Suspense boundary and survives controlled `loading` swaps. Its `data-xr-host` attribute lists all distinct Plate names reachable through static `refs`, including grandchildren that can outlive an intermediate boundary.

Bake emits a registered, inherited `@property` (`<number>`) per direct Stitch name. The outermost host listing that name owns its transition. `:has()` keeps the transition active while a matching Skeleton root (`data-xr-root="<name>"`) is present, whether nested or standalone. Swapping from Stitch to standalone Skeleton without an intervening absence preserves the delay, partial fade, or final value. Any nested host inherits that value without transitioning it again.

Each active name contributes its own property to the host's `transition-property` list. An inactive slot targets an unused property (`--xr-off`) so its value resets immediately instead of fading out, giving a later mount a fresh delay. Inline transition styles prevent author rules targeting `div` from overriding the host's timing.

React records the first matching root's mount time per name on that same host. A controlled Continuation uses this time for the [minimum hold](./0016-skeleton-display-timing.md), even if the original Stitch belongs to a Suspense fallback. On detach, a microtask checks for a matching root after React attaches replacements. Absence clears that name's clock. Pure Suspense never waits for the hold.

In dev, the host also carries `data-xr-boundary`. `CaptureBoundary` registers Capture in a layout effect inside the Suspense boundary, so Suspense cleans it up when hiding content and Capture never reads the fallback inside the host.

## Limits

- The host `<div>` affects structural selectors and must be valid in its HTML context. [Manual roots](./0014-render-prop-skeleton-data-and-manual-root.md) omit it, as do leaf Plates in production. Removing the host, including via an external Suspense fallback, ends its timing.
- Concurrent matches of the same name under one owner share progress. Presence means a DOM match (including hidden descendants), not a measured paint. Separate owners stay independent.
- The host uses the baked Stitch graph; changes to Stitch relationships need a fresh module load. Timing tokens belong on the host or an ancestor.
- CSS preserves Reveal before hydration. The controlled hold counts only time observed by React refs on the client.

## Considered alternatives

- **Client-side live-stitch registry.** Rejected: cannot observe pre-hydration streamed replacements.
- **Document-wide name registry.** Rejected: couples unrelated instances on the page.
- **One shared transition per parent.** Rejected: reveals late-mounting children too early.
- **Transitions on a consumer element.** Rejected: risks colliding with the consumer's own animations.
