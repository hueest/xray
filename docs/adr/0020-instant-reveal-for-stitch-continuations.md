---
status: accepted
---

# Instant Reveal for Stitch Continuations

> Amends [ADR 0016](./0016-skeleton-display-timing.md): adds one exception to when the reveal delay applies, using the production hook allowance ADR 0016 opened.

While a parent `<Skeleton>` loads, a nested Stitch inherits the parent's `--xr-reveal` channel so parent and child Bones fade in together. When the parent resolves (`loading=false`) and renders its real children, a descendant mounts its own standalone `<Skeleton plate={child} loading>`. Because that child is now a new outermost Skeleton, base CSS applies `@starting-style { --xr-reveal: 0 }` and `--xr-skeleton-delay` (250ms) from scratch. A Skeleton that was already on screen as a Stitch disappears for ~250ms and fades back in.

## Decision

A **Continuation** (a standalone `<Skeleton>` replacing a Stitch a still-showing parent was just rendering) reveals immediately with no delay and no fade. Detect continuations through a loading-keyed, ref-counted live-stitch registry rather than wall-clock timestamps.

## Mechanism

- **Live-stitch registry:** a small module-level ref-counted `Map` in the React adapter (ships to production). While a parent `<Skeleton>` is showing its skeleton, an effect marks its Plate's direct Stitch names live; cleanup decrements them.
- **Read once on mount:** on its first render, `<Skeleton>` initializes `useState(() => isStitchLive(plate.name))`. Reading once locks the decision for the instance lifetime with no tearing or render-purity issues. If live, the outermost root sets `data-xr-instant`.
- **Base CSS:** scopes the delay transition and `@starting-style { --xr-reveal: 0 }` to `.xr-root:not([data-xr-instant])`. A sibling rule `.xr-root[data-xr-instant] { --xr-reveal: 1 }` paints continuations immediately with no transition. Non-instant skeletons keep the normal delay.

### Keyed on visible state through the hold

The live mark keys on `showSkeleton` (`loading || holding`), not `loading`. During ADR 0016's minimum-duration hold, the parent still shows its skeleton and Stitch, and real content has not mounted yet. Keying on `showSkeleton` keeps the mark live until content mounts and the child reads it before the parent's cleanup effect runs.

### Microtask-deferred unmark (same-commit to same-task)

When a parent resolves synchronously, React renders the child before running the parent's cleanup effect, so the child sees the live mark deterministically. Some consumers flip a child's `loading` state in a mount effect a tick later within the same task, after the parent's cleanup effect ran. Deferring the decrement with `queueMicrotask` widens the live window from same-commit to same-task without introducing a timer.

Same-task is a deliberate ceiling. A child whose `loading` flips after an async fetch in a later macrotask was genuinely absent across a task boundary and gets the normal reveal delay.

### Scope and cascading

- **Tab-hidden and independent nested skeletons:** never marked live by a currently showing parent, so they keep the normal delay.
- **Portals:** only Stitches listed in a parent Plate are registered; portaled children are never Stitches and need no Context or DOM checks.
- **Arbitrary nesting:** the parent registers its direct Stitches; when a child mounts as a Continuation, it registers its own direct Stitches while loading, cascading to any depth.

## Considered alternatives

- **Context marking all nested skeletons instant:** rejected. Over-applies to tab-hidden or late-mounted nested skeletons that are not Continuations.
- **Wall-clock timestamp registry:** rejected. Timer drift and scheduling races cause both false positives and missed continuations.
- **View Transitions (ADR 0012):** deferred. Requires wrapping the consumer's resolve in `startViewTransition`, which xray does not control. Composes with this later (View Transitions govern the swap animation; this governs reveal delay).

## Consequences

- `data-xr-instant` bypasses reveal delay and fade only; ADR 0016's minimum-duration hold stays active so a fast-resolving Continuation still avoids flicker.
- Production `<Skeleton>` adds one register effect and one read-once `useState`.
- Capture, Plate format, and Measure are untouched; the mechanism is render-side only.
