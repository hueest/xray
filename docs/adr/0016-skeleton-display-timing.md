---
status: accepted
---

# Skeleton display timing: Reveal delay and minimum duration

A Skeleton must reserve layout from the first loading frame to prevent shift, yet avoid flashing on fast loads or disappearing a few frames after appearing. Suppressing fast flashes and holding once visible pull in opposite directions, and CSS alone cannot hold a component mounted past `loading={false}`.

## Decision

Mount the Skeleton immediately to reserve layout (never `display:none`), and govern its visual exposure with three public `--xr-skeleton-*` tokens (ADR 0017):

- **`--xr-skeleton-delay`** (default `250ms`): grace period before the Skeleton becomes visible. Loads that finish inside this window never show a Skeleton.
- **`--xr-skeleton-min-duration`** (default `300ms`, anchored at `loading_start + delay`): once visible, keeps the Skeleton on screen for at least this duration. Content arriving during the flash window waits; content arriving later swaps immediately.
- **`--xr-skeleton-transition-duration`** (default `150ms`): duration of the Skeleton's fade-in once the delay ends. The swap to content is instant.

The defaults keep fast loads under Doherty's ~400ms threshold. A `300ms` floor is long enough that a visible Skeleton does not read as a flash, while keeping the worst-case flash-window hold (`250ms + 300ms = 550ms`) well under Miller/Nielsen's ~1s ceiling. Anchoring minimum duration at skeleton-visible adds hold latency only inside the flash window, never on slow loads.

## Mechanism and responsibility split

Leaf opacity composes two private `@property` channels: `calc(var(--xr-o) * var(--xr-reveal))`. The Bone pulse continues animating `--xr-o`, while Reveal transitions `--xr-reveal` from `0` to `1` via `@starting-style` with `transition-delay: var(--xr-skeleton-delay)`. Composing both channels avoids colliding with the pulse animation on `opacity` (ADR 0012).

- **Reveal delay and fade are pure CSS.** The Skeleton mounts at `--xr-reveal: 0` and fades in only if loading outlasts `--xr-skeleton-delay`. Fast loads unmount before the delay elapses with no JS timer. Stitch Continuations (ADR 0020) bypass the delay and fade via `data-xr-instant`, scoping the delay-hide rule to `.xr-root:not([data-xr-instant])`.
- **Minimum-duration hold lives in a shared hook (`useSkeletonTiming`).** Both production (`react.tsx`) and dev (`react.dev.tsx`) adapters share this hook so timing matches across environments. It records loading start, reads computed delay and min-duration from the boundary element, and holds only when `loading={false}` arrives before `start + delay + min-duration`. When min-duration resolves to `0`, the swap is synchronous with no timer.

Configuration stays CSS-var-only with no timing prop on `<Skeleton>` (matching ADR 0011; the `delay` prop belongs to Capture Settle). Display timing governs when the swap fires and composes cleanly with opt-in View Transitions (ADR 0012), which govern how the swap animates.

## Considered alternatives

- **Transitioning `opacity` directly on leaves.** Rejected: conflicts with the pulse animation owning `opacity`.
- **Anchoring min-duration at load completion.** Rejected: adds delay to every slow load instead of only the flash window.
- **Timing props on `<Skeleton>`.** Rejected: theming and timing cascade via CSS custom properties (ADR 0011).
- **Zero-by-default timing or a separate opt-in wrapper.** Rejected: anti-flash timing should protect every consumer out of the box without a second component.

## Consequences

- Production `<Skeleton>` includes one contained timing hook (`useSkeletonTiming`), arming a timer only when a hold is needed.
- Under `prefers-reduced-motion: reduce`, delay and minimum duration stay active (they prevent flashing, not motion), while `--xr-skeleton-transition-duration` collapses to `0s` and Bone pulse stops.
- Without `@starting-style` support (guarded by `@supports (selector(:has(*)))`), `--xr-reveal` stays at its `@property` initial value `1`, degrading gracefully to an instant visible Skeleton rather than an invisible one.
