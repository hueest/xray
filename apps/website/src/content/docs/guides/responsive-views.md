---
title: Responsive layouts
description: Capture multiple viewport-width Views into a single Plate.
---

A **View** is a viewport-width band captured into a Plate. While recording, xray captures each width you visit and stores it in the same Plate.

CSS-driven responsiveness (Flexbox, Grid, `@media` rules) travels inside the Plate's copied CSS automatically. When JavaScript renders different DOM structure per width (for example, a `matchMedia` branch that swaps markup), xray stores a separate DOM tree (a **Projection**) per View, toggled at runtime with CSS `@media` rules (`display: none`) and zero JavaScript width measurement.

## A save replaces the Plate

A Plate holds the Views from a single Session. Stopping a recording writes only the Views you visited during that Session and does not merge them with Views already on disk. If you record at 1440px and stop, then record at 390px and stop, the Plate holds only the 390px View.

Visit every width you want in the same Session. Commit or stage your Plates before recording again so `git diff` shows what changed and `git checkout` restores a Plate if needed.

Each save reports its outcome. The dev server logs one line per Plate, and the HUD shows a card when a Plate ends up with fewer Views than it had on disk:

```text
[xray] hero: unchanged
[xray] nav: changed, lost ≥1280
```

`lost ≥1280` means the Plate on disk had a View from 1280px up that this Session did not visit.

## Capture every View

1. Start your Vite dev server with xray enabled.
2. Render your `<Skeleton plate={plate} loading={loading}>` component into its loaded state.
3. Press **record** in the [HUD](/guides/hud-light-box/), or open the page with `?xray-capture`.
4. Resize the browser through each width band and let the component render ready at each one.
5. Press stop to end the Session and write the Plate, then commit `src/plates/<name>.ts`.

With the [Sweep extension](/guides/sweep/) connected, pressing **record** runs a Sweep instead of manual resizing and stopping: it visits every band and ends the Session automatically, so you only need to commit the updated Plate afterward. Stopping a Sweep early writes only the widths reached so far. A page opened with `?xray-capture` is already recording, so it does not start a Sweep.

If a component changes only through CSS, one structural capture covers multiple widths. If it swaps markup with JavaScript, xray records a Projection for each distinct View. To automate resizing across every width band, use the [Sweep](/guides/sweep/).

## Fill missing Views

Use the HUD's Coverage segments as your checklist. Solid steel segments are captured; hollow dashed segments still need a capture. Start a new recording and visit one width inside every band, including the solid ones, before stopping. The save keeps the Plate's name and replaces its Views with the ones from that Session.

When multiple `<Skeleton>` instances share the same Plate on one page, the first instance in document order writes the Plate while all instances render from it, avoiding write races.
