---
title: Capture
description: Drive a browser Session, check coverage and recover from capture or save failures.
---

## Browser calls

Evaluate these calls on the dev page. Use `window.__XRAY__` directly. Its `internal` stores are private.

| Call                            | Result                                                        |
| ------------------------------- | ------------------------------------------------------------- |
| `__XRAY__.status()`             | Current mode, scope, viewport width, Plates and save state    |
| `await __XRAY__.capture(names)` | `{ width, captured, remaining }`                              |
| `await __XRAY__.stop()`         | Save reports with `name`, `status`, `lost` and `gained`       |
| `__XRAY__.lightbox(on, names)`  | Shows skeletons when `on` is true and real content when false |

`names` is an array of Plate names. Omitting it targets every mounted Skeleton. Start from `mode: 'idle'`. Recording and Light Box are mutually exclusive.

## Capture nested regions

Open menus or select filters before recording. The first call starts a Session. Keep the same page open until you save.

```js
await __XRAY__.capture(['product', 'price'])
// { width: 1440, captured: ['product'], remaining: [390] }
__XRAY__.status().plates.price
```

`price` is missing. Check its `diagnostics` and confirm it's mounted and ready. If the price was still loading, wait for it and retry at the same width:

```js
await __XRAY__.capture(['product', 'price'])
// { width: 1440, captured: ['product', 'price'], remaining: [390] }
```

Follow the latest `remaining` list. New widths can add entries to `remaining`. Call `stop()` once all Views are captured, before navigating away.

## Recovery

- **Missing View:** Compare `widths` (this Session) with `coverage` (on disk). For refused captures, see [Capture options](guides/capture-customization.md).
- **Lost bands:** Saving replaces Views. Re-capture all intended widths in one Session, including skipped bands.
- **Write failure:** Check `__XRAY__.status().saveError` and the dev server logs. Keep the tab open. xray retries failed writes when the next Session starts.
- **Missing Plate at build time:** Capture it. Only if the user explicitly wants to defer capture, put `export const plate = 'uncaptured'` in the missing module. This permits a build but leaves the Plate uncaptured.
