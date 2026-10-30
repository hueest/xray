---
status: accepted
---

# Fixture values render as TypeScript source: the server writes text from structure and never revives

> Amends [ADR 0015](./0015-fixtures-dev-only-record-and-replay.md): on-disk Fixtures become TypeScript source so the value defines the type ([ADR 0031](./0031-typed-fixtures.md)), and the server's no-revival invariant becomes rendering text from parsed structure without instantiating values.

A recorded Fixture is committed, dev-executed TypeScript source. That requires a strict boundary: a page script may choose every value inside the file, never a byte of its syntax. Otherwise Record becomes an arbitrary code-write primitive into the developer's workspace.

## Decision

### 1. Record posts structure; the server renders literals

The Record POST body is `{ name, data }`, where `data` is devalue's flattened JSON payload. The server parses it as plain JSON structure and renders TypeScript value literals: strings go through `JSON.stringify`, object keys are identifier-checked or quoted, and devalue markers become constructor text (`new Date(...)`, `new Map([...])`, `123n`). Nothing is instantiated or revived on the server. The rendered expression ends with `as const`, making bare `extends` sound in the drift check ([ADR 0031](./0031-typed-fixtures.md) §3).

### 2. Rendering rules

- **Deterministic formatting:** inline while short, one member per line past a width cap, keeping git diffs focused on value changes without requiring a formatter.
- **`undefined` keys omitted:** a runtime sample cannot distinguish an omitted optional key from an explicit `undefined` under `exactOptionalPropertyTypes`. Array holes render as `undefined`.
- **Cycles and shared references:** cyclic graphs have no literal form and fall back to hoisted shells typed `as any` (the drift check's unchecked marker); non-cyclic shared references inline as value-equal duplicates.
- **Safety refusals:** own `__proto__` keys are rejected so a crafted POST cannot inject prototype-mutating syntax. Unsupported exotic types (typed arrays, `ArrayBuffer`, `Temporal`, very-sparse arrays) throw and answer 400 with the reason without writing to disk.
- **Erasable syntax only:** output uses only value literals and `as const`, allowing Node to execute the committed module via built-in type stripping ([ADR 0034](./0034-plate-modules.md) §3).

### 3. Client gates recordability

The browser client runs `devalue.stringify` on live `data`, failing loudly on functions, DOM nodes, promises, and class instances before sending a POST. Server-side refusals guard against crafted payloads and unsupported devalue types.

### 4. Security invariant

Rendering text from parsed JSON structure ensures page scripts control data, never code. Every byte of module syntax comes from xray's renderer or the repository's developers, placing committed plate modules in the same trust class as `vite.config.ts` so the dev server can safely execute them via `import()` ([ADR 0034](./0034-plate-modules.md) §3).

## Considered alternatives

- **Client renders TypeScript text and posts it verbatim:** rejected. Lets any page script write arbitrary code into committed dev-executed files.
- **Store raw devalue strings on disk:** rejected. Produces opaque single-line diffs, prevents hand editing, and requires runtime decoding.
- **Store JSON values and generate separate types:** rejected. Duplicates values and requires fragile type-inference policies ([ADR 0031](./0031-typed-fixtures.md)).

## Consequences

- Hand-authored edge-state Fixtures are plain TypeScript source and hot-reload into Replay ([ADR 0034](./0034-plate-modules.md) §5).
- `plate-source.ts` is covered by an evaluated round-trip test verifying rendered modules revive identically to `devalue.parse`.
- Data recorded from auth-walled views becomes committed source and must be scrubbed before committing.
