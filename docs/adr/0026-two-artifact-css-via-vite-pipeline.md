---
status: accepted
---

# A Plate is the tree artifact only; its CSS travels through Vite's CSS pipeline

> Refines [ADR 0003](./0003-self-contained-plates.md): a self-contained capture produces two artifacts (a tree-only `Plate` and its scoped CSS string) rather than one CSS-carrying object. Keeps [ADR 0005](./0005-css-extraction-copies-author-rules.md) and [ADR 0008](./0008-framework-agnostic-core-thin-adapters.md) intact.

Embedding `BASE_CSS` and plate rules inside Plate objects forced adapters to inject `<style>` tags at mount, keeping CSS inside JS chunks where it parsed as JavaScript, bypassed Vite's CSS pipeline, and could not cache independently of code. Carrying CSS on runtime Plate objects also let dev-store updates accidentally revert mounted Skeletons to inline `<style>` rendering.

## Decision

### 1. Two artifacts through every seam

`Plate` is the versioned, named tree only, with no `css` field. Capture-side producer shapes (`GatedPlate`, `StoredPlate`) and committed plate modules (`src/plates/<name>.ts`) still hold both `tree` and `css`, while `serializePlate` lowers to a tree-only `Plate`.

The public core API returns and accepts both parts separately: `captureElement(roots, options)` returns `{ plate, css }`, `renderPlateHtml(plate, css)` takes both, and `BASE_CSS` plus `composeCss(css)` are exported for non-Vite consumers. The `xray:plate` WebSocket announce and dev live store carry trees only by construction, making CSS-carrying Plates structurally impossible.

### 2. Virtual plate modules import real `.css` virtual modules

The Vite plugin emits:

```js
import 'virtual:xray/base.css'
import 'virtual:xray/plates/<name>.css'
export default {/* tree-only plate */}
export const css = '<scoped plate css>'
```

Both CSS virtual IDs intentionally omit the `\0` prefix so Vite's internal CSS plugins route them through the CSS pipeline. `base.css` serves `BASE_CSS`; the plate `.css` module serves the plate module's CSS from disk. Production adapters import only the default export so `export const css` tree-shakes out, while dev tooling can still import `{ css }` as data.

### 3. `BASE_CSS` deduplicates by JS module identity

Every plate module JS-imports `virtual:xray/base.css` before its own `.css` module. Source order guarantees plate rules beat base rules at equal specificity, and Vite deduplicates `base.css` by module ID: one `<style>` in dev, one copy across built CSS assets, and automatic sharing across Stitches. CSS `@import` was rejected because `postcss-import` inlines `BASE_CSS` into every plate asset.

### 4. Runtime-captured Plates style via an explicit `css` prop

Adapters import neither `BASE_CSS` nor plate CSS. The only inline `<style>` path is `<Skeleton css={composeCss(css)}>` for runtime-captured Plates (via core), injected on the outermost root and guarded by `escapeStyleText`. Plugin-imported Plates omit the prop and rely entirely on the CSS pipeline.

### 5. Dev invalidation splits CSS reload from JS invalidation

When a plate module changes on disk (capture POST, edit, or git checkout), the watcher invalidates both virtual modules with different policies:

- The `.css` module is invalidated and reloaded via CSS HMR, updating styles live without remounting components.
- The JS tree module is invalidated only (never reloaded live), avoiding boundary remounts that would re-trigger capture while ensuring the next page reload reads updated class names from disk.

Invalidating only CSS would pair fresh rules with stale cached class names in the tree transform after a capture round without source edits.

### 6. Tree-shakeable exported constants

Exported constants such as `BASE_CSS` must use plain template literals with no method calls (such as `.trim()`), so bundlers treat them as pure and tree-shake them when unused.

## Considered alternatives

- **Keep `css` on `Plate` behind an external flag:** rejected. Leaves adapters branching on CSS presence and keeps the inline-CSS regression reachable.
- **CSS `@import` for `BASE_CSS`:** rejected due to per-asset duplication.
- **`@layer` for cascade ordering:** not adopted; scoped `xr-` class names already avoid accidental collisions with app rules.

## Consequences

- `BASE_CSS` and plate rules leave JS chunks, emit `@keyframes xr-pulse` once, preload cleanly with lazy route chunks, and keep stable CSS content hashes across JS-only deploys.
- Dual SSR/client builds must resolve both virtual CSS IDs identically in both passes; `cssCodeSplit: false` collapses extracted CSS into one stylesheet without affecting correctness.
- No mid-Session preview: the live store and the page's `.css` module both update at stop, so a tree never renders with another capture's CSS. Any Skeleton on screen while a Session records keeps the committed Plate until the write lands ([ADR 0027](./0027-one-session-one-mode.md) §1).
- A runtime-captured Plate sharing a name with a plugin Plate under active dev capture applies its static `css` prop to the store's tree (unsupported edge case).
- CSS payload optimizations evaluate extracted `.css` assets rather than JS strings (under which atomic CSS factoring was rejected; [ADR 0007](./0007-content-addressed-style-classes.md)).
