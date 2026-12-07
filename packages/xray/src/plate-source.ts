import type { StoredPlate } from './plate.ts'

// devalue flattened-form sentinels (ADR 0015 / ADR 0034).
const UNDEFINED = -1
const HOLE = -2
const NAN = -3
const POSITIVE_INFINITY = -4
const NEGATIVE_INFINITY = -5
const NEGATIVE_ZERO = -6
const SPARSE = -7

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

// Reject `__proto__` so page data cannot emit prototype-mutating object syntax.
function guardKey(key: string): string {
  if (key === '__proto__') throw new Error('unsupported fixture object key: __proto__')
  return key
}

function keyLiteral(key: string): string {
  return IDENTIFIER.test(guardKey(key)) ? key : JSON.stringify(key)
}
const INLINE_CAP = 72

function indentLines(text: string): string {
  return text
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')
}

function group(open: string, close: string, members: string[], padded: boolean): string {
  const pad = padded ? ' ' : ''
  const inline = `${open}${pad}${members.join(', ')}${pad}${close}`
  if (!inline.includes('\n') && inline.length <= INLINE_CAP) return inline
  return `${open}\n${members.map((member) => indentLines(member)).join(',\n')}\n${close}`
}

function sentinelExpr(ref: number): string {
  switch (ref) {
    case UNDEFINED:
    case HOLE:
      return 'undefined'
    case NAN:
      return 'NaN'
    case POSITIVE_INFINITY:
      return 'Infinity'
    case NEGATIVE_INFINITY:
      return '-Infinity'
    case NEGATIVE_ZERO:
      return '-0'
    default:
      throw new Error(`unknown devalue sentinel ${ref}`)
  }
}

