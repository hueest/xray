---
status: accepted
---

# Serialize folds identical adjacent Views, stores spans, and captures absence

> Extends [ADR 0022](./0022-uniform-pass-pipeline.md) §5 with a fold at Serialize, keeping [ADR 0004](./0004-dynamic-breakpoint-derivation.md) intact: pruned breakpoints still partition the width axis, only at thresholds that actually change the Plate.

Detected breakpoints form a page-level union because `matchMedia` interception is page-global and shared layout stylesheets place the same `@media` thresholds on many components. During a Sweep, a component that does not change across neighboring bands would otherwise ship identical gated islands. In the extreme case, a component hidden below a wide breakpoint would ship four empty islands and one populated island instead of one threshold.

## Decision

### 1. Fold identical adjacent Views

In `serializePlateIR`, after projecting each View, compare Views by an id-normalized signature (ids renumbered from 1 in walk order, capture width excluded) and merge each run of identical adjacent bands into a single island spanning that run.

Adjacency is required: two identical Views separated by an unswept band prove nothing about the middle band and must not merge across it. Stored `breakpoints` drop only boundaries inside folded runs. An all-identical Plate stores a single ungated View with no breakpoints, while a single-View capture keeps its detected breakpoints so Coverage shows the unswept gaps.

### 2. Store captured spans for Coverage

`StoredPlate` stores `spans` (each surviving island's captured width range). `readCoverage` reads those stored spans directly instead of assuming every breakpoint band was swept, fixing single-width browse captures that previously appeared fully covered. Legacy Plates without `spans` retain the old assumption until re-captured. Rendering stays gapless (each island extends to the next island's start) as a render policy rather than a coverage claim.

The page-load fetch and the Hot-swap event read Coverage through the same helper, so a partial Session shows the same gaps right after saving as after a reload. Deleting a plate module removes its Coverage entry.

### 3. Capture absence as empty Views

Absence at a width is recorded explicitly in both forms: when a mounted `<Skeleton>` renders zero content roots, and when a previously seen Plate is observed unmounted at a visited width (including backfill for a Plate that first mounts later in the Session).

Manual and Sweep recording share one observation engine; only the driver that visits widths differs (manual resizes versus extension emulation). At every visited width, the client snapshots mounted Plate names (unioning mounted presence and capture Sites so a Skeleton currently showing its loading state counts as mounted, not absent). Reconciliation assigns an empty View at every observed width where a buffered, on-page Plate was not mounted. Navigating to a new pathname resets width observations while preserving session buffers across routes.

Per-plate recording stays symmetric under automation ([ADR 0027](./0027-one-session-one-mode.md) §2): toggling it on with the extension sweeps that scope and turns itself off through the same stop path. Adjacent empty Views fold into one empty island gated to the absent range. The Skeleton renders nothing across that range instead of bleeding a wider layout in, Coverage marks the range captured, and the component's mount threshold survives as its only breakpoint.

Measured differences live in CSS declarations, so Views with different geometry or styles never compare equal. Fluid components whose bands render identically fold cleanly, while structural or `@media` style changes keep their bands.

## Considered alternatives

- **Skip identical re-captures at capture time:** rejected. Equivalence is only knowable after Distil and projection, so the Sweep must still visit each band to prove identity.
- **Attribute `matchMedia` queries to individual components:** impossible, since JS queries carry no component scope.

## Consequences

- Stored Plates shrink wherever neighboring bands are indistinguishable, dropping redundant islands and Gate rules.
- A JS-conditional component converges in one Sweep to an empty island below its mount threshold, a populated island above it, and complete Coverage spans.
- Test harnesses without real layout (such as `happy-dom`) must vary DOM structure across widths or the fold collapses identical Views.
