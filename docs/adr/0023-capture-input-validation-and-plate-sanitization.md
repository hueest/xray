---
status: accepted
---

# The capture boundary and committed Plates are both untrusted

> Builds on [ADR 0008](./0008-framework-agnostic-core-thin-adapters.md) (validation is Node-only, never in a browser bundle) and [ADR 0022](./0022-uniform-pass-pipeline.md) (browser Serialize posts one finished `StoredPlate`). Preserves [ADR 0006](./0006-nested-skeletons-stitch-by-reference.md) Stitch isolation.

The dev `/__xray` endpoint is local, unauthenticated, and writes files into the workspace. Neither input to the render path can be trusted: a POST body (any local process can hit the endpoint) or the `plate` value exported by a committed plate module in `src/plates/<name>.ts` (hand-edited or arriving via git). The sharpest risk is malformed CSS landing inside a `<style>` tag, where `</style` breaks out into live HTML. Accept only the shape xray produces, and make invalid Plates degrade safely.

## Decision

### 1. The endpoint accepts only a finished `StoredPlate`

The dev client serializes the Plate in the browser ([ADR 0022](./0022-uniform-pass-pipeline.md)) and posts `{ plate, diagnostics? }`. `parseStoredPlate` validates the structure: `v` pinned to `PLATE_VERSION`, `name` passing `isValidPlateName`, finite non-negative `breakpoints`, the classified `tree`, and the `css` string. Because a node's `cls` is written directly into a `class` attribute, it must contain only word-character and hyphen tokens separated by single spaces. The sibling `diagnostics` array is logged server-side and discarded before disk.

Validation pairs valibot schemas for structure with custom predicates (via `v.check`) for security boundaries that schemas cannot express (`treeWithinLimits`, `isValidPlateCss`). `parseStoredPlate` returns the typed plate or `null` on failure.

### 2. Front-door caps and same-origin write checks

Before buffering a body, the handler rejects non-`POST` (405), non-`application/json` (415), and `content-length` above `MAX_BODY_BYTES` (413). Streamed bytes are also counted and aborted if they exceed the cap, defeating missing or forged `content-length` headers. A validated plate exceeding `MAX_PLATE_BYTES` is refused (413), signaling a `<Skeleton>` placed too high in the tree. Structural ceilings (`MAX_TREE_NODES`, `MAX_TREE_DEPTH`, `MAX_BREAKPOINTS`, `MAX_TEMPLATE_COUNT`) block memory exhaustion and unbounded template expansion.

Because both write paths (Plate Capture and Fixture Record) write into `src/plates/`, browser POSTs must be same-origin: `Origin` host and port must match the request `Host`. Requests with no `Origin` header are allowed for local CLI tooling, while `Origin: null` is rejected. Mismatches receive a generic 403 without echoing input. GET routes emit no CORS headers.

### 3. CSS raw-text safety is belt and braces

Two independent layers prevent a Plate's CSS from terminating `<style>`:

- **Validate-time (`isValidPlateCss`):** rejects any CSS blob containing `</style`, `<!--`, `-->`, `<![CDATA[`, or NUL. Because finished CSS legitimately contains braces, newlines, and Media Queries Level 4 `<`/`>` range syntax, this guards the whole blob rather than individual declarations.
- **Render-time (`escapeStyleText`):** lives in a dependency-free module so valibot never enters render bundles. Splices an empty CSS comment (`/**/`) into those terminators wherever CSS is interpolated into raw HTML strings (`renderPlateHtml` and `dangerouslySetInnerHTML`).

### 4. Corrupt committed plate modules fail builds and never render

Reads from `src/plates/<name>.ts` run the same `parseStoredPlate` check as POSTs. A present module that fails to load or validate (syntax error, wrong shape, version mismatch, or injected terminator) never reaches render. In dev it resolves to an empty Plate and the loader warns (`plate-invalid`), while a save over it warns through the diagnostics formatter (`invalid-plate-file`). A build that imports it fails, the same as a missing Plate ([ADR 0034](./0034-plate-modules.md)), so production never ships a blank loading state. Messages name only the file; no payload, CSS, or parser error is echoed to disk or clients.

A rejected POST logs its reason in server output only through Vite's logger: the path of the first failing field and what the schema expected (`tree.kids.0.cls: expected /^[\w-]+…$/`), never the payload value. Faults outside validation (invalid JSON or an unserializable Fixture) log their message stripped of control characters and truncated to 200 characters.

### 5. Validators stay private and Node-only

`parseStoredPlate` and its valibot schemas are private and imported only by the Node-side Vite plugin, keeping valibot out of all browser chunks ([ADR 0008](./0008-framework-agnostic-core-thin-adapters.md)). The capture-time layout property allowlist runs in browser-side CSS extraction.

### 6. Plate module source is trusted, its exported value is not

The loader imports `<name>.ts` to read it, executing the module like `vite.config.ts`. Anything that can write that file can already run code in the dev server and build, so the module source is trusted. The exported `plate` value is still passed through `parseStoredPlate` because it can be stale, hand-edited, or corrupt. The endpoint writes request payloads into modules as data literals, never as raw source text.

## Considered alternatives

- **Validate POST only and trust committed plate modules:** rejected. Committed files are hand-editable and arrive via git.
- **Per-declaration allowlist on POST payloads:** superseded by [ADR 0022](./0022-uniform-pass-pipeline.md), since the wire format is finished CSS; the allowlist lives in browser capture.
- **Auth header or nonce on `/__xray`:** deferred. Same-origin checks cover drive-by browser writes without extra local setup.
- **Render-time escaping only:** rejected. Validate-time checks catch corrupt files at load time and surface a warning.

## Consequences

- `/__xray` enforces method, content-type, declared/streamed size caps, same-origin writes, and generic error responses (400, 403, 413, 405, 415) that never echo untrusted input.
- Malformed or hostile Plates (posted or committed) are rejected with a file-named message and cannot break out of `<style>`.
- Valibot stays out of all browser bundles; `escapeStyleText` stays standalone and dependency-free.
