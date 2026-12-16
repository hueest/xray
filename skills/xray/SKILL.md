---
name: xray
description: Use @hueest/xray to set up React skeleton screens, place loading boundaries, capture or refresh responsive Plates with window.__XRAY__ (src/plates/*.ts, virtual:xray/plates/*), or check skeletons for layout shifts.
---

# xray

xray captures rendered content during `vite dev` and saves a Plate in `src/plates/<name>.ts`. While content loads, `<Skeleton>` renders the Plate as Bones.

For a new integration, follow all four phases. To refresh existing Plates, start at Capture. To investigate a layout shift, start at Verification.

## Setup

Install `@hueest/xray` as an app dependency. Add the plugin to the existing `vite.config.ts`:

```diff
+import { xrayVitePlugin } from '@hueest/xray'

 export default defineConfig({
-  plugins: [react()],
+  plugins: [react(), xrayVitePlugin()],
 })
```

Check your tools and the project's dependencies for browser automation that can navigate, evaluate JavaScript, resize the viewport and take screenshots. If unavailable, ask the user whether to enable automation or capture manually. Continue with placement where possible.

Reuse the project's Vite dev server. If you start one, redirect its output to a temporary log and read only startup details and relevant errors. Confirm `window.__XRAY__.status()` works on the dev page. See [Setup](references/setup.md) for missing browser access or a missing dev client.

## Placement

Give each independently loading region its own Skeleton. Import the Plate where you render it. Replace the existing loading fallback. See [Accessibility](https://xray-js.dev/guides/accessibility/).

Each automatic Skeleton keeps a `display: contents` div around the fallback and ready content. Use a [manual root](references/guides/capture-customization.md#manual-root) if the div breaks HTML nesting or direct-child selectors.

**Loading flag.** Wrap the list so the heading stays mounted. Use the initial pending flag to keep existing orders visible during refetches.

```diff
+import { Skeleton } from '@hueest/xray/react'
+import ordersPlate from 'virtual:xray/plates/orders'

 function RecentOrders() {
   const { data, isPending, error } = useOrders()
-  if (isPending) return <Spinner />
   if (error) return <ErrorMessage error={error} />

   return (
     <section className="card">
       <h2>Recent orders</h2>
-      <OrderList orders={data} />
+      <Skeleton plate={ordersPlate} loading={isPending}>
+        {data && <OrderList orders={data} />}
+      </Skeleton>
     </section>
   )
 }
```

**Suspense.** If `Orders` reads the data and suspends, replace the boundary instead:

```diff
 <section className="card">
   <h2>Recent orders</h2>
-  <Suspense fallback={<Spinner />}>
+  <Skeleton plate={ordersPlate} suspense>
     <Orders />
-  </Suspense>
+  </Skeleton>
 </section>
```

Check inside `Orders` for more loading flags, early returns and Suspense boundaries. See [Placement](references/placement.md) for nested regions and custom fallbacks.

## Capture

`MINIMAL` (default) combines compact controls, hides secondary ornaments while keeping their space, drops container Frames, and paints multi-line paragraphs as solid blocks. Use `BALANCED` for crisp wireframe detail with Frames, lined paragraphs, and grouped icon clusters, or `DETAILED` to preserve all detail. Import from `@hueest/xray/presets`. Set `dev.capture` in Vite or pass `capture={BALANCED}` on one `<Skeleton>`. See [Capture options](references/guides/capture-customization.md) for overrides.

Check version control for local Plate edits before saving. Don't read generated Plates to check coverage. Use `__XRAY__.status().plates[name]` for widths, coverage and diagnostics.

Open the dev page in `idle` mode. Capture all ready regions on that page in one Session. **Saving replaces Views.** Run this loop from your automation tool, not the page console. Supply `evaluate(fn, arg)` to run a function in the tab, `resize(width)` to set its viewport width and `settle()` to wait for real content and layout.

```js
async function capturePage(names, evaluate, resize, settle) {
  let target
  for (;;) {
    await settle()
    const { width, captured, remaining } = await evaluate(
      (names) => window.__XRAY__.capture(names),
      names,
    )
    if (target !== undefined && width !== target)
      throw Error(`Expected ${target}px, got ${width}px`)
    const missing = names.filter((name) => !captured.includes(name))
    if (missing.length) throw Error(`Missing at ${width}px: ${missing.join(', ')}`)
    if (!remaining.length) return evaluate(() => window.__XRAY__.stop())
    target = remaining[0]
    await resize(target)
  }
}

const reports = await capturePage(['orders'], evaluate, resize, settle)
```

On error, keep the same tab open and [recover](references/capture.md) before saving. Check `reports` for `lost` bands. Finish saving before using Light Box or navigating to another page.

## Verification

At each target width, compare screenshots and the position of the section below the orders:

1. `__XRAY__.lightbox(true, ['orders'])` shows Bones. Wait for the fade to finish, then measure.
2. `__XRAY__.lightbox(false, ['orders'])` restores the list. Measure again with the same data.

Check horizontal overflow and real loading transitions. If a row jumps when a child finishes loading, check that child's boundary and re-capture. Never edit generated Plates or override `.xr-*` classes. See [Verification](references/verification.md) for diagnosing shifts.

After capturing every page, run project checks and the production build. Missing Plates fail the build. Wait for the build to finish before running preview tests. Include generated Plates in the change. Report any uncovered regions and any Plates you couldn't capture or verify.
