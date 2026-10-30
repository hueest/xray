---
status: accepted
---

# The dev bridge: an allowlisted CDP relay, activated per tab outside dev loopback

> Amends [ADR 0010](./0010-capture-all-views-via-extension.md): the extension keeps its thin-executor role, with a versioned, capability-carrying protocol, an allowlisted `cdp` command, and explicit per-tab activation outside loopback origins. Keeps [ADR 0027](./0027-one-session-one-mode.md) §2 intact: the bridge remains an amplifier driven by the client with no orchestration inside it.

Two limits held back ADR 0010's bridge. First, knowing only `emulate` and `reset` coupled every new capability (such as media emulation or driven scrolling) to an extension store release. Second, matching only `localhost` and `127.0.0.1` left dev servers on tunnels, LAN hosts, or custom domains without a bridge, causing the HUD to show an install prompt even when the extension was installed.

## Decision

### 1. Generic `cdp` command behind a method allowlist

The relay accepts `{ kind: 'cdp', id, method, params }` and executes it via `chrome.debugger.sendCommand`, strictly limited to methods under the allowlisted prefixes (`Emulation.` and `Input.`).

The allowlist is the security boundary: any script on the page can reach the bridge over `window.postMessage`, so an unrestricted relay would expose cross-origin data reads (`Network.getAllCookies`, `Runtime.evaluate`, `Target.*`). Viewport and input emulation pass; data-reading domains are denied with an explanatory error ack rather than timing out. Widening the allowlist requires an ADR. `emulate` and `reset` remain as shorthands, while new capabilities ship in npm updates without new extension releases.

### 2. Versioned, capability-carrying hello

The bridge announces `{ version, caps: ['emulate', 'cdp'] }` (version from the manifest). The client keys on `caps` (a hello without `caps` announces no usable capability), letting the HUD distinguish a missing extension (install guidance card) from an outdated extension (compatibility warning) instead of timing out.

### 3. Auto-inject on loopback; explicit per-tab activation elsewhere

The content script auto-injects on `localhost`, `127.0.0.1`, and `*.localhost` (http and https). On any other origin, clicking the extension toolbar action injects the same script into the active tab using `activeTab` and `scripting.executeScript`, marking the tab with a connected badge and guarding against double injection. This avoids `<all_urls>` permissions and keeps store review scoped to narrow, gesture-gated access. `[::1]` relies on the toolbar click due to inconsistent browser match-pattern support.

### 4. Distribution

`wxt zip` builds the archive for GitHub Releases and Chrome Web Store submission. Because `debugger` triggers manual store review, the narrow allowlist, gesture-gated activation, and protocol decoupling keep npm releases independent of store review timelines.

## Considered alternatives

- **Unrestricted CDP proxy:** rejected. Turns any script on a dev page into a full browser debugger.
- **Per-feature extension commands:** rejected. Couples npm releases to store review cycles.
- **`optional_host_permissions` with an options page:** rejected. More UI and broader prompts than `activeTab` per-gesture grants for no extra capability.

## Consequences

- `caps` drives client compatibility checks; `version` is informational.
- `chrome.debugger` constraints remain: Chrome shows the debugging infobar and refuses to attach while DevTools is open on the tab (surfaced in HUD Sweep guidance).
- The protocol allowlist module is pure and unit-tested, pinning method refusals.
