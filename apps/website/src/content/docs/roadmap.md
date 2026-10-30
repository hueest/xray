---
title: Roadmap
description: Planned features, deferred work, and known limits in xray.
---

This page tracks planned work, deferred features, and known limits. See [Architecture](/architecture/) for how xray works and the [decision records on GitHub](https://github.com/hueest/xray/tree/main/docs/adr) for design rationale.

## Planned

- **More frameworks and metaframeworks:** Add a second UI framework adapter (Solid or Preact) to verify the chunk contract outside React, then add Vite metaframeworks (Astro, TanStack Start, Solid Start) where SSR, hydration, and dev-client bootstrap differ from a plain SPA.
- **Animated enter and exit:** Add an opt-in `viewTransition` option for the skeleton-to-content swap (crossfade or shared-name morph), feature-detected and gated by `prefers-reduced-motion`.
- **Opt-in Tailwind class passthrough:** For Tailwind projects, keep layout-relevant utility classes on bones instead of copying their declarations into Plate CSS. The app's global Tailwind stylesheet then styles the skeleton with zero extra CSS. This stays opt-in because it trades self-contained Plates for smaller output in Tailwind apps.

## Deferred and known limits

- **Extension distribution:** The companion Sweep extension speaks a versioned, allowlisted CDP protocol, connects automatically on loopback dev origins, and activates on other origins via the toolbar icon. It currently loads unpacked; packaged GitHub Release archives and Chrome Web Store distribution are planned. Tall lazy-loaded content (`IntersectionObserver`) may also need driven scrolling at short emulated heights.
- **Bones in the Blink:** The capture Blink draws a sharp negative invert framed by a soft shadow ring over the captured element's box. Overlaying the captured bones directly can drift vertically because of first-child margins, height differences between capture and paint, and stale-sized stitched children. Revisit with per-root overlays or multi-width reconstruction.
- **Stripping `captureWalker` in production:** `captureWalker` is dev-only, yet the prop remains in production bundles as small dead code. A build-time transform to strip the prop and let the walker tree-shake is deferred until the savings justify the added complexity.
- **Next.js integration:** Deferred until non-React UI adapters and Vite metaframeworks establish shared adapter and bootstrap constraints.
- **Non-width media axes:** Responsive axes beyond viewport width (such as color scheme or orientation) are not yet captured as separate Views.
- **Pseudo-element rules:** `::before` and `::after` rules are skipped during capture. Revisit if real layouts depend on them for structure.
- **Degenerate replaced boxes:** Only-child leaves with a near-zero axis grow to their parent's content box (to handle overflow-painting charts). Broader low-ink heuristics remain deferred.
