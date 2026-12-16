---
title: The HUD & Light Box
description: Use the dev deck to record Plates, inspect skeletons with Light Box, and check View Coverage.
---

Enabling `xrayVitePlugin({ dev: { hud: true } })` adds a floating dev panel (the **deck**) to the corner of your page. It includes two primary controls: **record** (crimson dot) and **Light Box** (play triangle), plus a status ticker and a collapsible plates list. Production builds strip the HUD and capture client completely.

```ts
import { xrayVitePlugin } from '@hueest/xray'

export default defineConfig({
  plugins: [xrayVitePlugin({ dev: { hud: true } })],
})
```

## Record

Recording runs as a Session: start, capture, stop, and write.

- **With the [Sweep extension](/guides/sweep/) connected:** Pressing record runs the full Sweep across every discovered viewport width, displays a progress ring on the button, and ends the session automatically (`✓ n` in the ticker).
- **Without the extension:** Recording is manual. Each ready `<Skeleton>` captures at your current width. Resize the browser to fill missing width bands (shown as hollow Coverage segments in the plates list), then stop recording to write to disk.

Stopping a Session writes buffered Plates using replace semantics: the Views captured in that Session become the Plate. Nothing writes to disk until you stop. If a write fails, recorded Views stay in memory and retry the next time you record. When a save leaves a Plate with fewer Views than it had on disk, a HUD card names the Plate and the lost bands, and the dev server logs the same line.

The dev server writes Plate modules in its own formatting, so run your formatter over `src/plates/` after a save that changes a Plate. Saves compare Plate values rather than raw file text, so a save with no changes reports `unchanged` and leaves your formatted file untouched.

Each row in the plates list also has its own record button to record (or sweep) only that Plate.

## Light Box

Light Box forces mounted `<Skeleton>` components to render their skeletons regardless of loading state so you can inspect styling and alignment directly. The per-row play button toggles Light Box for a single Plate while leaving the rest of the page live.

Toggle global Light Box in three ways: click the play button in the deck, open the page with `?xray-lightbox`, or run `__XRAY__.lightbox(true)` in the browser console. State persists per tab in `sessionStorage`.

Recording and Light Box are mutually exclusive at every scope because Light Box unmounts real content, leaving nothing to capture. Enabling one disables the other with an explanatory tooltip.

## The plates list

The summary line always shows mounted skeletons first, unsaved views or gaps second, and total Plates on disk last. Expand it to inspect individual Plates:

- **Coverage segments:** Each segment represents a viewport-width band. Solid steel-tinted segments are captured, dashed hollow segments are missing, and glowing segments were captured in the current session. Bands where a component renders nothing still count as captured (an empty View).
- **Badges:** `◆` marks a recorded [Fixture](/guides/fixtures/) (with a tooltip indicating Replay state), `⚠` marks a refused capture with the inline reason, and `×N` marks multiple mounted instances (the first in document order writes).
- **Stitch rows:** When a visible skeleton renders a nested [Stitch](/guides/nested-skeletons/), the nested Plate's row appears dimmed with its host Plate noted and controls disabled.
- **Boundary highlight:** Hovering or focusing a row outlines that `<Skeleton>` on the page.
- **Off-page Plates:** Committed Plates not mounted on the current page appear dimmed at the bottom of the list.
- **Replay toggle:** The **replay fixtures** switch appears once at least one Fixture exists.

## Console and URL controls

Every deck action is scriptable per tab:

- Pass `?xray-capture` to start recording on load, or `?xray-lightbox` to enable Light Box.
- Use the [browser calls](/.well-known/agent-skills/xray/references/capture.md) on `window.__XRAY__` from the console or a coding agent.
- Both toggles store state in `sessionStorage`, persisting across reloads without affecting other browser tabs.
