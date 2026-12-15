---
status: accepted
---

# The dev HUD renders with SolidJS 2.0 in an isolated chunk

> Builds on [ADR 0027](./0027-one-session-one-mode.md) §4 (the HUD is a projection of client stores) and preserves [ADR 0008](./0008-framework-agnostic-core-thin-adapters.md): core and adapters remain framework-neutral/React, and Solid stays an internal detail of one dev-only module.

As the HUD expanded from a coverage badge into a stateful deck (mode controls, live Session and Sweep progress, scrollable plates list with hover highlights, and guidance cards), full-panel re-renders reset scroll position, broke hover state, stole focus, and restarted CSS transitions. Fine-grained reactivity avoids both full re-renders and brittle manual DOM patching.

## Decision

### 1. SolidJS 2.0

Solid's signals update only the DOM nodes that depend on changed values, with no virtual DOM and no component re-runs. A small `fromStore` bridge converts each `__XRAY__` store subscription into a Solid signal, keeping the HUD a pure projection of client state. `solid-js` and `@solidjs/web` are pinned to the same exact version so mismatched runtimes can never break reactivity.

### 2. Isolated build graph

The HUD compiles in its own `tsdown` config with `@solidjs/vite-plugin`, keeping the Solid JSX transform completely separate from React and framework-neutral sources. The HUD file uses a `@jsxImportSource @solidjs/web` pragma while the package `tsconfig.json` remains on React JSX.

Solid is a `devDependency` bundled directly into `hud.js`, so consumers never install or resolve any Solid package. `dist-isolation.test.ts` pins both directions: Solid runtime markers appear in `hud.js` and in no other dist chunk.

### 3. Shadow-root containment

The HUD renders inside a shadow root. Solid 2.0 scopes event delegation to the render root, so listeners stay confined to the HUD and never leak into the consumer's document.

## Considered alternatives

- **Manual vanilla DOM updates:** rejected as error-prone across growing HUD state transitions.
- **Preact:** rejected because VDOM re-renders retain the same state-resetting risks as full panel re-renders.

## Consequences

- `hud.js` (~60 KB including Solid runtime and wordmark asset) is dev-only and loads only when `dev: { hud: true }`; production bundles are untouched.
- Upgrading Solid requires bumping `solid-js` and `@solidjs/web` together and keeping the Solid transform scoped to HUD sources in both `tsdown` and `vitest` configs.