function isRef(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function childRefs(node: unknown): number[] {
  if (Array.isArray(node)) {
    if (typeof node[0] === 'string') {
      switch (node[0]) {
        case 'Set':
        case 'Map':
        case 'Object':
          return node.slice(1).filter(isRef)
        case 'null':
          // ["null", key, ref, key, ref, ...] places refs at even offsets from 2.
          return node.filter((entry, i): entry is number => i >= 2 && i % 2 === 0 && isRef(entry))
        default:
          return [] // Date/RegExp/BigInt/URL payloads are strings, not refs.
      }
    }
    return node.filter(isRef)
  }
  if (typeof node === 'object' && node !== null) return Object.values(node).filter(isRef)
  return []
}

// Cyclic graphs cannot render as a literal expression.
function hasCycle(nodes: unknown[]): boolean {
  const state = new Map<number, 'in-progress' | 'done'>()
  const visit = (ref: number): boolean => {
    if (ref < 0) return false
    const seen = state.get(ref)
    if (seen === 'in-progress') return true
    if (seen === 'done') return false
    state.set(ref, 'in-progress')
    for (const child of childRefs(nodes[ref])) if (visit(child)) return true
    state.set(ref, 'done')
    return false
  }
  return visit(0)
}

interface Ctx {
  nodes: unknown[]
  budget: { count: number }
}

function expr(ref: number, ctx: Ctx): string {
  if (ref < 0) return sentinelExpr(ref)
  ctx.budget.count -= 1
  if (ctx.budget.count <= 0) throw new Error('fixture payload too large to render')
  const node = ctx.nodes[ref]
  if (node === null) return 'null'
  switch (typeof node) {
    case 'string':
      return JSON.stringify(node)
    case 'number':
    case 'boolean':
      return String(node)
    case 'object':
      break
    default:
      throw new Error(`unsupported devalue node of type ${typeof node}`)
  }
  if (Array.isArray(node)) {
    if (typeof node[0] === 'string') return taggedExpr(node[0], node, ctx)
    if (node[0] === SPARSE) throw new Error('sparse arrays are not supported in fixtures')
    return group(
      '[',
      ']',
      node.map((child) => (isRef(child) ? expr(child, ctx) : fail(child))),
      false,
    )
  }
  // Omit `undefined`-valued keys so `exactOptionalPropertyTypes` consumers do not false-positive.
  const fields: string[] = []
  for (const [key, child] of Object.entries(node)) {
    if (!isRef(child)) fail(child)
    if (child === UNDEFINED) continue
    fields.push(`${keyLiteral(key)}: ${expr(child, ctx)}`)
  }
  if (fields.length === 0) return '{}'
  return group('{', '}', fields, true)
}

function fail(node: unknown): never {
  throw new Error(`malformed devalue payload near ${JSON.stringify(node)}`)
}

function taggedExpr(tag: string, node: unknown[], ctx: Ctx): string {
  switch (tag) {
    case 'Date':
      if (typeof node[1] !== 'string') fail(node)
      return `new Date(${JSON.stringify(node[1])})`
    case 'RegExp': {
      if (typeof node[1] !== 'string') fail(node)
      if (node[2] === undefined) return `new RegExp(${JSON.stringify(node[1])})`
      if (typeof node[2] !== 'string') fail(node)
      return `new RegExp(${JSON.stringify(node[1])}, ${JSON.stringify(node[2])})`
    }
    case 'BigInt':
      if (typeof node[1] !== 'string' || !/^-?\d+$/.test(node[1])) fail(node)
      return `${node[1]}n`
    // Outer `as const` does not reach constructor arguments; assert inside so literal unions keep
    // their narrow member types for drift checks.
    case 'Set':
      return `new Set(${group(
        '[',
        ']',
        node.slice(1).map((child) => (isRef(child) ? expr(child, ctx) : fail(child))),
        false,
      )} as const)`
    case 'Map': {
      const pairs: string[] = []
      for (let i = 1; i < node.length; i += 2) {
        const k = node[i]
        const v = node[i + 1]
        if (!isRef(k) || !isRef(v)) fail(node)
        pairs.push(group('[', ']', [expr(k, ctx), expr(v, ctx)], false))
      }
      return `new Map(${group('[', ']', pairs, false)} as const)`
    }
    case 'Object': {
      const inner = node[1]
      if (!isRef(inner)) fail(node)
      return `Object(${expr(inner, ctx)})`
    }
    case 'URL':
      if (typeof node[1] !== 'string') fail(node)
      return `new URL(${JSON.stringify(node[1])})`
    case 'URLSearchParams':
      if (typeof node[1] !== 'string') fail(node)
      return `new URLSearchParams(${JSON.stringify(node[1])})`
    case 'null': {
      // Emit null-prototype objects as plain literals so `as const` still applies.
      const fields: string[] = []
      for (let i = 1; i < node.length; i += 2) {
        const key = node[i]
        const child = node[i + 1]
        if (typeof key !== 'string' || !isRef(child)) fail(node)
        if (child === UNDEFINED) continue
        fields.push(`${keyLiteral(key)}: ${expr(child, ctx)}`)
      }
      return fields.length === 0 ? '{}' : group('{', '}', fields, true)
    }
    default:
      throw new Error(`unsupported fixture value type: ${tag}`)
  }
}

// Cyclic fallback: hoist shells, patch edges, and type `as any` so drift checks treat it as unchecked.
function renderHoisted(nodes: unknown[]): string {
  const ctx: Ctx = { nodes, budget: { count: 100_000 } }
  const containers = new Set<number>()
  for (const [i, node] of nodes.entries()) {
    if (typeof node !== 'object' || node === null) continue
    if (
      Array.isArray(node) &&
      typeof node[0] === 'string' &&
      !['Set', 'Map', 'null'].includes(node[0])
    )
      continue
    containers.add(i)
  }
  const refExpr = (ref: number): string => (containers.has(ref) ? `v${ref}` : expr(ref, ctx))
  const lines: string[] = []
  for (const ref of containers) {
    const node = nodes[ref]
    if (Array.isArray(node) && node[0] === 'Set') lines.push(`const v${ref} = new Set<unknown>()`)
    else if (Array.isArray(node) && node[0] === 'Map')
      lines.push(`const v${ref} = new Map<unknown, unknown>()`)
    else if (Array.isArray(node) && node[0] === 'null')
      lines.push(`const v${ref}: Record<string, unknown> = {}`)
    else if (Array.isArray(node)) lines.push(`const v${ref}: unknown[] = []`)
    else lines.push(`const v${ref}: Record<string, unknown> = {}`)
  }
  for (const ref of containers) {
    const node = nodes[ref]
    if (Array.isArray(node) && node[0] === 'Set') {
      for (const child of node.slice(1)) {
        if (!isRef(child)) fail(node)
        lines.push(`v${ref}.add(${refExpr(child)})`)
      }
    } else if (Array.isArray(node) && node[0] === 'Map') {
      for (let i = 1; i < node.length; i += 2) {
        const k = node[i]
        const v = node[i + 1]
        if (!isRef(k) || !isRef(v)) fail(node)
        lines.push(`v${ref}.set(${refExpr(k)}, ${refExpr(v)})`)
      }
    } else if (Array.isArray(node) && node[0] === 'null') {
      for (let i = 1; i < node.length; i += 2) {
        const key = node[i]
        const child = node[i + 1]
        if (typeof key !== 'string' || !isRef(child)) fail(node)
        if (child === UNDEFINED) continue
        lines.push(`v${ref}[${JSON.stringify(guardKey(key))}] = ${refExpr(child)}`)
      }
    } else if (Array.isArray(node)) {
      for (const child of node) {
        if (!isRef(child)) fail(node)
        lines.push(`v${ref}.push(${refExpr(child)})`)
      }
    } else if (typeof node === 'object' && node !== null) {
      for (const [key, child] of Object.entries(node)) {
        if (!isRef(child)) fail(node)
        if (child === UNDEFINED) continue
        lines.push(`v${ref}[${JSON.stringify(guardKey(key))}] = ${refExpr(child)}`)
      }
    }
  }
  return `// Cyclic fixture — no literal form exists; typed \`as any\` (unchecked).\n${lines.join(
    '\n',
  )}\nexport const fixture = ${refExpr(0)} as any\n`
}

// TS1355 forbids `as const` on constructor roots like `new Date(...)` or `new Set(...)`.
function constAssertableRoot(node: unknown): boolean {
  if (node === null) return false
  if (typeof node !== 'object') return true
  if (!Array.isArray(node)) return true
  if (typeof node[0] !== 'string') return true
  return node[0] === 'BigInt' || node[0] === 'null'
}

function fixtureDecl(payload: unknown): string {
  if (typeof payload === 'number') return `export const fixture = ${sentinelExpr(payload)}\n`
  if (!Array.isArray(payload) || payload.length === 0) throw new Error('malformed devalue payload')
  if (hasCycle(payload)) return renderHoisted(payload)
  const body = expr(0, { nodes: payload, budget: { count: 100_000 } })
  const assertion = constAssertableRoot(payload[0]) ? ' as const' : ''
  return `export const fixture = ${body}${assertion}\n`
}

function jsonExpr(value: unknown, budget: { count: number }): string {
  budget.count -= 1
  if (budget.count <= 0) throw new Error('plate too large to render')
  if (value === null) return 'null'
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value)
    case 'number':
      if (!Number.isFinite(value)) throw new Error('non-finite number in plate structure')
      return String(value)
    case 'boolean':
      return String(value)
    case 'object':
      break
    default:
      throw new Error(`unsupported plate value of type ${typeof value}`)
  }
  if (Array.isArray(value)) {
    return group(
      '[',
      ']',
      value.map((item) => jsonExpr(item, budget)),
      false,
    )
  }
  const fields: string[] = []
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue
    fields.push(`${keyLiteral(key)}: ${jsonExpr(item, budget)}`)
  }
  if (fields.length === 0) return '{}'
  return group('{', '}', fields, true)
}

