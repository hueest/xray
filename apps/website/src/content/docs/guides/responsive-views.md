---
title: Responsive & Views
description: Capture multiple viewport-width Views into a single Plate.
---

A **View** is a viewport-width band captured into a Plate. As you resize the browser and browse during a capture session, xray records each visited width into the same Plate.

CSS-driven responsiveness (Flexbox, Grid, `@media` rules) travels inside the Plate's copied CSS automatically. When JavaScript renders different DOM structure per width (for example, a `matchMedia` branch that swaps markup), xray stores a separate **Projection** per View, toggled at runtime with `@media` Gates (`display: none`) and zero JavaScript width measurement.

## Capture additional Views

1. Start your Vite dev server with xray enabled.
2. Render your `<Skeleton plate={plate} loading={loading}>` component into its loaded state.
3. Turn on **Capture** in the HUD (or open the page with `?xray-capture`).
4. Resize the browser to each target width and let the component render ready.
5. Turn **Capture** off to write the Plate, then commit `src/plates/<name>.ts`.

If a component changes only through CSS, one structural capture covers multiple widths. If it swaps markup with JavaScript, xray records a Projection for each distinct View. To automate resizing across every width band, use the [Sweep](/guides/sweep/).

## Fill missing Views

Use the HUD's Coverage segments as your checklist. Solid steel segments are captured; hollow dashed segments still need a capture. Resize into any hollow band, let the component render ready, and stop recording to update the existing Plate.

When multiple `<Skeleton>` instances share the same Plate on one page, the first instance in document order writes the Plate while all instances render from it, avoiding write races.
