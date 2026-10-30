---
status: accepted
---

# Per-View Plates, gated by `@media`

A Skeleton must adapt to the viewport when structure differs across widths (such as a stacked mobile column versus a desktop grid, or `matchMedia` choosing which subtree to mount). xray captures one View per width band and renders the one that matches.

Candidate breakpoints are derived per Plate from the subtree's `@media` width rules and intercepted `matchMedia` queries during Capture, with no static breakpoints config. Those breakpoints partition the width axis into Views, and each capture is filed under the View its viewport width lands in (`deriveBreakpoints` and `viewSpanFor` in `breakpoints.ts`).

Each View is serialized whole as its own Projection with its own scoped classes and rules, confined to its contiguous width range by `@media display:none` Gates on its root nodes. Single-View Plates render ungated.

Merging Views into a single shared tree (forking only divergent subtrees) was rejected: aligning genuinely different DOM trees without stable keys mis-pairs nodes and applies one View's rules to another's elements. Keeping each View whole trades extra payload size (roughly the sum of distinct Views, bounded by size limits) for reliable layout Fidelity. Sharing common structure across Views would require a provably non-corrupting keyed diff, not heuristics.
