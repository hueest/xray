// Node-only validation (ADR 0023): keep valibot out of browser bundles.
import * as v from 'valibot'
import { isLayoutProp } from './css.ts'
import { isValidPlateName } from './name.ts'
import { PLATE_VERSION } from './plate.ts'
import type { RenderNode, StoredPlate } from './plate.ts'

// Structural ceilings to stop hostile payloads from exhausting memory or stack.
const MAX_TREE_NODES = 50_000
const MAX_BREAKPOINTS = 256
const MAX_TREE_DEPTH = 1_000
// Cap template repeat count so hostile input cannot drive unbounded `.repeat()`.
const MAX_TEMPLATE_COUNT = 10_000
const MAX_DECL_LENGTH = 2_000
const MAX_CONDITION_LENGTH = 1_000

// Escaped C0/DEL code points keep the file plain text for git and grep.
// eslint-disable-next-line no-control-regex -- escaped C0/DEL class, intentional
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u

// Raw-text and markup terminators forbidden inside generated CSS.
const RAW_TEXT_TERMINATORS = /<!--|-->|<!\[cdata\[|<\/style/iu

/**
 * Accept a single `property: value [!important]` layout declaration (or carried `--*` custom
 * property definition, ADR 0019), rejecting characters that could break out of a declaration, rule
 * block, or raw-text `<style>`.
 */
export function isValidDeclaration(decl: string): boolean {
  if (typeof decl !== 'string') return false
  if (decl.length === 0 || decl.length > MAX_DECL_LENGTH) return false
  if (CONTROL_CHARS.test(decl)) return false
  // Forbid declaration, rule-block, and raw-text <style> breakout characters.
  if (/[{}<>]/.test(decl)) return false
  if (RAW_TEXT_TERMINATORS.test(decl)) return false
  // Allow one trailing `;` from CSS serializers, but reject multiple declarations.
  const trimmed = decl.trim().replace(/;\s*$/, '')
  if (trimmed.includes(';')) return false
  const colon = trimmed.indexOf(':')
  if (colon <= 0) return false
  const prop = trimmed.slice(0, colon).trim().toLowerCase()
  const value = trimmed.slice(colon + 1).trim()
  if (value.length === 0) return false
  // Strip optional `!important` before checking the layout-property allowlist (ADR 0003).
  const body = value.replace(/\s*!\s*important\s*$/i, '').trim()
  if (body.length === 0) return false
  // Allow carried custom-property definitions (ADR 0019); their values already passed breakout checks.
  if (prop.startsWith('--')) return /^--[\w-]+$/u.test(prop)
  return isLayoutProp(prop)
}

/**
 * Accept a `@media` or `@container` condition prelude while rejecting CSS rule breakouts, CSS
 * comment delimiters, control characters, and raw-text `<style>` terminators. Bare `<` and `>` are
 * allowed for Media Queries Level 4 range syntax.
 */
export function isValidCondition(condition: string): boolean {
  if (typeof condition !== 'string') return false
  if (condition.length === 0 || condition.length > MAX_CONDITION_LENGTH) return false
  if (CONTROL_CHARS.test(condition)) return false
  // Forbid rule breakouts; bare `<`/`>` stay valid for Media Queries Level 4 range syntax.
  if (/[{};]/.test(condition)) return false
  // Comment delimiters could comment out the trailing `{ ... }` to strand an injected rule.
  if (condition.includes('/*') || condition.includes('*/')) return false
  if (RAW_TEXT_TERMINATORS.test(condition)) return false
  return true
}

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
    cls: v.optional(v.pipe(v.string(), v.maxLength(MAX_DECL_LENGTH))),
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
