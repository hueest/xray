---
status: accepted
---

# Share capture presets across Vite, React, and core

A compact button reads as one shape, while nested borders, multi-line paragraph stripes, and trailing utility icons add noise unless a layout relies on them for recognition. Capture decides how much detail to keep so Render needs no preset logic.

`controls`, `ornaments`, `frames`, and `paragraphs` are independent. `MINIMAL` (the default) sets solid controls, hides secondary ornaments while holding their space, drops container Frames, and paints multi-line paragraphs as solid rectangles while keeping their responsive height reflow. `BALANCED` keeps Frames, stripes paragraphs into lines, and groups each ornament cluster into one Bone. `DETAILED` leaves every axis to ordinary classification. When simplifying risks changing layout, Capture keeps the original structure.

`@hueest/xray/presets` exports frozen plain objects. Spreading a preset lets callers change one key without a separate preset selector or precedence rules. React's `capture` prop overrides Vite's `dev.capture` per key and groups the Walker, Collect limits, Crop bounds, and Settle delay. Core takes the policy keys directly in `captureElement` options.
