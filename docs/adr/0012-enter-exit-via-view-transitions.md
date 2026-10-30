---
status: accepted
---

# Swap animation via opt-in View Transitions

When a `<Skeleton>` swaps to real content, animated swaps will use the View Transitions API behind an opt-in `viewTransition` option, while the default remains an instant swap (paired with the CSS Reveal fade in ADR 0016). This record captures the planned design; `viewTransition` is deferred and not yet implemented in `SkeletonProps`. `@starting-style` is not used for the skeleton-to-content swap (it serves only one-shot entrances such as ADR 0016's `--xr-reveal` channel and the HUD).

## Why View Transitions instead of `@starting-style`

Three design constraints rule out `@starting-style` with `transition-behavior: allow-discrete` for the swap itself:

1. The Skeleton root uses `display:contents`, so there is no layout box to fade or stack for a crossfade.
2. Content stays unmounted while loading (ADR 0002), so no incoming layer exists until the swap moment.
3. The opacity channel (`--xr-o`) is already owned by the Bone pulse animation.

View Transitions avoid all three by snapshotting the outgoing Skeleton and incoming content as browser-level images with no wrapper box or pre-mounted content. Giving both roots the same `view-transition-name` lets the browser morph directly from Skeleton to content.

## Why opt-in

Same-document View Transitions are document-scoped and run one at a time, so a new transition interrupts any active one. A page with multiple independent `<Skeleton>` boundaries resolving out of sync would thrash. Until element-scoped view transitions reach Baseline, `viewTransition` stays opt-in for prominent or route-level boundaries.

## Considered alternatives

- **`@starting-style` and `allow-discrete` for swaps.** Rejected for the three constraints above; kept for boxed one-shot entrances.
- **Document-scoped View Transitions by default.** Rejected because concurrent boundaries interrupt each other.
- **Keeping Skeleton and content mounted simultaneously for a CSS crossfade.** Rejected: requires a stacking box (breaking `display:contents`) and violates ADR 0002 by mounting content before Readiness.

## Consequences

- `viewTransition` is deferred and not yet implemented in `SkeletonProps`; swaps currently remain instant until this design ships.
- When implemented, `viewTransition` is wired per framework adapter (for example wrapping the state flip in `document.startViewTransition` or React `<ViewTransition>`).
- Calls will always be feature-detected (`document.startViewTransition`) and respect `prefers-reduced-motion` (including `::view-transition-group(*) { animation: none }`).
- Revisit making animated swaps the per-instance default once element-scoped view transitions become Baseline.
