---
status: accepted
---

# Render-prop `<Skeleton>`: typed data and a manual capture root

By default, `<Skeleton>` accepts plain children gated by `loading` (ADR 0002) and wraps them in a `display:contents` boundary element so parent captures know where to place a Stitch (ADR 0006). Two advanced cases need xray to pass values back into the consumer's render: observing the `data` that produced the captured DOM for Fixtures (ADR 0015), and letting layout-sensitive components own their capture root without an extra wrapper element.

## Decision

Support an additive render-prop children form, `({ data, ref }) => ReactNode`, alongside plain children (which stays the default path). It unlocks a typed `data` prop and a `root: 'auto' | 'manual'` option:

- **`data` passes through as `T` verbatim.** xray neither widens nor narrows the type. Forcing `NonNullable<T>` would be unsound in production (where no Fixture exists) and would erase valid `loading={false}, data={null}` error states. Consumers who narrow `data` before passing it get non-null types automatically.
- **The render prop always runs when `loading={false}`**, including when `data` is nullish. `loading` remains the sole Readiness axis (ADR 0002); data presence is never folded into Readiness.
- **`root="manual"` attaches the Stitch marker via `ref`.** The callback `ref` imperatively sets `data-xr-boundary="<name>"` on the consumer's own element and registers it as the capture root with no wrapper. Parent captures read the same attribute (`data-xr-boundary` or `data-xr-root`), so manual and auto roots behave identically. In production, `ref` is a no-op and SSR renders only the consumer's element. `root="manual"` requires render-prop children so the `ref` can be delivered.
- **Loud dev assertion.** Under `root="manual"`, if no element carries `data-xr-boundary` after mount, xray logs `console.error`. A forgotten `ref` would cause a parent capture to walk into the child and corrupt Stitch isolation (ADR 0006).

## Considered alternatives

- **Plain children closing over `data`.** Rejected: xray cannot observe `data` for Fixtures and has no seam to deliver a manual `ref`.
- **Narrowing `data` to `NonNullable<T>`.** Rejected: unsound in production and breaks error-state rendering.
- **`as` or `asChild` root composition.** Rejected: introduces extra composition machinery when a callback `ref` writing the existing boundary attribute reuses ADR 0006 directly.

## Consequences

- Plain children remain unchanged for standard call sites; render props unlock Fixtures (ADR 0015) and wrapper-free manual roots.
- Per the dev/prod split (ADR 0008), production builds invoke the render prop but ship none of the `ref` or boundary-capture logic.
