---
status: accepted
---

# Typed Fixtures: recorded types ride the Plate import and fail compile on drift

> Amends [ADR 0015](./0015-fixtures-dev-only-record-and-replay.md): `Plate` gains a phantom type parameter defaulted to `unknown`, keeping existing uses unchanged.

A committed Fixture can drift from a component's `data` type, leaving Replay feeding the render prop an outdated value. Carrying the recorded Fixture type on the Plate import lets the consumer's TypeScript compiler flag drift directly at `<Skeleton>`, in CI or the editor, without xray running.

## Decision

### 1. The type travels as `Plate<F>`

`Plate<F = unknown>` adds an optional, never-populated `'~fixture'` property as its structural type anchor. Using a tilde string key rather than a `unique symbol` avoids mismatches when declaration bundlers emit separate symbol declarations per entry point, and avoids TypeScript erasing an unused type parameter. Defaulting `F` to `unknown` keeps `Plate<F>` assignable to bare `Plate`.

`F` resolves live to `typeof import('./<name>').fixture` from the plate module ([ADR 0034](./0034-plate-modules.md)), wired to `virtual:xray/plates/<name>` by the generated env file ([ADR 0032](./0032-plates-in-src-zero-config-types.md)).

### 2. Check on the `plate` prop, recorded-extends-consumer

`SkeletonProps<T, F>` intersects `plate` with a conditional type: `unknown` when compatible, or a branded `FixtureOutOfDate<F, T>` when drifted, whose field names tell the developer to re-record.

- **Checked on `plate`, not `data`:** `T` is inferred from `data`; placing the check on `plate` avoids circular inference and unreadable errors.
- **Direction is recorded-extends-consumer:** Replay passes the recorded Fixture to the render prop, so `F` must satisfy `T` (narrower recordings pass).
- **Unchecked gates:** skips checking when `F` is `unknown` or `any` (no Fixture, or a cyclic Fixture typed `as any`), or when `T` is `undefined` (no `data` prop). Accepted gap: an explicit `data={undefined}` types identically to an omitted prop and is unchecked.

### 3. `as const` plus `Recorded<F>` make bare `extends` the whole check

Without `as const`, TypeScript widens literals (`'news'` becomes `string`), causing fresh recordings to fail against discriminated unions. With `as const`, literals satisfy both widened primitives and literal unions, tuples check per element, and retired enum values are caught.

`Recorded<F>` transforms the recorded type before checking `[Recorded<F>] extends [T]`:

- Strips `readonly` deeply so readonly tuples extend mutable `T[]`, while passing built-ins (`Date`, `Map`, `Set`, `RegExp`) through untouched.
- Projects recorded `null` to `never`. APIs often emit `null` where consumer types declare either `?: string` or `string | null`, and a sample cannot tell which spelling the target uses; `never` satisfies both.

Two trade-offs are accepted: `undefined`-valued keys are omitted at Record time ([ADR 0033](./0033-fixtures-as-typescript-source.md)), and a recorded `null` passes even against a required non-nullable field (preserving `null` would falsely flag optional fields on fresh recordings).

## Considered alternatives

- **Generate type definitions at Record time:** rejected. Needs widening and union-merging heuristics and duplicates what `typeof` an `as const` value already expresses.
- **Third-party value-to-type generators (`quicktype-core`, `json-to-ts`):** rejected for dependency weight or lossy union handling.
- **Custom pairwise `Satisfies<F, T>` or target-aware `RecordedAgainst<F, T>` comparators:** rejected. Re-implementing recursive assignability across unions, tuples, optionals, and built-ins creates a larger soundness surface than bare `extends`.
- **Removing the `T`-is-`undefined` gate:** rejected. `root="manual"` sites validly use a render prop with no `data` prop and would otherwise error on fresh recordings.

## Consequences

- Fixture drift surfaces during normal type checking and CI with no runtime needed; re-recording updates the inferred type automatically.
- Cyclic Fixtures type as `any` and remain unchecked.
- Plumbing stays minimal (`Recorded`, `FixtureCheck`, `FixtureOutOfDate`), covered by `react.types.test.tsx` and the zero-config `tsc` test ([ADR 0032](./0032-plates-in-src-zero-config-types.md)).
