---
title: Capture options
description: Choose a capture preset, override individual options, and customize specific elements with Hints or a Walker.
---

Set project defaults in `xrayVitePlugin({ dev: { capture: ... } })`. Override individual keys on `<Skeleton capture={...}>`. Capture again to update the stored Plate.

## Presets

`@hueest/xray/presets` exports three frozen plain objects. Pass one directly or spread it to customize individual options.

| Preset              | `controls`   | `ornaments`  | `frames` | `paragraphs` |
| ------------------- | ------------ | ------------ | -------- | ------------ |
| `MINIMAL` (default) | `'solid'`    | `'hide'`     | `'none'` | `'solid'`    |
| `BALANCED`          | `'solid'`    | `'group'`    | `'all'`  | `'lines'`    |
| `DETAILED`          | `'preserve'` | `'preserve'` | `'all'`  | `'lines'`    |

- `controls`: `'solid'` combines compact outlined or rounded controls (buttons, pills, icon-only controls) into one solid Bone. `'preserve'` leaves them to normal capture.
- `ornaments`: `'group'` paints one Bone for a small cluster of icons, such as a star rating. `'hide'` reserves space without painting it for icon clusters, visually trailing utility icons beside a label, and short metadata rows in media cards. `'preserve'` keeps every icon separate.
- `frames`: `'none'` hides container borders while keeping their box sizes. `'outer'` keeps only the outermost Frame in each nested stack. `'all'` keeps every visible Frame.
- `paragraphs`: `'solid'` paints multi-line text blocks as solid rectangles while keeping their responsive height reflow. `'lines'` masks them into per-line bars.

```ts title="vite.config.ts"
import { xrayVitePlugin } from '@hueest/xray'
import { BALANCED } from '@hueest/xray/presets'

export default defineConfig({
  plugins: [xrayVitePlugin({ dev: { capture: BALANCED } })],
})
```

```tsx
// Keep the project's grouped ratings but preserve control detail.
<Skeleton plate={plate} loading={loading} capture={{ controls: 'preserve' }}>
  <Product />
</Skeleton>
```

