---
status: accepted
---

# Keep one boundary per automatic Skeleton

Adding a Stitch or switching between development and production must not change which element a child selector matches. Each automatic `<Skeleton>` owns one persistent `display: contents` boundary outside its Suspense boundary. It carries `data-xr-boundary` and, when needed, the [Stitch timing channels](./0020-instant-reveal-for-stitch-continuations.md). `display: contents` preserves layout participation but still affects DOM selectors. [Manual roots](./0014-render-prop-skeleton-data-and-manual-root.md) let consumers own the ready markup.

Suspense can replace a fallback before hydration or without rerendering the boundary. Generated branches carry `aria-hidden` and signal loading through their presence as direct children. A generated Stitch carries `data-xr-stitch` so a Plate made entirely of Stitches stays distinguishable from ready content with a pending child. The minimum hold starts when the fallback mounts, not when the boundary mounts.

Bake keeps top-level branches separate and serializes static children as HTML. This costs a React element per top-level branch, including each repeated item, but avoids a second wrapper around the fallback.
