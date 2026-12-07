---
status: accepted
---

# Skeletons are capture Stitches; parents reference child Plates

Every `<Skeleton>` boundary is a Stitch. When Capture meets a nested `<Skeleton>` in the DOM, it stops descending and emits a `ref` node naming the child Plate. At render time, the Stitch mounts the child's own Skeleton (`<PlateView plate={child} />`). A parent Plate holds its own structure plus references to its child Plates, never a copy of their subtrees.

Re-serializing nested subtrees fails in two ways: if the child is loaded, the parent duplicates structure the child already owns and inflates Plate size; if the child is still loading, the parent captures the child's Bones as distorted placeholder shapes. Stopping at every boundary lets each child Plate be captured, edited, and hot-swapped independently while bounding Plate size by composition rather than tree depth.

## Deterministic Stitch boundaries

The boundary is marked deterministically: `<Content>`'s capture wrapper carries `data-xr-boundary="<name>"` when loaded, and a loading Skeleton carries `data-xr-root="<name>"`. Collection stops on either attribute, so a parent Plate always emits a Stitch regardless of whether the child is loaded at capture time. The accepted cost is that an uncaptured child renders as a blank hole at its Stitch until captured once.

## Resolution via a static import graph

A global runtime registry was rejected because it pulls every Plate in the app into any page that renders one Skeleton. Instead, the virtual module loader scans a Plate's tree for `ref` nodes and synthesizes module imports wired into a `refs` map on the default export:

```js
import __xr0 from 'virtual:xray/plates/news-feed'
export default Object.assign({/* plate */}, { refs: { 'news-feed': __xr0 } })
```

The bundler chunks only the transitive closure of Plates a page uses. On disk (`src/plates/<name>.ts`), a Stitch stores only the bare child name (`{ ref }`); imports are synthesized at load. A child with no capture fails the build the same way a direct import does ([ADR 0034](./0034-plate-modules.md)); in dev it resolves to an empty Plate (blank Stitch) with a warning. Self-references are dropped. Reference cycles beyond self-references are not guarded, as ESM live bindings tolerate them and Skeleton graphs are not expected to cycle.

In dev, the live store takes precedence over static `refs` so recapturing a child hot-swaps it inside every parent. `PlateView` seeds the store from its resolved `refs` on mount so Stitches resolve before any recapture and survive a parent Hot-swap.

## One writer per Plate name

Because a Stitch turns a Plate into a reusable unit, the same `<Skeleton plate={x}>` can mount many times on one page. Letting every instance write would cause last-settled races where whichever async subtree finished last overwrote the Plate.

For any Plate name, only the first mounted Site in document order writes; its twins still read and render the Plate. Unlike last-settled or mount-order policies (both timing-dependent under batched fetches and intersection observers), document order is deterministic across reloads and usually selects the most prominent, above-the-fold instance. Primacy is checked before and after Settle, and when the writer unmounts, its twins re-evaluate so the next first-in-DOM instance takes over. The trade-off is that a shared Plate mirrors its first mounted instance when instances differ.

## Base CSS and nesting

For plugin-imported Plates, shared base rules live in `virtual:xray/base.css` (imported once per page ahead of plate styles, ADR 0026). On the explicit-`css` path for runtime-captured Plates, only the outermost view emits `BASE_CSS`: a nested copy would appear later in document order at equal specificity and override ancestor leaf rules such as `border-radius: 50%`.
