---
title: Fixtures
description: Record component input data once and replay it for deterministic captures.
---

A Capture reflects whatever data happened to load. Rare states (admin views, populated carts, flaky feeds) are hard to reach live, and normal data drifts over time. A **Fixture** solves this: Record a `<Skeleton>` component's render-input `data` once, then Replay it so captures render that exact state.

Fixtures live inside the Plate module (`src/plates/<name>.ts`) alongside the Plate structure:

```ts
export const plate = {
  // ...captured Plate structure...
}

export const fixture = {
  items: [{ kind: 'news', id: 'item-1', postedAt: new Date(1753305600000) }],
} as const
```

Record writes or updates the `fixture` export while keeping the `plate` export intact. If the file does not load as a Plate, Record leaves it unchanged and logs a warning in the terminal; fix the file or capture the Plate again first. Values serialize as real TypeScript source (native `Date`, `Map`, and `Set` constructors), and Replay imports them to feed your render prop instead of live data. Capture still waits for the component to become ready (`loading={false}` or Suspense resolving); Replay changes only the input data. Hand-editing the file hot-reloads directly into an active Replay.

## Use the render-prop form

Pass `data` and a children function so `<Skeleton>` knows which input to record and substitute:

```tsx
<Skeleton plate={plate} loading={isLoading} data={products}>
  {({ data }) => <SimilarProductsCarousel products={data} />}
</Skeleton>
```

`Map`, `Set`, `Date`, `BigInt`, and cyclic values are supported. Unserializable values (functions, class instances, promises, DOM nodes) fail loudly.

## Configure Fixtures

```ts
import { xrayVitePlugin } from '@hueest/xray'

export default defineConfig({
  plugins: [
    xrayVitePlugin({
      dev: {
        hud: true,
        fixtures: { replay: 'missing-only' },
      },
    }),
  ],
})
```

Record and Replay boot modes are mutually exclusive under `dev.fixtures`. Omit `fixtures` to stay in manual mode: Fixtures record only when you click the HUD's `◆` button and never replay on boot.

Set `record` to write Fixtures automatically:

- `'first-ready'`: Records once on the first ready render when no Fixture exists yet.
- `'always'`: Re-records on every ready render.

Set `replay` to substitute committed Fixtures for live `data` on boot:

- `'prefer'`: Always uses the Fixture when one exists.
- `'missing-only'`: Uses the Fixture only when live `data` is `null` or `undefined`. Empty arrays and objects count as present so empty states remain capturable.

In the HUD, each mounted render-prop `<Skeleton>` shows a `◆` button beside its record and Light Box controls: hollow `◇` means no Fixture exists, filled `◆` means one is recorded (press to re-record), and a dimmed button means no live data is currently in scope (loading or under Light Box). The fixtures footer adds **record all** beside the replay toggle. Plates with a Fixture but no mounted render-prop site display a passive `◆` badge.

## Typed Fixtures

The dev server generates `src/plates/xray-env.gen.d.ts`, deriving each Fixture's type from its Plate module. TypeScript reports a `FixtureOutOfDate` error on any `<Skeleton>` whose `data` type no longer matches its committed Fixture (such as a new required field, renamed key, or removed union member), even when xray is not running. Re-record the Fixture to resolve the error.

Commit `xray-env.gen.d.ts` beside your Plate modules. Because the default `src/plates` directory sits inside standard `include: ["src"]` setups, no `tsconfig.json` changes are needed. If you use a `files`-only `tsconfig.json` or a custom Vite `root`, add the plates directory to `include`. Set `noTypes: true` in `xrayVitePlugin` to stop xray from writing or updating the type file.

Keep two codegen details in mind:

- Every write re-renders the full module, so value edits survive while hand-written comments and custom formatting last only until the next write.
- Keep `as const` on the `fixture` export so literal types validate against discriminated unions. Cyclic data falls back to an untyped form that skips type checking.

## Notes

- **Dev-only:** Production builds never import `fixture` exports or ship Record/Replay code.
- **Git-tracked and reviewable:** Commit Plate modules for reproducible captures, or hand-author a `fixture` export for awkward states. Because the module executes in dev, review changes in pull requests and scrub sensitive data from authenticated views before committing.
- **One Fixture per Plate:** Replay the same recorded data at each viewport width to capture every View without a live backend.
