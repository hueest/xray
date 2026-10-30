---
status: accepted
---

# Dev-only capture Diagnostics that never reach the persisted Plate

> Builds on [ADR 0008](./0008-framework-agnostic-core-thin-adapters.md) (capture is dev-only) and [ADR 0022](./0022-uniform-pass-pipeline.md) (in-browser Serialize posts `{ plate, diagnostics? }`). Leaves the on-disk plate shape and validator unchanged.

Capture omits content in several cases: unreadable cross-origin stylesheets, skipped pseudo-classes or pseudo-elements, unsupported CSS rules, non-visual tags, Bones dropped by Superset or Crop, and oversized subtrees. Without visibility into those omissions, diagnosing reduced Fidelity meant reading capture internals. Diagnostics surface these omissions in dev without letting a byte touch committed plate modules.

## Decision

### 1. Diagnostics are dev-only and never persisted

A `CaptureDiagnostic` (`{ code, message, count?, detail? }`) is internal and never appears in `StoredPlate`, `GatedPlate`, `parseStoredPlate`, or the production adapter. It travels on two transient channels only:

- `ViewIR.diagnostics` during in-browser capture and distillation.
- The sibling `diagnostics` field on the POST envelope `{ plate, diagnostics? }`, which the dev server logs and drops before writing `src/plates/<name>.ts`.

A committed plate module is byte-identical to a capture with zero diagnostics, and production builds include none of the diagnostics code.

### 2. Core returns data; callers render it

Capture and Serialize perform no console side effects. A `DiagnosticsCollector` threads through Measure, CSS extraction, and Distil passes, recording codes instead of swallowing failures silently. Callers choose how to surface the resulting list: the browser client logs a grouped `console.warn` and updates the HUD's per-plate warning badges, while the Vite server writes through `server.config.logger`.

### 3. Shared formatter and per-code aggregation

Browser console output and server logs share one message table and formatter so wording never drifts. Out-of-band failures reuse the same vocabulary (`too-large` for refused captures, `invalid-plate-file` for corrupt plate modules).

Records aggregate by code (at most one entry per code per capture): dropping 195 below-fold Bones yields one `dropped-cropped` record with `count: 195`. Diagnostics carry no DOM nodes, CSS bodies, or captured text, only the stable `code`, canonical `message`, aggregate `count`, and an optional short `detail` (plate name or node count from the first occurrence).

Codes: `unreadable-stylesheet`, `unreadable-import`, `skipped-dynamic-pseudo`, `skipped-pseudo-element`, `unsupported-rule`, `dropped-tag`, `dropped-subset`, `dropped-cropped`, `too-large`, and `invalid-plate-file`.

## Considered alternatives

- **Log directly inside the core:** rejected. Couples framework-neutral capture to `console` and prevents callers from routing to the Vite logger or HUD.
- **Separate browser and server warning strings:** rejected. Guaranteed to drift.
- **One warning per dropped node or skipped selector:** rejected as noisy; aggregate counts convey Fidelity impact in one line.
- **Persist diagnostics in the plate module:** rejected. Committed Plates must remain pure, dev-tool-agnostic artifacts.
- **Fail capture when diagnostics occur:** rejected. Omissions are expected and recoverable; reduced-Fidelity skeletons are still useful.

## Consequences

- Diagnostics live in an internal dev-only module with no public exports.
- Every silent degradation site in Measure, CSS extraction, Superset, and Crop reports a structured code surfaced in the browser console, server log, and HUD badges.
- `invalid-plate-file` reuses the same formatter for committed-plate validation warnings ([ADR 0023](./0023-capture-input-validation-and-plate-sanitization.md)).
