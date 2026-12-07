// Node-only validation (ADR 0023): keep valibot out of browser bundles.
import * as v from 'valibot'
import { isValidPlateName } from './name.ts'
import { PLATE_VERSION } from './plate.ts'
import type { RenderNode, StoredPlate } from './plate.ts'

// Structural ceilings to stop hostile payloads from exhausting memory or stack.
const MAX_TREE_NODES = 50_000
const MAX_BREAKPOINTS = 256
const MAX_TREE_DEPTH = 1_000
// Cap template repeat count so hostile input cannot drive unbounded `.repeat()`.
const MAX_TEMPLATE_COUNT = 10_000
const MAX_CLS_LENGTH = 2_000
// `cls` is interpolated into a `class` attribute unescaped, so allow only class tokens.
const CLASS_TOKENS = /^[\w-]+(?: [\w-]+)*$/

// Raw-text and markup terminators forbidden inside generated CSS.
const RAW_TEXT_TERMINATORS = /<!--|-->|<!\[cdata\[|<\/style/iu

const finiteNumber = v.pipe(v.number(), v.finite())

const leafSchema = v.picklist(['text-line', 'text-block', 'media', 'box', 'hidden'] as const)

// Guard total depth and node count across the recursive tree schema.
function treeWithinLimits(root: unknown): boolean {
  let count = 0
  const walk = (node: unknown, depth: number): boolean => {
    if (depth > MAX_TREE_DEPTH) return false
    if (++count > MAX_TREE_NODES) return false
    if (typeof node !== 'object' || node === null) return true
    const kids = (node as { kids?: unknown }).kids
    if (!Array.isArray(kids)) return true
    for (const kid of kids) if (!walk(kid, depth + 1)) return false
    return true
  }
  return walk(root, 0)
}

const MAX_PLATE_CSS_LENGTH = 4_000_000
// Whole-plate CSS legitimately contains newlines/tabs, so only NUL is banned here.
// eslint-disable-next-line no-control-regex -- a lone NUL, intentional
const NUL = /\u0000/u

// Guard a stored, already-classified CSS blob against `<style>` raw-text breakout (belt to
// `escapeStyleText`'s braces, ADR 0022). Per-declaration filtering already ran during capture.
function isValidPlateCss(css: string): boolean {
  if (typeof css !== 'string') return false
  if (css.length > MAX_PLATE_CSS_LENGTH) return false
  if (NUL.test(css)) return false
  if (RAW_TEXT_TERMINATORS.test(css)) return false
  return true
}

const renderNodeSchema: v.GenericSchema<RenderNode> = v.pipe(
  v.object({
    leaf: v.optional(leafSchema),
    ref: v.optional(v.pipe(v.string(), v.check(isValidPlateName, 'invalid stitch ref'))),
    cls: v.optional(v.pipe(v.string(), v.maxLength(MAX_CLS_LENGTH), v.regex(CLASS_TOKENS))),
    count: v.optional(
      v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_TEMPLATE_COUNT)),
    ),
    kids: v.optional(v.pipe(v.array(v.lazy(() => renderNodeSchema)), v.maxLength(MAX_TREE_NODES))),
  }),
  v.check((node) => treeWithinLimits(node), 'tree exceeds size or depth limits'),
)

// Untrusted disk/network StoredPlate schema; breakpoints are bounded without renormalizing.
const storedPlateSchema: v.GenericSchema<StoredPlate> = v.object({
  v: v.literal(PLATE_VERSION),
  name: v.pipe(v.string(), v.check(isValidPlateName, 'invalid plate name')),
  breakpoints: v.pipe(v.array(v.pipe(finiteNumber, v.minValue(0))), v.maxLength(MAX_BREAKPOINTS)),
  // Optional for older plates without recorded coverage bands (ADR 0029).
  spans: v.optional(
    v.pipe(
      v.array(
        v.object({
          min: v.optional(v.pipe(finiteNumber, v.minValue(0))),
          max: v.optional(v.pipe(finiteNumber, v.minValue(0))),
        }),
      ),
      v.maxLength(MAX_BREAKPOINTS + 1),
    ),
  ),
  tree: v.nullable(renderNodeSchema),
  css: v.pipe(v.string(), v.check(isValidPlateCss, 'invalid plate css')),
})

/**
 * Validate a posted or committed `StoredPlate` (ADR 0022). Returns `null` on any structural,
 * version, size, or `<style>`-breakout failure so callers degrade to empty or HTTP 400 without
 * echoing untrusted input.
 */
export function parseStoredPlate(value: unknown): StoredPlate | null {
  const result = v.safeParse(storedPlateSchema, value)
  return result.success ? result.output : null
}

/**
 * Describe the first schema failure on `value` for server logs, naming the field path and expected
 * shape without echoing payload values.
 */
export function storedPlateIssue(value: unknown): string | undefined {
  const issue = v.safeParse(storedPlateSchema, value).issues?.[0]
  if (!issue) return undefined
  const path = (issue.path ?? []).map((item) => String(item.key).replaceAll(/[^\w-]/g, '?'))
  return `${path.join('.') || 'plate'}: expected ${issue.expected ?? issue.type}`
}
