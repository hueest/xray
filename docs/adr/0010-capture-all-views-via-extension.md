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

## Considered alternatives

- **Hidden same-origin iframe resized per width.** Rejected: a fresh iframe load loses interaction-gated state and can only cover initial route renders.
- **DevTools extension panel.** Rejected: `chrome.devtools.*` has no emulation API, and having DevTools open blocks `chrome.debugger` from attaching to the tab.
- **Bare CDP over `--remote-debugging-port`.** Rejected: requires relaunching the browser with custom flags, defeating effortless in-session capture.
- **Cross-browser parity from the start.** Rejected: Firefox exposes no extension API for device emulation ([bug 1316741](https://bugzil.la/1316741)), leaving only disruptive, screen-capped window resizing. Manual resize-to-capture works in every browser without the extension.

## Consequences

- **Chrome-only, optional, and dev-only.** The extension never ships to production; manual resize remains available everywhere.
- **Operational limits.** `chrome.debugger` requires DevTools to be closed on the target tab (opening DevTools detaches the session), and Chrome displays its debugging infobar while attached.
- **MV3 lifecycle.** Because MV3 service workers idle out, each command is a standalone `runtime.onMessage` round-trip whose returned Promise keeps the worker alive for that call; the debugger attaches for the Sweep and detaches once the override is cleared.
