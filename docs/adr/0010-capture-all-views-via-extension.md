---
status: accepted
---

# Sweep all Views via a Chrome extension driving CDP emulation

xray captures one View per live viewport width, so covering every View manually requires resizing the window across each breakpoint. A Sweep automates those width visits using an optional, dev-only Chrome extension that drives `Emulation.setDeviceMetricsOverride` through `chrome.debugger` on the live tab.

## Why CDP emulation in a Chrome extension

Sweeping must change the live, already-navigated tab's viewport metrics in place without reloading. Reloading would destroy interaction-gated UI state such as open modals, selected tabs, or scrolled sections, whereas resizing in place reflows the existing DOM across every width band.

That constraint narrows the mechanism:

- **Page JavaScript cannot resize a normal tab.** `window.resizeTo` and `window.resizeBy` only affect script-opened popups, so the injected dev client cannot change its own viewport.
- **`chrome.debugger` with `Emulation.setDeviceMetricsOverride` can.** It matches Chrome DevTools device emulation faithfully (width, height, `deviceScaleFactor`, and `mobile`/touch) on the existing tab without launching a specially flagged browser.

## Controller and executor split

The in-page dev client owns all orchestration: Session buffering, breakpoint discovery, and per-Site Settle observation. Emulated widths feed into the same Session accumulate-and-write path as manual browsing (ADR 0027), while browse resize listeners pause during an active Sweep so the Sweep drives each forced capture pass cleanly.

Target widths are discovered in-session from the `matchMedia` spy unioned with breakpoints derived from the Views captured in the current Session (never from disk, since an uncaptured or single-View Plate would miss CSS-only `@media` bands). Each pass visits uncovered bands, awaits Settle on every mounted Site, re-derives the breakpoint union, and repeats to a bounded fixpoint (`MAX_SWEEP_PASSES`), failing loudly instead of hanging or silently truncating Coverage if widths do not converge.

The extension (`apps/extension`) stays a thin, UI-less executor. It holds no widths, loops, or timers: it relays allowlisted CDP commands over a content-script bridge on behalf of the page (protocol, capability handshake, and per-tab activation are covered in ADR 0030).

## Agent calls

An agent's browser tool evaluates snippets and resizes the viewport in separate steps, reading return values rather than console output. The public page surface therefore exposes five calls on `__XRAY__` that return plain JSON and resolve once the page settles: `status()`, `capture(names?)`, `stop()`, `sweep(names?)`, and `lightbox(on, names?)`.

- **Single Session path.** Every call drives the same mode machine as the HUD (ADR 0027) and awaits it. With the extension connected, `capture()` starts a Session that sweeps and writes automatically, matching the record button.
- **Agent as executor without the extension.** `capture()` captures at the current width and returns the unvisited widths. The agent resizes through its own tool, repeats `capture()`, and calls `stop()` to write. No callback crosses into the page.
- **Explicit `sweep()` failure.** `sweep()` requires the extension and rejects without it instead of falling back to a single width, naming `capture()` and `stop()` in the error so the caller knows which loop to run.
- **Reject instead of warn.** Where the HUD logs a warned no-op, agent calls reject so an automated caller does not treat a blocked action as success.
- **On-demand `status()`.** The internal stores hold `Map` and `Set` instances for the HUD that do not serialize across eval, so `status()` builds a plain JSON snapshot when called.
- **Private internals.** Everything read by the adapter and HUD lives under `__XRAY__.internal` with no stability guarantee.
- **No HUD automation hooks.** With programmatic calls on `__XRAY__`, the HUD needs no automation attributes.

## Considered alternatives

- **Hidden same-origin iframe resized per width.** Rejected: a fresh iframe load loses interaction-gated state and can only cover initial route renders.
- **DevTools extension panel.** Rejected: `chrome.devtools.*` has no emulation API, and having DevTools open blocks `chrome.debugger` from attaching to the tab.
- **Bare CDP over `--remote-debugging-port`.** Rejected: requires relaunching the browser with custom flags, defeating effortless in-session capture.
- **Cross-browser parity from the start.** Rejected: Firefox exposes no extension API for device emulation ([bug 1316741](https://bugzil.la/1316741)), leaving only disruptive, screen-capped window resizing. Manual resize-to-capture works in every browser without the extension.

## Consequences

- **Chrome-only, optional, and dev-only.** The extension never ships to production; manual resize remains available everywhere.
- **Operational limits.** `chrome.debugger` requires DevTools to be closed on the target tab (opening DevTools detaches the session), and Chrome displays its debugging infobar while attached.
- **MV3 lifecycle.** Because MV3 service workers idle out, each command is a standalone `runtime.onMessage` round-trip whose returned Promise keeps the worker alive for that call; the debugger attaches for the Sweep and detaches once the override is cleared.
