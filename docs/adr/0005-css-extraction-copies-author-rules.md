---
status: accepted
---

# CSS extraction copies author rules

CSS extraction copies matching author rules (rewritten to plate-local classes and ordered by specificity and source order) rather than snapshotting per-node `getComputedStyle` values.

Copying author rules preserves fluid layout and native responsive reflow across widths through carried `@media` and `@container` rules without recapturing. Freezing computed pixel widths composes poorly whenever the surrounding container differs from the capture context and cannot reflow at all without capturing every width separately.

Conditional grouping at-rules (`@media` and `@container`) follow the same path: `collectStyleRules` descends into them, threads their conditions onto each lifted rule (`media` and `container` stacks), and Classify re-wraps them at emit. Layout capture includes `container-type`, `container-name`, and `container` so a Skeleton container re-evaluates its own `@container` queries against its rendered width. `@supports` resolves at capture time; non-width media axes remain deferred.

Accepted costs: pseudo-element rules are dropped, `:is()` and `:not()` specificity is approximated by summing arguments, and content-measured or unreadable values stay frozen (author custom properties are carried conditionally per [ADR 0019](./0019-carried-intent-and-salience-driven-capture.md) so `var()` re-resolves at render). Structural differences driven by JS `matchMedia` belong to multi-View capture (ADR 0004), not CSS extraction.
