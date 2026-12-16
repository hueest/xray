---
status: accepted
---

# A framework-agnostic core with thin per-framework adapters

Almost all of xray is framework-neutral: Capture, Measure, Distil, Serialize, breakpoints, Classify, CSS emission, `chunk.ts`, the Plate schema, the Vite plugin, the HUD, and the dev stores. Only the adapter layer (`react.tsx`, `react.dev.tsx`, and the internal renderer core `react.core.tsx`) touches React.

The architecture makes this boundary explicit: a public framework-neutral core at `@hueest/xray/core`, paired with thin per-framework adapters at `@hueest/xray/<framework>`. Content-addressed classes (ADR 0007) keep adapters minimal because rendering reduces to injecting pre-serialized HTML runs and mounting Stitches.

## The adapter contract

Each framework adapter exposes an idiomatic `<Skeleton>` implementing four responsibilities:

1. **Render a Plate's Chunks.** The core (`chunk.ts`) flattens the build-time tree to `Chunk[]` once at the ship boundary so adapters never walk a per-node tree on first paint. A Chunk is a stitch-free HTML `string` run, a Stitch (`{ r: name }`), a stitch-bearing element (`{ c: className, k: Chunk[] }`), or a Template (`{ t: html, n }`, ADR 0022). The adapter renders the root (`data-xr-root`, `.xr-root`, and `rootCls`), injects each HTML run inside a `display:contents` island, mounts referenced child Plates at Stitches, recurses into stitch-bearing elements, and repeats Template cells `n` times. For plugin-imported Plates, CSS rides Vite's CSS pipeline (ADR 0026); only the explicit-`css` runtime path injects an inline `<style>` on the outermost root.
2. **Resolve the live Plate.** Subscribe to dev stores (live Plate, Light Box, capture state) via the framework's reactivity primitive, exposing a server snapshot equal to the static prop Plate.
3. **Drive Capture.** On Readiness in dev, call `__XRAY__.internal.captured(name, rootEl, opts)` as a client-only effect and dispose on unmount.
4. **Enforce Readiness and timing.** Implement `loading` and opt-in `suspense` (ADR 0002), the controlled minimum hold (ADR 0016), and persistent hosts for Stitch Continuations (ADR 0020).

## SSR

Server rendering works by construction: base CSS ships as a built asset via `virtual:xray/base.css` (or inline on the explicit-`css` path), the server snapshot equals the static prop Plate so hydration matches, and Capture runs only in client effects.

## Considered alternatives

- **Per-framework cores.** Rejected: duplicates capture, distillation, serialization, and Vite integration across frameworks.
- **One universal web-component renderer.** Rejected: loses idiomatic props, Suspense integration, and clean SSR hydration when per-framework Chunk rendering is already trivial.
- **Shipping every framework adapter upfront.** Rejected as premature: new adapters can be added on demand against the small contract.

## Consequences

- `@hueest/xray/core` is a supported public surface under normal semver for demos, playgrounds, tests, and non-React integrations. Dev bootstrap modules (client, HUD) stay private under `@hueest/xray/internal/*`, and each adapter's renderer core (`react.core.tsx`) stays internal.
- Each framework adapter splits into a production entry (`@hueest/xray/<framework>`) and a dev entry (`@hueest/xray/<framework>/dev`). The `serve`-only Vite plugin aliases the prod entry to `/dev`; production builds fall through to the prod entry, keeping Light Box, Hot-swap, and capture code out of production bundles.
- Nothing framework-specific leaks into the core: `chunk.ts` emits plain `Chunk[]` data structures. Because Chunks are regenerated at build/load time and never persisted to disk, the Chunk format evolves independently of `PLATE_VERSION`.
