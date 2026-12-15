---
status: accepted
---

# Fixtures: dev-only render-input Record and Replay

Capturing a faithful Skeleton requires rendering the component in a representative state. Some states are hard to reach live (empty accounts, auth-walled views, flaky APIs), and live data drifts over time, silently altering captured Skeletons. Fixtures provide deterministic, reproducible capture inputs without recreating those states manually.

## Decision

A Fixture is dev-only stored render-input `data` (ADR 0014) for a `<Skeleton>`, saved alongside its Plate as typed TypeScript source in `src/plates/<name>.ts` (see ADRs 0031, 0033, and 0034 for typing, safe literal rendering, and single-module storage). Two dev-only actions operate on render-prop `data`:

- **Record** saves the component's current `data` prop as the Plate's Fixture.
- **Replay** substitutes the stored Fixture into the render prop in place of live `data` when `loading={false}`.

Replay is data substitution in front of the render prop, not a new capture trigger. Readiness (ADR 0002) remains the sole trigger: Replay changes what renders, and Capture runs on Readiness as usual.

Key properties:

- **One width-independent Fixture per Plate.** Input data does not depend on viewport width; only rendered structure does. Turning Replay on and running a Sweep (ADR 0010) deterministically produces a full multi-View Plate with no live backend state.
- **Safe controls and defaults.** Plugin config (`dev.fixtures`) sets a mutually exclusive boot mode, while the HUD holds per-tab authority. Omitting `dev.fixtures` starts in manual mode so live app data is never committed silently. Auto-record accepts `{ record: 'first-ready' | 'always' }`, and auto-replay accepts `{ replay: 'prefer' | 'missing-only' }`, where missing means nullish only (`null` or `undefined`): empty arrays and objects count as present so genuine empty states remain capturable.
- **Vocabulary (`glossary.md`).** Use Fixture, Record, and Replay for render inputs; reserve Capture strictly for Plates.

## Considered alternatives

- **Component-instance fixtures (`fixture={<Component />}`).** Rejected: couples fixtures to component instances instead of plain, editable data.
- **Embedding input data inside the Plate tree structure.** Rejected: mixes runtime render inputs into the structural Plate object instead of keeping the Fixture as an independent dev-only export.
- **A dedicated capture trigger for Replay.** Rejected: duplicates ADR 0002's single Readiness axis.

## Consequences

- Fixtures never enter production bundles.
- Live `data` registration uses a per-Plate instance stack returning a disposer so unmounted components never leave stale data behind; among mounted twins, the most recently registered instance supplies the live value (distinct from Capture's first-in-DOM writer rule in ADR 0006).
- Site participation (`registerSite`) is tracked independently from ready `data` so HUD Fixture controls remain mounted with an accurate disabled state while loading or in Light Box.
- The headless dev client boots by default in `vite dev` unless `dev: 'off'` disables dev client injection, so Fixtures and `window.__XRAY__` work even when the HUD is off.
- Scrubbing PII from recorded auth-walled data (or hand-authoring the Fixture) is a documented developer responsibility.
