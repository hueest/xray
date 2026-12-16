---
status: accepted
---

# Animate space after a React Skeleton

The [automatic boundary](./0040-unified-boundary.md) has no layout box. Giving it one can regroup flex or grid items. Animating a child instead requires a single suitable element and can clip the content as it grows.

The React adapter keeps the content at its natural size and animates the space after it with a temporary `::after` on the boundary. This works for vertically stacked fragments without changing application styles. Growing content can briefly overlap the section below. The adapter ends the animation when focus enters the region.

[Resizing](../../skills/xray/references/guides/display-timing.md#height-changes) runs by default because real content can vary between requests even with an accurate capture. Measuring both sides of a swap costs layout work even when their heights match. A zero duration skips that work. The adapter skips unsupported layouts and needs a mounted fallback and a surviving boundary. It never waits for hydration to replace streamed content.
