---
status: accepted
---

# Capture customization: Hints and the Walker

Automatic capture handles almost every component, but the default classifier can miss edge cases: a chart, a decorative SVG, an embedded widget, an avatar stack, or a custom button can leak internal DOM where one clean shape belongs. Capture customization provides two escape hatches without complicating the default path.

## Decision

Customization has two levels. Both are capture-only (they shape Capture and never become Plate concepts) and both yield to Stitch isolation (ADR 0006).

**Hints (declarative).** Authors place capture-only attributes on their own DOM elements:

- `data-xr-ignore`: drops the element and its entire subtree, layout included (no Leaf, no Bone). Applied at Collect so the subtree is never measured, avoiding work on heavy widgets and preventing any downstream pass from seeing or overriding it.
- `data-xr-bone-kind="text-line | text-block | media | box | hidden"`: collapses the subtree into a single Bone of that kind. `hidden` is the space-preserving counterpart to `data-xr-ignore`: it holds the element's measured box while painting nothing (`.xr-leaf-hidden { visibility: hidden }`), for decorative elements whose removal would cause layout shift at Reveal. The default classifier never infers `hidden`.

**The Walker (programmable).** Pass the result of `defineXrayCaptureWalker({ element(ctx) })` as `capture={{ walker }}` in React or `walker` in core `captureElement` options. It exposes decision helpers rather than raw Plate nodes, keeping the Plate format, CSS extraction, Stitches, and sizing owned by xray:

- `ctx.ignore()`: drops the subtree.
- `ctx.bone({ kind })`: collapses the subtree to one Bone (omitting `kind` infers the Bone kind automatically).
- `ctx.keep()`: defers to Hints and the default classifier, then recurses with the same Walker.
- `ctx.el`: the live element to inspect.

The Walker runs as a Distil pass over the measured Light-DOM (ADR 0022). Only the `element` hook is active; `text`, `declarations`, `media`, and `list` are reserved keys on the walker config for future hooks.

**Precedence:**

```
Stitch guard -> Walker -> Hints -> default classifier
```

- The Stitch guard runs first and wins unconditionally. A nested `<Skeleton>` emits its Stitch `ref` and cannot be collapsed, ignored, or walked into; the Walker never sees boundary elements.
- `data-xr-ignore` runs at Collect before measurement, so the Walker and all Distil passes never see ignored subtrees.
- The Walker outranks Hints it can see: returning `ignore()` or `bone()` overrides `data-xr-bone-kind`, while `keep()` lets the Hint stand. Because the Walker inspects `ctx.el`, a design system can honor its own custom `data-*` attributes in one shared policy.

## Considered alternatives

- **Single declarative config object (like boneyard's `snapshotConfig`):** rejected. Keeping simple cases local on the DOM and complex policies in JS handles both cleanly.
- **Exposing raw Plate nodes to the Walker:** rejected. It would freeze the internal Plate format.
- **Hints beating the Walker:** rejected. A design-system Walker needs first crack and can defer via `ctx.keep()`.
- **`ctx.default()` helper to bypass Hints:** dropped as redundant with `ctx.keep()`.
- **Build-time stripping of walker configs from production:** deferred. The capture runtime is already dev-only, so leaving the tiny walker config helper in production avoids a build transform for now.

## Consequences

- `data-xr-ignore` and `data-xr-bone-kind` are capture-only attributes (inert in production), paired with the public `defineXrayCaptureWalker` helper.
- Stitch isolation (ADR 0006) holds across all customization levels.
- Production bundles carry minor unused walker config objects until build-time stripping is added.