/**
 * Sentinel `plate` export that lets an uncaptured Plate pass `vite build` while `<Skeleton>`
 * renders its `fallback`.
 */
export const UNCAPTURED = 'uncaptured'

// Blanket eslint-disable avoids fighting consumer lint rules on recorded data while keeping tsc on.
const MODULE_HEADER = [
  '/* eslint-disable */',
  '// Generated by xray — one module per Plate (ADR 0034). Codegen owns this file:',
  '// value edits survive the next capture or record, comments and formatting do not',
  "// (writes re-render the whole module). Keep the fixture's `as const`.",
  '',
].join('\n')

/**
 * Render a committed `src/plates/<name>.ts` plate module from a validated `StoredPlate` and/or a
 * parsed devalue flattened Fixture payload without ever reviving page values (ADR 0015, ADR 0034).
 */
export function renderPlateSourceModule(parts: {
  plate?: StoredPlate | typeof UNCAPTURED | null
  fixturePayload?: unknown
}): string {
  const sections: string[] = [MODULE_HEADER]
  if (parts.plate != null) {
    sections.push(`export const plate = ${jsonExpr(parts.plate, { count: 500_000 })}\n`)
  }
  if (parts.fixturePayload !== undefined) sections.push(fixtureDecl(parts.fixturePayload))
  return sections.join('\n')
}

/**
 * Render `src/plates/xray-env.gen.d.ts` with the wildcard reference plus one `declare module` per
 * fixture-bearing plate so tsc derives each Fixture's type directly from its plate module (ADR
 * 0032, ADR 0034).
 *
 * @internal
 */
export function renderEnvFile(fixtureNames: readonly string[]): string {
  const declarations = fixtureNames.map((name) =>
    [
      '',
      `declare module 'virtual:xray/plates/${name}' {`,
      "  import type { Plate } from '@hueest/xray'",
      `  const plate: Plate<typeof import('./${name}').fixture>`,
      '  export default plate',
      '}',
    ].join('\n'),
  )
  // TS2439 forbids relative import statements inside ambient modules, so eslint-disable is needed
  // for consumers with `consistent-type-imports`.
  return [
    '/* eslint-disable */',
    '// Generated by xray (ADR 0034). Codegen owns this file — it is re-rendered',
    '// whenever Fixtures change; do not edit. `noTypes: true` stops xray writing it.',
    '/// <reference types="@hueest/xray/virtual" />',
    ...declarations,
    '',
  ].join('\n')
}
