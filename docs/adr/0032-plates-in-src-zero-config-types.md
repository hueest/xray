---
status: accepted
---

# Plates live in `src/plates`, and one generated env file makes typing zero-config

> Amends [ADR 0001](./0001-plates-passed-by-reference.md): the default `platesDir` moves from `plates/` to `src/plates/`.

Typed Fixtures ([ADR 0031](./0031-typed-fixtures.md)) only work when TypeScript includes both the plate modules and the `virtual:xray/plates/*` declarations. Requiring users to edit `tsconfig.json` creates setup friction and a common trap: adding `"types": ["@hueest/xray/virtual"]` to a template that ships `"types": ["vite/client"]` drops `vite/client` typings and silently untypes `import.meta.env` and asset imports.

## Decision

### 1. `platesDir` defaults to `src/plates`

Standard Vite TypeScript templates configure `include: ["src"]`, so files written under `src/plates/` enter the program automatically. Placing plates under `src/` also signals that they are committed source artifacts rather than gitignored build output. `platesDir` remains configurable relative to the Vite root; setups whose Vite `root` differs from the package directory configure `platesDir` and add one `include` entry.

### 2. One generated `xray-env.gen.d.ts` carries all declarations

`<platesDir>/xray-env.gen.d.ts` is owned by codegen and starts with `/// <reference types="@hueest/xray/virtual" />`, followed by one module block per fixture-bearing Plate:

```ts
declare module 'virtual:xray/plates/news-feed' {
  import type { Plate } from '@hueest/xray'
  const plate: Plate<typeof import('./news-feed').fixture>
  export default plate
}
```

Triple-slash reference directives resolve regardless of `tsconfig.json`'s `types` allowlist (matching Vite's own `src/vite-env.d.ts`), wiring the wildcard with zero config edits. Specific module blocks override the wildcard for fixtured Plates, letting `tsc` derive `F` live relative to the same directory. The file regenerates on dev-server start and plate-module watcher events, skipping writes when content is unchanged. `noTypes: true` disables generation completely.

### 3. Ambient script constraints

Three TypeScript rules pin this exact shape:

- A top-level `import` turns the file into a module, converting `declare module` blocks into augmentations that cannot override the wildcard default export.
- Augmenting a specifier resolved through a wildcard does not merge per specifier.
- Inside an ambient module block, TS2439 forbids relative `import` statements. Inline `typeof import('./<name>')` is the only valid syntax, so the file includes a file-level lint disable to satisfy rules like `consistent-type-imports`.

### 4. Dot rule prevents name collisions

Plate names forbid dots (`isValidPlateName`), so `xray-env.gen.d.ts` can never collide with a plate file and can never trigger TypeScript's output-file heuristic (which ignores `<x>.d.ts` beside `<x>.ts`).

## Considered alternatives

- **Keep root `plates/` with `tsconfig.json` setup steps:** rejected. Drift checking starts disabled and invites breaking `vite/client` typings.
- **Hidden `.xray/` directory:** rejected. Fits gitignored caches, not committed source files.
- **One `.d.ts` stub per fixtured Plate:** rejected. Adds N extra files and suffix-naming friction to avoid the output-file heuristic.
- **Special-case reserving `xray-env.gen` in `isValidPlateName`:** rejected. The existing dot rule already guarantees it.

## Consequences

- Standard Vite TypeScript apps need zero `tsconfig.json` edits, verified by the zero-config `tsc` end-to-end test.
- Two branches recording different Fixtures merge in `xray-env.gen.d.ts` as a simple union of module blocks.
- Linters that forbid triple-slash references must ignore `xray-env.gen.d.ts` (same as `vite-env.d.ts`).
- Multiple Vite apps sharing one `platesDir` point each app at that directory and add one `include` entry.
