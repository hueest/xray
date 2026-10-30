---
status: accepted
---

# Capture performance: coalesce triggers and memoize style within one Measure

> Builds on [ADR 0022](./0022-uniform-pass-pipeline.md) §4–§5 (Measure is the sole DOM stage) and keeps [ADR 0005](./0005-css-extraction-copies-author-rules.md) and [ADR 0010](./0010-capture-all-views-via-extension.md) intact.

The capture hot path runs Settle, DOM walk, `getComputedStyle`, rule indexing, selector matching, Serialize, and POST. During a Sweep, that multiplies by mounted Sites times emulated widths, and mount, resize, and Sweep events can stack redundant work. Performance improves in two layers: avoiding duplicate captures first, then cutting repeated work inside a single capture.

## Decision

### 1. Coalesce duplicate triggers (one capture in flight per Site)

A trigger arriving while a Site is already settling does not start a parallel capture. The scheduler marks the Site dirty and retains the strongest force flag so an overlapping browse trigger cannot downgrade a forced Sweep capture. When the in-flight capture finishes, a drain loop runs at most one follow-up against the latest DOM and viewport state until quiescent.

The loop clears its in-flight flag and checks dirty state in the same synchronous turn with no `await` in between, eliminating the microtask gap where a follow-up could be dropped. The returned promise settles only when the Site is quiescent, preserving Sweep backpressure.

### 2. A generation token guards against stale writes

A `captureGeneration` counter increments on any event that invalidates in-flight work: an emulated-width change during a Sweep, Site disposal, or client uninstall. Each capture snapshots the token before Settle, measures into a fresh local 1-View `PlateIR`, and re-checks the token before committing. If the token advanced, the View is discarded rather than spliced into the session buffer, preventing one width's geometry from landing under another width's Gate.

### 3. Memoize computed style within one synchronous Measure only

A per-capture `StyleCache` (`WeakMap<Element, CSSStyleDeclaration>`) is created at the start of Measure and shared by the walk, ancestor-climbing helpers (background contrast, base font size, inline flow), and CSS rule resolution, eliminating duplicate `getComputedStyle` calls. The cache is dropped when Measure returns.

Because `CSSStyleDeclaration` is a live view that goes stale on any layout change, caching it across captures is forbidden. This complements [ADR 0022](./0022-uniform-pass-pipeline.md) §5: passes never touch live styles (they read frozen `LiteStyleDeclaration` snapshots), and Measure reads each element's live style at most once.

### 4. Split the rule index from per-capture match state

CSS extraction flattens author stylesheets into a bucketed `RuleIndex` (keyed by id, class, tag, and universal) holding only DOM-independent rule metadata (`CSSStyleRule` reference, conditions, layer, specificity, source order). Per-capture match results (matched node ids, lazily resolved declarations, and the style reader) live in a separate per-capture map keyed by selector identity, never written onto the index itself.

### 5. Cache conservatively

Although the index split prepares for cross-Site caching during a Sweep, the index is still rebuilt per capture. Caching across captures requires sound invalidation across `<style>`/`<link>` mutations, adopted stylesheets, and Vite CSS HMR `insertRule()` updates (which trigger no DOM mutation). Until invalidation is provably sound, rebuilding avoids silent style-misattribution bugs.

## Considered alternatives

- **Optimize inside capture before coalescing triggers:** rejected. Avoiding redundant Settle and Measure passes saves more than micro-optimizing them.
- **Splice into the session buffer and roll back stale Views:** rejected. Capturing into a local 1-View IR and gating the splice on `captureGeneration` is simpler and cannot corrupt the bundle.
- **Cache `CSSStyleDeclaration` across captures:** rejected. Live style objects silently stale across layout changes.
- **Ship the cross-Site rule-index cache immediately:** deferred until stylesheet invalidation covers CSS HMR and adopted sheets.
- **Bump `captureGeneration` on normal viewport resizes:** rejected. Stacked resizes coalesce cleanly to the latest width; the token is reserved for emulated width switches, disposal, and uninstall.

## Consequences

- Each Site runs at most one capture at a time, draining overlapping triggers cleanly while preserving Sweep backpressure.
- Stale in-flight captures after emulated width switches or unmounts are discarded cleanly without polluting session buffers.
- Measure reads each element's computed style at most once per capture without risking stale live views.
- Rule extraction produces identical output while separating immutable selector metadata from per-capture matches, leaving cross-Site index caching cleanly gated on invalidation.
