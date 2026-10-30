---
status: accepted
---

# Plates are self-contained and independent of the consumer's build

A Capture produces two self-contained sibling artifacts (ADR 0026): a `Plate` containing the serialized node tree, and a scoped CSS string carrying the layout-relevant author rules (including `@media` and `@container`) with paint stripped. Nodes reference those rules through plate-local classes, so rendering a Skeleton depends on nothing in the consumer's build.

Reusing live class names from the host stylesheet was rejected because it couples committed Plates to build-specific CSS-module hashes that differ across modes and change on CSS edits. Inlining per-node computed styles was also rejected because frozen pixel sizes cannot reflow natively and would require capturing every CSS breakpoint separately. Lifting the author rules avoids both hash coupling and frozen layout.

JS-driven structural divergence across viewports is handled by per-View Projections (ADR 0004), and CSS extraction copies author rules rather than computed snapshots (ADR 0005). Self-containment holds at the import-graph level: a Plate may reference child Plates at `<Skeleton>` Stitches through synthesized module imports (ADR 0006), depending only on other Plates resolved the same way.