The same prop accepts a [Walker](#the-walker), [Collect limits](#collect-limits), [Crop](#crop) bounds, and a settle `delay` in milliseconds (`200` by default) to wait after DOM changes before Capture. [Timing & motion](./display-timing.md) controls when the skeleton appears and how it transitions.

## Hints

Hints are declarative DOM attributes placed directly on your elements:

- `data-xr-ignore`: Drops the element and its entire subtree, reserving no layout space. Use it for decorative overlays that have no place in the skeleton.
- `data-xr-bone-kind="text-line | text-block | media | box | hidden"`: Collapses the element's subtree into a single Bone of the specified kind.
- `data-xr-bone-kind="hidden"`: Space-preserving complement to `data-xr-ignore`. Holds the element's measured box without painting a Bone, preventing layout shift when decorative elements occupy real space.

```tsx
<>
  {/* Confetti is decorative and needs no reserved space */}
  <CanvasConfetti data-xr-ignore />

  {/* Capture the chart's internal DOM as one media Bone */}
  <div data-xr-bone-kind="media">
    <RevenueChart data={data} />
  </div>
</>
```

Both attributes are inert in production.

## The Walker

For rules that static attributes cannot express, pass a **Walker** to `<Skeleton>` (or `captureElement`). The Walker inspects each element top-down and returns a capture decision:

```tsx
import { defineXrayCaptureWalker } from '@hueest/xray/core'
import { MINIMAL } from '@hueest/xray/presets'

const walker = defineXrayCaptureWalker({
  element(ctx) {
    // Collapse any chart library wrapper to a single media Bone.
    if (ctx.el.matches('.recharts-wrapper')) return ctx.bone({ kind: 'media' })
    return ctx.keep()
  },
})

export function DashboardPage({ loading }: { loading: boolean }) {
  return (
    <Skeleton plate={plate} loading={loading} capture={{ ...MINIMAL, walker, delay: 300 }}>
      <Dashboard />
    </Skeleton>
  )
}
```

The `element(ctx)` hook returns one of three decisions:

- `ctx.ignore()`: Drops the element and its subtree (matching `data-xr-ignore`).
- `ctx.bone({ kind })`: Collapses the subtree into one Bone. Omit `kind` to let the default classifier infer it.
- `ctx.keep()`: Defers to the default classifier and continues into the subtree.

`ctx.el` exposes the live element, including custom attributes, so a design system can honor its own `data-*` conventions inside a shared Walker. Because Walkers receive helper methods rather than raw Plate nodes, they remain compatible as the Plate format evolves.

## Precedence

Capture decisions evaluate in a fixed order:

1. **Stitches always win.** Nested `<Skeleton>` components always become Stitch references. Neither a Hint nor a Walker can ignore, collapse, or enter them.
2. **`data-xr-ignore` runs at Collect.** Ignored subtrees drop before measurement, so the Walker and later stages never see them. This also makes `data-xr-ignore` the right tool for expensive subtrees such as large canvases or charts.
3. **The Walker outranks `data-xr-bone-kind`.** Returning `ctx.ignore()` or `ctx.bone()` overrides a `data-xr-bone-kind` attribute on the same element; `ctx.keep()` lets the attribute apply.
4. **`data-xr-bone-kind` runs next**, followed by the default classifier.

Use a Walker for shared design-system policies and `data-xr-bone-kind` for one-off element overrides.

## Crop

A Plate keeps the Bones visible while the skeleton renders and drops the rest. Measured from the Plate's top-left corner, Bones more than `2400px` down or 1.5 viewport widths across are dropped. Dropped Bones reserve no layout space and cause no layout shift when real content expands the page.

Configure either axis with `crop`. Pass a number in pixels, any CSS length string, or `Infinity` to keep everything on that axis:

```ts title="vite.config.ts"
xrayVitePlugin({ dev: { capture: { crop: { height: 3000 } } } })
```

```tsx
// Keep every row for a single Skeleton
<Skeleton plate={plate} loading={loading} capture={{ crop: { height: Infinity } }}>
  <Report />
</Skeleton>
```

```ts
// Core API
captureElement([el], { name: 'demo', crop: { height: Infinity } })
```

Crop runs at capture time, so changes take effect on the next capture rather than on page reload.

CSS lengths resolve in the browser at capture time, with `var()` evaluated against the root element. A value such as `'150vh'` depends on the viewport height. Use `px` or `rem` for consistent crop bounds across viewport sizes.

Scrolling and clipping containers also crop their own content at 1.5 times their visible size regardless of `crop`. For example, a horizontal carousel keeps the visible cards plus half a container width more no matter what `crop.width` is set to. Fixed elements and stuck sticky elements stay visible when the page scrolls, so the Plate fold never drops them.

## Collect limits

Captures that exceed size limits are refused before anything writes to disk. The HUD badges the Plate and the console warns that the `<Skeleton>` likely sits too high in the tree. In most cases, move the `<Skeleton>` lower in the tree or split it into [several small Skeletons](https://xray-js.dev/guides/placement/#several-small-skeletons).

Three limits govern capture size:

- `maxDepth`: Maximum nesting depth (`32` by default).
- `maxBreadth`: Maximum width at any level (`512` by default).
- `maxNodes`: Maximum total nodes (defaults to a quarter of `maxBreadth * maxDepth`, so `4096`).

Raise these limits for components that are intentionally large:

```ts title="vite.config.ts"
xrayVitePlugin({ dev: { capture: { collect: { maxBreadth: 1024 } } } })
```

```tsx
<Skeleton plate={plate} loading={loading} capture={{ collect: { maxNodes: 8000 } }}>
  <BigTable />
</Skeleton>
```

## Manual root

By default, `<Skeleton>` keeps one `display: contents` `<div>` around both the skeleton and ready content and captures its children. This element adds no layout box, though it affects HTML nesting and direct-child selectors.

Use `root="manual"` to omit that wrapper and capture your own element as the Plate root, including its box, padding, and border. This is useful for elements such as `<tr>` or `<li>`.

```tsx
<Skeleton plate={plate} loading={loading} root="manual" data={order}>
  {({ data, ref }) => (
    <tr ref={ref}>
      <td>{data.id}</td>
      <td>{data.total}</td>
    </tr>
  )}
</Skeleton>
```

A manual root requires the render-prop form, and you must attach the provided `ref` to your root element. Without it, the content captures into the parent Plate and dev mode logs a console error.
