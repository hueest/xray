---
title: The Sweep
description: Capture every responsive View of every mounted skeleton in one click with the companion browser extension.
---

Capturing Views manually requires resizing the browser through every width band. With the companion extension connected, pressing **record** in the [HUD](/guides/hud-light-box/) runs a **Sweep**: it steps the viewport through every discovered width band, captures every mounted `<Skeleton>` at each width, and writes the Plates automatically when finished.

Your page acts as the controller and the extension acts as a minimal executor. The extension accepts only an allowlisted set of viewport-emulation commands and never reads page data.

## Install the extension

1. Download the archive from [GitHub Releases](https://github.com/hueest/xray/releases), or build it locally with `pnpm --filter xray-extension build`.
2. Open `chrome://extensions`, enable Developer mode, and load the unpacked extension.
3. Open your dev server. On `localhost`, `127.0.0.1`, or `*.localhost`, the bridge connects automatically and the HUD install prompt disappears.
4. On any other origin (such as a tunnel, LAN host, or custom dev domain), click the xray toolbar icon once to inject the bridge into the active tab. Nothing injects on non-loopback origins without that click.

## Run a Sweep

1. Enable the HUD with `xrayVitePlugin({ dev: { hud: true } })`.
2. Put the page into the state you want captured (open menus, apply filters, or reveal interaction-gated UI). The Sweep captures that live state at every width.
3. Close Chrome DevTools on the tab. The extension uses Chrome's debugger viewport emulation, which DevTools blocks while open.
4. Press **record**. The button displays a progress ring as widths advance; when finished, the Session writes automatically and the ticker shows `✓ n`, the count of Plates that changed.
5. Commit the updated files in `src/plates/`.

Use a row's per-Plate record button to sweep only that Plate's width bands.

The Sweep uses a viewport height of `2400px`. This affects [Crop bounds](/guides/capture-customization/#crop) expressed in `vh`.

## How Sweep discovers widths and captures absence

Target widths derive during the session from evaluated `matchMedia` queries and `@media` thresholds in captured Views, repeating until no new width appears. At each width, every mounted `<Skeleton>` settles and captures a View into its session bundle.

Sweep captures absence as well. If a component is unmounted or renders nothing at a given width, xray records an **empty View** for that band so the skeleton renders nothing there and Coverage marks the band complete. When saving, xray folds identical adjacent Views together, so a component that appears only above a breakpoint stores two Views: empty below, rendered above.

## Troubleshooting

A failed Sweep never writes to disk. The session stays active and the HUD displays the error so you can fix the cause and retry, or stop recording to keep partial captures.

- **Install prompt still visible:** The bridge has not connected. Click the toolbar icon on non-loopback origins, or confirm the extension is loaded and reload the tab.
- **Extension update notice:** The installed extension predates the current bridge protocol. Reinstall the latest build from GitHub Releases.
- **Sweep fails immediately:** Close Chrome DevTools on the active tab and press record again.
