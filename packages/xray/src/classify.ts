import {
  classBase,
  type PlateNode,
  type PlateRule,
  type RenderNode,
  ACTIVE,
  BOUNDARY_ATTR,
  SPEC_CONTEXT,
  SPEC_FALLBACK,
  SPEC_GATE,
  SPEC_INLINE,
  SPEC_LEAF,
} from './plate.ts'

/**
 * Content-address id-form rules into per-plate sequential classes emitted in cascade order
 * (fallbacks, layered, then unlayered), and replace node ids with class tokens (ADR 0007).
 */
export function classify(
  rules: readonly PlateRule[],
  tree: PlateNode,
  plateName: string,
): {
  tree: RenderNode
  css: string
} {
  // Namespace classes by plate name so stitched plates cannot reorder each
  // other's shared selectors (ADR 0006, ADR 0007). Attribute-value scoping
  // cannot replace this because descendant combinators cross nested roots.
  const base = classBase(plateName)
  // Strip inert font decls before content-addressing so rules that differ only
  // by font properties deduplicate.
  const filtered = dropDeadDecls(rules)
  // Emit fallbacks before layered and unlayered author rules so layered author CSS still refines
  // fallback guesses at flat specificity.
  const sorted = filtered.toSorted(
    (a, b) => cascadeGroup(a) - cascadeGroup(b) || a.spec - b.spec || a.order - b.order,
  )

  const nameForKey = new Map<string, string>()
  const body = new Map<
    string,
    { media: readonly string[]; container: readonly string[]; decls: string }
  >()
  const usage = new Map<string, { root: boolean; desc: boolean }>()
  const emitOrder: string[] = []
  const nodeClasses = new Map<number, string[]>()

  for (const rule of sorted) {
    if (rule.decls.length === 0) continue
    const decls = rule.decls.join('; ')
    const media = rule.media ?? []
    const container = rule.container ?? []
    const tier = SPEC_FOLD === 'full' ? String(rule.spec) : tierLabel(rule.spec)
    const key = `${rule.layered ? 'l' : ''} ${tier} ${media.join(' && ')} ${container.join(' && ')} ${decls}`

    let name = nameForKey.get(key)
    if (name === undefined) {
      // Sequential ids compress better than hashes and stay collision-free under the plate prefix.
      name = base + nameForKey.size.toString(36)
      nameForKey.set(key, name)
      body.set(name, { media, container, decls })
      usage.set(name, { root: false, desc: false })
      emitOrder.push(name)
    }

    // Empty `ids` targets the synthetic plate root (id 0).
    const ids = rule.ids.length === 0 ? [0] : rule.ids
    for (const id of ids) {
      const u = usage.get(name)
      if (!u) throw new Error(`missing usage entry for ${name}`)
      if (id === 0) u.root = true
      else u.desc = true
      let list = nodeClasses.get(id)
      if (!list) {
        list = []
        nodeClasses.set(id, list)
      }
      if (!list.includes(name)) list.push(name)
    }
  }

  const lines: string[] = []
  for (const name of emitOrder) {
    const item = body.get(name)
    const u = usage.get(name)
    if (!item || !u) throw new Error(`missing class body for ${name}`)
    const { media, container, decls } = item
    const sels: string[] = []
    if (u.root) sels.push(`[${BOUNDARY_ATTR}].${name}${ACTIVE}`)
    if (u.desc) sels.push(`[${BOUNDARY_ATTR}] .${name}`)
    let text = `${sels.join(', ')} { ${decls} }`
    for (const condition of media.toReversed()) text = `@media ${condition} { ${text} }`
    for (const condition of container.toReversed()) text = `@container ${condition} { ${text} }`
    lines.push(text)
  }

  return { tree: render(tree, nodeClasses, base.length), css: lines.join('\n') }
}

function cascadeGroup(rule: PlateRule): number {
  if (rule.spec < 0) return 0
  return rule.layered ? 1 : 2
}

// Strip the repeating Plate class prefix from stored tokens; chunk lowering restores it (ADR 0007).
function render(node: PlateNode, classes: Map<number, string[]>, baseLength: number): RenderNode {
  const out: RenderNode = {}
  if (node.leaf) out.leaf = node.leaf
  if (node.ref !== undefined) out.ref = node.ref
  if (node.count !== undefined) out.count = node.count
  const cls = classes.get(node.id)
  if (cls && cls.length > 0) out.cls = cls.map((name) => name.slice(baseLength)).join(' ')
  if (node.kids) out.kids = node.kids.map((kid) => render(kid, classes, baseLength))
  return out
}

// Bones paint no glyphs, so these font props are inert. Keep `vertical-align`
// and `text-align` because they position inline-block bones.
const DROP_AT_GEN_ALWAYS = new Set([
  'font',
  'font-family',
  'font-weight',
  'font-style',
  'letter-spacing',
  'word-spacing',
  'text-indent',
  'white-space',
  'word-break',
  'overflow-wrap',
  'text-wrap',
])

// Matches element-font-relative units (`em`, `ex`, `ch`) while excluding `rem`.
const FONT_RELATIVE_LENGTH = /\d(?:em|ex|ch)\b/iu

const FLEXISH_DISPLAY = /\b(?:flex|grid|table|ruby)\b/u

function declProp(decl: string): string {
  const colon = decl.indexOf(':')
  return colon < 0 ? '' : decl.slice(0, colon).trim().toLowerCase()
}

// Keep `line-height` only for inline-flow row pins (flex/grid text bones carry their
// line box as block margin), and keep `font-size` only when a kept decl uses `em`/`ex`/`ch`.
function dropDeadDecls(rules: readonly PlateRule[]): PlateRule[] {
  const keepFontSize = rules.some((rule) =>
    rule.decls.some(
      (decl) => !DROP_AT_GEN_ALWAYS.has(declProp(decl)) && FONT_RELATIVE_LENGTH.test(decl),
    ),
  )
  return rules.map((rule) => {
    const pinnedLineHeight =
      rule.spec === SPEC_FALLBACK &&
      !rule.decls.some((decl) => declProp(decl) === 'display' && FLEXISH_DISPLAY.test(decl))
    const decls = rule.decls.filter((decl) => {
      const prop = declProp(decl)
      if (DROP_AT_GEN_ALWAYS.has(prop)) return false
      if (prop === 'font-size') return keepFontSize
      if (prop === 'line-height') return pinnedLineHeight
      return true
    })
    return decls.length === rule.decls.length ? rule : { ...rule, decls }
  })
}

// `'full'` keys by exact specificity to prevent same-tier cascade inversions;
// `'tier'` deduplicates slightly more at the cost of rare author-tier inversions (ADR 0007).
const SPEC_FOLD: 'tier' | 'full' = 'full'

function tierLabel(spec: number): string {
  if (spec <= SPEC_CONTEXT) return 'ctx'
  if (spec === SPEC_FALLBACK) return 'fb'
  if (spec >= SPEC_GATE) return 'gate'
  if (spec >= SPEC_INLINE) return 'inl'
  if (spec >= SPEC_LEAF) return 'leaf'
  return 'au'
}
