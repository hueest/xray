---
status: accepted
---

# One capture Session, one mode: Sweep amplifies recording, and record and Light Box are mutually exclusive

> Amends [ADR 0022](./0022-uniform-pass-pipeline.md) §2 (session buffers are shared by browse and Sweep captures) and [ADR 0010](./0010-capture-all-views-via-extension.md) (Sweep is no longer a separate write path). Keeps ADR 0022's generation guard and [ADR 0025](./0025-capture-performance.md)'s coalescing scheduler intact.

Running separate accumulate-and-write paths for manual browsing and Sweeps created two write moments, race guards between them, and a HUD that presented them as unrelated actions even though both produce the same Plate.

## Decision

### 1. One accumulate path

Browse captures (navigation, resize, interaction) and Sweep emulated-width passes feed the same name-keyed session buffers. Each View records its breakpoint seed from pre-Distil rules and runs Distil at capture time (Distil passes are strictly per-View). Buffers deduplicate by exact captured width (latest wins), and per-band folding runs once at Serialize.

Disk writes happen only when the Session stops (replace semantics: the recorded Views become the Plate) or when a per-plate record toggle turns off, which writes that Plate's slice immediately.

A Session runs Serialize once, at stop. Each capture adds its View to the buffer and updates the Session's width counts without previewing the Plate while recording. A live preview would pair the fresh tree with the committed CSS ([ADR 0026](./0026-two-artifact-css-via-vite-pipeline.md)), and serializing the whole buffer after every capture makes a Sweep quadratic in its widths. Blink follows the write and marks the captured element when the save changed the Plate on disk.

Each write returns a save report. The dev server compares the posted Plate against the on-disk module's exported `plate` as values, so a formatted module compares equal and stays untouched. The report records `new`, `changed`, or `unchanged`, plus any lost or gained bands derived from the two Plates' stored spans. The server prints the same summary (`nav: changed, lost ≥1280`), logging a warning when bands are lost. Replace-on-save stays and version control remains the review step; the report makes replacements visible immediately.

### 2. Sweep amplifies recording with full automation

Engaging record with a sweep-capable extension connected sweeps every derived width into the Session and, on success, ends the Session through the same stop and write path a manual stop uses. A failed Sweep never auto-writes: the Session stays active with the error surfaced so the user decides whether to retry or stop and save partial Views.

Without the extension, recording captures at the live viewport width while missing Coverage bands act as a resize checklist until the user stops the Session. Per-plate recording is symmetric: toggling it on with the extension runs a scoped Sweep and toggles itself off on completion; without the extension, it records until toggled off. To capture an interaction state under a Sweep, hold the interaction state before engaging record.

### 3. One action at a time, at one scope

The client mode machine is `idle | record(global | names) | lightbox(global | names)`. Because Light Box unmounts real content, nothing can capture while it is active. The client enforces this exclusivity directly: engaging either action while the other is active at any scope is a warned no-op. The agent calls ([ADR 0010](./0010-capture-all-views-via-extension.md)) drive the same machine and reject where it warns.

Global record absorbs an active per-name scope. Multi-plate per-name recording is manual-only; with the extension, per-plate recording runs a self-terminating one-shot scoped Sweep (one shared viewport, no mid-flight joins). The underlying sticky toggle stores preserve per-tab persistence, `?xray-*` URL seeds, and console commands.

### 4. The HUD is a projection

The client exposes read-only stores for mounted Sites, session state (Views per name, `writing`/`saved`/`failed` save status, last stop's save report, Sweep progress), per-plate Diagnostics, extension capabilities, Fixture status (`participates`, `recorded`, `replaying`), active mode, and boundary highlights. The HUD renders those stores and calls mode setters without owning capture state.

## Considered alternatives

- **Coordinate two separate paths inside the HUD:** rejected. Rules would live in UI code, bypassing console controls and unit tests without a DOM.
- **Merge newly captured bands with disk on stop:** rejected. Committed Plates are geometry-stripped, so re-projecting old Views would require server-side gate splicing. Replace semantics stay simple, with Sweep covering all bands by default.

## Consequences

- Views captured before a mid-Sweep failure stay in the session buffer, so stopping still writes them, and failed writes retain their buffer for retry on the next engage.
- Test harnesses must apply emulated widths before sending an emulate ACK, or same-width deduplication collapses the Sweep into one View.
- `reset` posts once widths are visited, while `captureAllViews` resolves only after every sink write confirms.
