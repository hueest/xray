---
title: Roadmap
description: Planned features, deferred work, and known limits in xray.
---

This page tracks planned work, deferred features, and known limits. See [Architecture](/architecture/) for how xray works and the [decision records on GitHub](https://github.com/hueest/xray/tree/main/docs/adr) for design rationale.

## Planned

- **Client-side regeneration:** Let apps opt in to capturing a layout in the visitor's browser after content loads. Save the skeleton locally for the next visit. For example, a dashboard can reflect the visitor's choice of widgets.
- **Layout drift warnings:** Compare the size of a skeleton with the content that replaces it during development. Flag differences that could move nearby content.
- **Headless CLI:** Provide a command that opens a development page in a headless browser and captures skeletons through `window.__XRAY__`. Publish a tested Playwright recipe for custom automation.
- **Repeatable captures:** Test that capturing the same settled layout twice in the same browser produces byte-identical Plates. Run the check in Chromium, Firefox, and WebKit.
- **More frameworks and metaframeworks:** Add a Solid adapter first to verify the chunk and lifecycle contract outside React (the HUD uses Solid), then add Vite metaframeworks (Astro, TanStack Start, Solid Start) where SSR, hydration, and dev-client bootstrap differ from a plain SPA.
- **Animated enter and exit:** Add an opt-in `viewTransition` option (or guide recipe once React's `<ViewTransition>` stabilizes) for the skeleton-to-content swap, feature-detected and gated by `prefers-reduced-motion`.

## Deferred and known limits

- **Opt-in Tailwind class passthrough:** Keeping layout-relevant Tailwind utility classes on Bones instead of copying their declarations into Plate CSS trades self-contained Plates for smaller output. Deferred until a real Tailwind app hits a measured Plate CSS payload ceiling.
- **Extension distribution:** The companion Sweep extension speaks a versioned, allowlisted CDP protocol, connects automatically on loopback dev origins, and activates on other origins via the toolbar icon. It currently loads unpacked; packaged GitHub Release archives and Chrome Web Store distribution are planned. Tall lazy-loaded content (`IntersectionObserver`) may also need driven scrolling at short emulated heights.
- **Bones in the Blink:** The capture Blink draws a sharp negative invert framed by a soft shadow ring over the captured element's box. Overlaying the captured bones directly can drift vertically because of first-child margins, height differences between capture and paint, and stale-sized stitched children. Revisit with per-root overlays or multi-width reconstruction.
- **Stripping `capture` in production:** The dev-only `capture` prop can keep presets and Walkers in production bundles. A build transform is deferred until the savings justify it.
- **Next.js integration:** Deferred until non-React UI adapters and Vite metaframeworks establish shared adapter and bootstrap constraints.
- **Non-width media axes:** Responsive axes beyond viewport width (such as color scheme or orientation) are not yet captured as separate Views.
- **Pseudo-element rules:** `::before` and `::after` rules are skipped during capture. Revisit if real layouts depend on them for structure.
- **Degenerate replaced boxes:** Only-child leaves with a near-zero axis grow to their parent's content box (to handle overflow-painting charts). Broader low-ink heuristics remain deferred.
