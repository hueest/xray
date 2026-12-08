---
status: accepted
---

# One module per Plate: `<name>.ts` holds Plate and Fixture, read back via `import()`

> Amends [ADR 0001](./0001-plates-passed-by-reference.md) (on-disk artifact becomes a TypeScript module; `virtual:xray/plates/<name>` stays unchanged) and [ADR 0015](./0015-fixtures-dev-only-record-and-replay.md) (Fixture moves into the plate module and loads through Vite's module graph).

A Plate and its Fixture are two halves of one artifact: the captured structure and the recorded input that reproduces it. Splitting them across separate JSON and source files doubled read paths, watcher filters, and file count. One Plate belongs in one module.

## Decision

### 1. Committed TypeScript plate modules

Each Plate lives at `src/plates/<name>.ts`:

```ts
export const plate = {
  v: 2,
  name: 'news-feed',
  breakpoints: [390, 768, 1280],
  spans: [{ max: 390 }, { min: 390, max: 768 }, { min: 768, max: 1280 }, { min: 1280 }],
  tree: { kids: [/* ... */] },
  css: '/* ... */',
}

export const fixture = {
  items: [{ kind: 'news', id: 'item-1', at: new Date(1753305600000) }],
} as const
```

`plate` is a plain `StoredPlate` literal with no type annotation (avoiding extra type-checking overhead and version coupling). `fixture` is emitted only when recorded, carrying `as const` ([ADR 0031](./0031-typed-fixtures.md)). Consumers still import only `virtual:xray/plates/<name>`. Modules are import-free by contract ([ADR 0033](./0033-fixtures-as-typescript-source.md)); hand-added value imports fail on server read.

### 2. Virtual pipeline stays unchanged

The virtual plate module, per-plate CSS module, `BASE_CSS` deduplication, and build-time Bake read the same `StoredPlate` as before.

An imported Plate with no capture fails `vite build`. The loader distinguishes three cases, each with its own code and message: no module (`plate-missing`), a module exporting only `fixture` (`plate-fixture-only`), and a module whose `plate` fails validation, including a mismatched `PLATE_VERSION` (`plate-invalid`). Because a Stitch imports its child module, an uncaptured child fails the same way. In dev these cases resolve to `emptyPlate` and warn once per name, since capture comes next. A Plate captured as empty counts as captured and builds.

There is no plugin option to disable this check. A Plate that must ship before it can be captured opts out explicitly in its own module:

```ts
// src/plates/checkout.ts
export const plate = 'uncaptured'
```

With the opt-out, the build passes, `<Skeleton>` renders its `fallback`, and the HUD lists the Plate as not captured. A Stitch to it renders nothing in place because the `fallback` belongs to an unmounted `<Skeleton>`. The first Capture replaces the opt-out line and reports the Plate as new; Fixture Record preserves the opt-out line.

### 3. Server reads plate modules with `import()`

Node strips erasable TypeScript natively without flags on `engines: { node: "^22.18.0 || >=23.6.0" }` (`vite >= 7` already excludes older Node versions), and [ADR 0033](./0033-fixtures-as-typescript-source.md) guarantees erasable-only output. Every server read imports the file with a cache-busting query (`mtime` plus a per-file revision counter bumped on writes and watcher events, defeating Node's ESM cache even across same-millisecond writes), then validates `plate` through `parseStoredPlate` ([ADR 0023](./0023-capture-input-validation-and-plate-sanitization.md)). Executing committed plate modules is safe under ADR 0033's trust boundary.

### 4. Whole-file re-renders behind a per-file lock

Every write re-renders the whole canonical file rather than splicing regions. Capture imports the existing `fixture` value and re-serializes it alongside the new `plate`; Record imports the existing `plate` and writes both. A Capture whose Plate equals the one on disk as a value, and a Record whose rendered output equals the file, skip writing so the watcher stays quiet and a formatted module survives an unchanged Capture. A per-file lock serializes concurrent Capture and Record sequences so neither discards the other's half.

Record refuses to write when the module on disk fails to load or its `plate` fails validation, because writing without reading the Plate back would overwrite the file with only the Fixture. The server responds with 409 and logs a warning in the terminal. Capture still writes over a broken module because a fresh capture repairs it.

Because codegen owns the file, edited values survive round trips while manual formatting and comments last only until the next write. Generated files open with `/* eslint-disable */` so consumer lint rules (magic numbers, `new Date(...)`, inline `import()` types in `xray-env.gen.d.ts`) do not fight generated data, while TypeScript drift checking stays active.

### 5. Unified loading and invalidation

A dev-only `virtual:xray/fixtures` module imports `fixture` from every fixtured plate module and seeds live JS values (`Date`, `Map`, etc.) directly through Vite with no devalue decode. It self-accepts, and the watcher reloads it on changes so added, edited, or deleted Fixtures update Replay live without a page reload.

One directory watcher handles `<name>.ts` events (the dot rule ignores generated sidecars): it announces the Plate, invalidates the virtual plate and CSS modules, reloads `virtual:xray/fixtures`, and regenerates `xray-env.gen.d.ts` ([ADR 0032](./0032-plates-in-src-zero-config-types.md)). Nothing imports plate modules directly in production builds, so Fixtures never bundle.

## Considered alternatives

- **Import plate modules directly instead of virtual IDs:** rejected. Loses CSS pipeline deduplication, build-time lowering, and shared cross-app stores.
- **Parse TypeScript text server-side instead of `import()`:** rejected. Needs a full TS parser to tolerate formatting edits for no benefit over native type stripping.
- **Marker-delimited region splicing:** rejected. Fragile under reordering; full canonical rendering is simpler.
- **Separate JSON plate and source fixture files:** superseded by one unified module.

## Consequences

- Each Plate is one committed file, plus the single shared `src/plates/xray-env.gen.d.ts`.
- Plate literals sit in the TypeScript program (one linear `tsc` walk per Plate) and add zero bytes to production builds.
- Comments written manually inside plate modules do not survive re-capture or re-record.
