---
status: accepted
---

# Readiness drives display and capture; Suspense is opt-in

A `<Skeleton>` shows the Skeleton until its content is ready, then renders the content and, in dev, triggers Capture. There is no separate `capture` trigger: capturing means "content became ready, in dev." Adding both `loading` and `capture` props would spell the same axis twice.

Readiness composes two independent axes that can be active at the same time:

- **Data readiness (`loading`).** Gates whether children mount at all. While `loading` is true, the Skeleton renders and children do not mount, so they never run without data.
- **Code or suspense readiness (`suspense`, opt-in).** Catches mounted children while they resolve (such as a lazy code chunk or data-suspense) and renders the same Skeleton as fallback.

Suspense is opt-in, not the default. Many apps fetch data with loading booleans (`useQuery`, `fetch` with state) and only suspend on lazy code chunks. A suspense-default `<Skeleton>` around non-suspending content would never display during data loads. Apps using data-suspense can enable `suspense` per call site or via plugin defaults without breaking loading-boolean data layers.

In `suspense` mode, `<Skeleton>` always renders `<Suspense fallback={skeleton}>` and drives the `loading` phase through an internal `SuspendWhileLoading` child that throws a never-settling promise while `loading` is true. Because the Skeleton stays in the single Suspense fallback slot across both data loading and lazy chunk resolution, React keeps one fallback DOM node with no unmount or flicker, and sibling content never commits while `loading` is true. When the parent re-renders with `loading={false}`, React retries and mounts the content. Pure-suspense call sites omit `loading`, so the internal suspender never throws. Non-suspense mode renders the Skeleton while `loading` is true and content otherwise.
