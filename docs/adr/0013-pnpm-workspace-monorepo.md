---
status: accepted
---

# A pnpm-workspace monorepo: packages, apps, and libs

xray spans more than one npm package: it includes the core library (`@hueest/xray`), the dev Chrome extension (ADR 0010, with its own MV3 build toolchain), and the docs and examples website. The repository uses a pnpm-workspace monorepo split into three directories with distinct distribution rules:

- **`packages/`** holds packages published to npm (`@hueest/xray`). Build outputs must be self-contained.
- **`apps/`** holds deployed or packaged applications that are never published to npm (the website and Chrome extension). Apps may depend on `packages/*` and `libs/*` via `workspace:`.
- **`libs/`** holds internal shared code (`workspace:` only, never published standalone), such as protocol constants shared between the dev client and the extension.

## The bundling rule

Published packages under `packages/*` must never retain a `workspace:` dependency on `libs/*` in their published manifest, because `workspace:` does not resolve for npm consumers. Any code from `libs/*` used by a published package must be bundled into its `dist` output at build time. `apps/*` have no such restriction.

## Scope boundary

Framework adapters remain subpath exports of `@hueest/xray` (`@hueest/xray/react`, etc., ADR 0008), not separate packages. The monorepo separates genuinely distinct build targets (library, extension, website), not framework adapters.

## Considered alternatives

- **Single package.** Rejected: the MV3 extension (service worker, content script, manifest) is a separate build target that does not belong inside `@hueest/xray`'s library build.
- **Separate repository for the extension.** Rejected: keeping the extension, website, and library in one workspace keeps shared protocol types in sync and lets the website link `@hueest/xray` directly.
- **Separate packages per framework adapter.** Rejected: subpath exports are simpler to version and publish.

## Consequences

- `@hueest/xray` lives in `packages/xray/` with its own build, test, and lint configuration, sharing a single root `pnpm-lock.yaml` and root workspace scripts (`pnpm -r`).
- Internal shared modules live in `libs/` and are inlined into `packages/xray/dist` whenever consumed by the published library.
