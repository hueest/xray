import { referencedTokens } from './css.ts'
import type { CapturePolicy } from './presets.ts'
import type { CaptureDiagnostic } from './diagnostics.ts'
import { type LeafKind, type PlateNode, type PlateRule, SPEC_FALLBACK, SPEC_LEAF } from './plate.ts'

/** Leaf bone kind or structural node role in the Light-DOM IR. */
export type IRKind = LeafKind | 'root' | 'container' | 'stitch'

/**
 * Frozen snapshot of the computed-style properties read by Distil passes so only Measure touches
 * the DOM (ADR 0022).
 */
export interface LiteStyleDeclaration {
  display: string
  direction: string
  flexDirection: string
  flexGrow: string
  flexWrap: string
  justifyContent: string
  lineHeight: string
  fontSize: string
  fontWeight: string
  position: string
  top: string
  transform: string
  margin: string
  overflowY: string
  overflowX: string
  visibility: string
  opacity: string
  borderTopWidth: string
  borderRightWidth: string
  borderBottomWidth: string
  borderLeftWidth: string
  boxSizing: string
  paddingTop: string
  paddingRight: string
  paddingBottom: string
  paddingLeft: string
}

/** Frozen all-empty style snapshot for entry-less nodes (root, stitch, synthetic text bars). */
export const EMPTY_STYLE: LiteStyleDeclaration = Object.freeze({
  display: '',
  direction: '',
  flexDirection: '',
  flexGrow: '',
  flexWrap: '',
  justifyContent: '',
  lineHeight: '',
  fontSize: '',
  fontWeight: '',
  position: '',
  top: '',
  transform: '',
  margin: '',
  overflowY: '',
  overflowX: '',
  visibility: '',
  opacity: '',
  borderTopWidth: '',
  borderRightWidth: '',
  borderBottomWidth: '',
  borderLeftWidth: '',
  boxSizing: '',
  paddingTop: '',
  paddingRight: '',
  paddingBottom: '',
  paddingLeft: '',
})

/** Capture-time geometry snapshot. Analysis-only, never shipped (ADR 0021). */
export interface IRRect {
  x: number
  y: number
  width: number
  height: number
}

/** Per-line text Ink measured at capture time. */
export interface IRTextInk {
  lineRects: IRRect[]
  lineCount: number
  maxLineWidth: number
  lineHeight: number
}

const LEAF_KINDS: readonly LeafKind[] = ['text-line', 'text-block', 'media', 'box', 'hidden']

function isLeafKind(kind: IRKind): kind is LeafKind {
  return (LEAF_KINDS as readonly string[]).includes(kind)
}

/** Node in the Light-DOM IR built by Measure and annotated in place by Distil (ADR 0022). */
export interface IRNode {
  /** Plate-local id referenced by rules before `classify`. */
  id: number
  /** Source DOM element, or null for the synthetic root, stitches, and synthetic text bars. */
  el: Element | null
  kind: IRKind
  kids: IRNode[]
  /** Depth from the synthetic root (0). */
  depth: number
  /** Fallback, leaf-size, lifted author, and carried token declarations for this node. */
  decls: {
    fallback: string[]
    size?: string[]
    author?: PlateRule[]
    carried?: PlateRule[]
  }
  /** Frozen computed-style snapshot read by Distil passes (ADR 0022). */
  style: LiteStyleDeclaration
  /** Clip metrics snapshotted when overflow clips on the corresponding axis, read by Crop. */
  scrollHeight?: number
  clientHeight?: number
  scrollWidth?: number
  clientWidth?: number
  /** Paint signals resolved by Measure while layout and canvas color resolution are available. */
  paint?: { surface: boolean; bg?: string; standsOut?: boolean; radius?: string }
  /** Measured bounding box; read through `boneBox` so folded overrides apply. */
  box?: IRRect
  /** Text Ink snapshot used by `markInk` to distinguish `text-line` from `text-block`. */
  ink?: IRTextInk
  repBands?: PlateRule[]
  /** Snapshotted replaced-media tag check so `markInk` does not touch `el.tagName`. */
  isMedia?: boolean
  /** Author `data-xr-bone-kind` Hint or Walker bone decision realized by `markInk` (ADR 0018). */
  markKind?: LeafKind
  isInlineFlow?: boolean
  flexItem?: boolean
  /** Memoized structural shape key for Template's sibling-run matching. */
  structuralHash?: string
  /** Number of identical sibling cells collapsed into this cell by Template (ADR 0022). */
  count?: number
  /**
   * Non-destructive removal Annotation realized at Serialize (ADR 0022).
   *
   * Leaves the node intact in the IR so later passes and diagnostics can still inspect it.
   */
  dropped?: {
    reason:
      | 'subset'
      | 'orphaned'
      | 'cropped'
      | 'folded'
      | 'invisible'
      | 'absorbed'
      | 'collapsed'
      | 'ignored'
    by?: number
  }
  /**
   * Glyph-fold Annotation on a surviving text node (ADR 0022).
   *
   * Overrides the serialized box, kind (`text-line`), and declarations through `boneBox`,
   * `effectiveKind`, `effectiveDecls`, and `effectiveKids`.
   */
  folded?: { box: IRRect; decls: { fallback: string[]; size?: string[] } }
  /** Passthrough wrapper Annotation spliced out by `effectiveKids` at Serialize (ADR 0022). */
  flattened?: boolean
  /**
   * Element overrides `text-align`, `direction`, or `writing-mode` from its parent, so Flatten
   * keeps the wrapper even when its box matches its child.
   */
  setsInherited?: boolean
  /** Target plate name for a Stitch (`kind === 'stitch'`). */
  ref?: string
}

/**
 * Per-View Light-DOM root plus non-node-anchored rules (`@container` bands and inherited text
 * context).
 */
export interface IRBundle {
  root: IRNode
  /** Measured nodes in walk push order (excluding root) so `emit` preserves source order. */
  nodes?: IRNode[]
  extraRules: PlateRule[]
  contextRule?: PlateRule
}

/**
 * One captured View's IR bundle, capture viewport dimensions, and optional breakpoint bounds (ADR
 * 0022).
 */
export interface ViewIR {
  width: number
  /** Capture policy snapshotted before Distil runs (ADR 0039). */
  policy?: CapturePolicy
  /**
   * Resolved Plate-level Crop lengths in px down and across from the Plate's top-left corner,
   * snapshotted by Measure before `window` moves during a Sweep (ADR 0022).
   */
  crop?: { height: number; width: number }
  /** Inclusive lower bound of the viewport width range this View owns. */
  min?: number
  /** Exclusive upper bound of the viewport width range this View owns. */
  max?: number
  bundle: IRBundle
  /** Dev-only diagnostics collected during capture and Distil; never persisted (ADR 0024). */
  diagnostics?: CaptureDiagnostic[]
  /** Pre-Distil breakpoint thresholds captured before a pass drops `@media`-bearing nodes. */
  bpSeed?: number[]
}

/** Per-Plate IR holding every captured View side by side prior to Serialize (ADR 0022). */
export interface PlateIR {
  name: string
  views: ViewIR[]
  breakpoints: number[]
}

/** Run an annotate-in-place per-View Distil pass across every View of `plate`. */
export function eachView(plate: PlateIR, pass: (view: ViewIR) => void): void {
  for (const view of plate.views) pass(view)
}

/** Reconstruct an entry-less `IRBundle` from a serialized `{ tree, rules }` fixture. */
export function irFromTree(tree: PlateNode, extraRules: readonly PlateRule[] = []): IRBundle {
  return { root: emptyIRNode(tree, 0), extraRules: [...extraRules] }
}

function emptyIRNode(node: PlateNode, depth: number): IRNode {
  const kind: IRKind =
    node.ref !== undefined
      ? 'stitch'
      : node.leaf !== undefined
        ? node.leaf
        : node.id === 0
          ? 'root'
          : 'container'
  return {
    id: node.id,
    el: null,
    kind,
    kids: (node.kids ?? []).map((kid) => emptyIRNode(kid, depth + 1)),
    depth,
    decls: { fallback: [] },
    style: EMPTY_STYLE,
    ...(node.ref !== undefined ? { ref: node.ref } : {}),
    ...(node.count !== undefined ? { count: node.count } : {}),
  }
}

/**
 * Snapshot the Distil-relevant computed styles into a frozen plain object so passes never touch the
 * DOM (ADR 0022).
 */
export function snapshotStyle(cs: CSSStyleDeclaration): LiteStyleDeclaration {
  return Object.freeze({
    display: cs.display ?? '',
    direction: cs.direction ?? '',
    flexDirection: cs.flexDirection ?? '',
    flexGrow: cs.flexGrow ?? '',
    flexWrap: cs.flexWrap ?? '',
    justifyContent: cs.justifyContent ?? '',
    lineHeight: cs.lineHeight ?? '',
    fontSize: cs.fontSize ?? '',
    fontWeight: cs.fontWeight ?? '',
    position: cs.position ?? '',
    top: cs.top ?? '',
    transform: cs.transform ?? '',
    margin: cs.margin ?? '',
    overflowY: cs.overflowY ?? '',
    overflowX: cs.overflowX ?? '',
    visibility: cs.visibility ?? '',
    opacity: cs.opacity ?? '',
    borderTopWidth: cs.borderTopWidth ?? '',
    borderRightWidth: cs.borderRightWidth ?? '',
    borderBottomWidth: cs.borderBottomWidth ?? '',
    borderLeftWidth: cs.borderLeftWidth ?? '',
    boxSizing: cs.boxSizing ?? '',
    paddingTop: cs.paddingTop ?? '',
    paddingRight: cs.paddingRight ?? '',
    paddingBottom: cs.paddingBottom ?? '',
    paddingLeft: cs.paddingLeft ?? '',
  })
}

/** Realize an annotated `IRBundle` into id-form `{ tree, rules }` for Serialize (ADR 0022). */
export function emit(bundle: IRBundle): { tree: PlateNode; rules: PlateRule[] } {
  const tree = irTree(bundle.root)
  const rules: PlateRule[] = []
  if (bundle.contextRule) rules.push(bundle.contextRule)
  const nodes: IRNode[] = []
  collectNodes(bundle.root, nodes)
  // Restore walk push order so synthesized fallback/size rules keep source order.
  if (bundle.nodes) {
    const pushIndex = new Map<IRNode, number>()
    bundle.nodes.forEach((node, index) => pushIndex.set(node, index))
    nodes.sort((a, b) => (pushIndex.get(a) ?? Infinity) - (pushIndex.get(b) ?? Infinity))
  }
  let order = bundle.contextRule ? 1 : 0
  for (const node of nodes) {
    const decls = effectiveDecls(node)
    if (decls.fallback.length > 0) {
      rules.push({
        ids: [node.id],
        decls: decls.fallback,
        spec: SPEC_FALLBACK,
        order: order++,
      })
    }
    const size = decls.size
    if (size && size.length > 0) {
      rules.push({ ids: [node.id], decls: size, spec: SPEC_LEAF, order: order++ })
    }
  }
  // Shared author and carried rules sit on each matching node by reference; deduplicate by identity.
  const seen = new Set<PlateRule>()
  // Strip folded node ids from shared rules so another node's copy does not restyle the folded bar.
  const folded = new Set(nodes.filter((node) => node.folded).map((node) => node.id))
  const leafIds = new Set(
    nodes.filter((node) => isLeafKind(effectiveKind(node))).map((node) => node.id),
  )
  // Never emit `ids: []` when filtering a non-root rule: empty `ids` targets the synthetic root.
  const stripFolded = (rule: PlateRule): PlateRule | null => {
    if (rule.ids.length === 0 || !rule.ids.some((id) => folded.has(id))) return rule
    const ids = rule.ids.filter((id) => !folded.has(id))
    return ids.length > 0 ? { ...rule, ids } : null
  }
  const authorRules: PlateRule[] = []
  const carriedRules: PlateRule[] = []
  const leafDisplayTokens = new Set<string>()
  for (const node of nodes) {
    const decls = effectiveDecls(node)
    for (const raw of decls.author ?? []) {
      if (seen.has(raw)) continue
      seen.add(raw)
      const rule = stripFolded(raw)
      if (!rule) continue
      authorRules.push(rule)
      if (rule.ids.some((id) => leafIds.has(id))) {
        for (const decl of rule.decls) {
          if (!DISPLAY_VAR.test(decl)) continue
          for (const tok of referencedTokens(decl)) leafDisplayTokens.add(tok)
        }
      }
    }
    for (const raw of decls.carried ?? []) {
      if (seen.has(raw)) continue
      seen.add(raw)
      const rule = stripFolded(raw)
      if (!rule) continue
      carriedRules.push(rule)
    }
  }

  // Shadow leaf `display: var(...)` token chains onto `--xr-d-*` at their original nodes so CSS
  // inheritance precedence and multi-hop chains stay intact without affecting non-leaf elements.
  const shadowTokens = findInlineDisplayTokenChain(leafDisplayTokens, carriedRules)

  for (const rule of authorRules) {
    const leafPart = rule.ids.filter((id) => leafIds.has(id))
    const normalized =
      leafPart.length > 0 ? normalizeLeafDisplayDecls(rule.decls, shadowTokens) : null
    if (!normalized) {
      rules.push(rule)
      continue
    }
    const otherPart = rule.ids.filter((id) => !leafIds.has(id))
    if (otherPart.length > 0) rules.push({ ...rule, ids: otherPart })
    rules.push({ ...rule, ids: leafPart, decls: normalized })
  }
  for (const rule of carriedRules) {
    rules.push(rule)
    if (shadowTokens.size === 0) continue
    const shadowDecls: string[] = []
    for (const decl of rule.decls) {
      const name = tokenDeclName(decl)
      if (!name || !shadowTokens.has(name)) continue
      shadowDecls.push(rewriteShadowTokenDef(name, decl, shadowTokens))
    }
    if (shadowDecls.length > 0) rules.push({ ...rule, decls: shadowDecls })
  }
  // Prune `@container` bands whose target bones were all dropped so no dead CSS ships.
  const survivingIds = new Set(nodes.map((node) => node.id))
  for (const rule of bundle.extraRules) {
    if (rule.ids.length > 0 && rule.ids.every((id) => !survivingIds.has(id))) continue
    rules.push(rule)
  }
  return { tree, rules }
}

const DISPLAY_INLINE = /^display:\s*inline(\s*!important)?$/i
const DISPLAY_VAR = /^display:\s*([\s\S]*var\([\s\S]*)$/i
const VAR_FALLBACK_INLINE = /(,\s*)inline(\s*\))/gi
const HAS_VAR_FALLBACK_INLINE = /,\s*inline\s*\)/i
const TOKEN_DEF_INLINE = /^(--[\w-]+):\s*inline(\s*!important)?$/i

function shadowTokenName(token: string): string {
  return `--xr-d-${token.slice(2)}`
}

function rewriteTokenRefs(value: string, shadowTokens: ReadonlySet<string>): string {
  if (shadowTokens.size === 0 || !value.includes('var(')) return value
  return value.replace(/var\(\s*(--[\w-]+)/g, (whole, name: string) =>
    shadowTokens.has(name) ? whole.replace(name, shadowTokenName(name)) : whole,
  )
}

function normalizeLeafDisplayDecls(
  decls: readonly string[],
  shadowTokens: ReadonlySet<string>,
): string[] | null {
  let changed = false
  const out = decls.map((decl) => {
    const inline = DISPLAY_INLINE.exec(decl)
    if (inline) {
      changed = true
      return `display: inline-block${inline[1] ?? ''}`
    }
    if (DISPLAY_VAR.test(decl)) {
      const next = rewriteTokenRefs(
        decl.replace(VAR_FALLBACK_INLINE, '$1inline-block$2'),
        shadowTokens,
      )
      if (next !== decl) {
        changed = true
        return next
      }
    }
    return decl
  })
  return changed ? out : null
}

function rewriteShadowTokenDef(
  name: string,
  decl: string,
  shadowTokens: ReadonlySet<string>,
): string {
  const shadow = shadowTokenName(name)
  const inline = TOKEN_DEF_INLINE.exec(decl)
  if (inline) return `${shadow}: inline-block${inline[2] ?? ''}`
  const colon = decl.indexOf(':')
  const rawValue = decl.slice(colon + 1).trim()
  const value = rewriteTokenRefs(
    rawValue.replace(VAR_FALLBACK_INLINE, '$1inline-block$2'),
    shadowTokens,
  )
  return `${shadow}: ${value}`
}

function findInlineDisplayTokenChain(
  roots: ReadonlySet<string>,
  carriedRules: readonly PlateRule[],
): Set<string> {
  if (roots.size === 0) return new Set()
  const reachable = new Set(roots)
  let grew = true
  while (grew) {
    grew = false
    for (const rule of carriedRules) {
      for (const decl of rule.decls) {
        const name = tokenDeclName(decl)
        if (!name || !reachable.has(name)) continue
        for (const dep of referencedTokens(decl)) {
          if (!reachable.has(dep)) {
            reachable.add(dep)
            grew = true
          }
        }
      }
    }
  }
  const hasInline = carriedRules.some((rule) =>
    rule.decls.some((decl) => {
      const name = tokenDeclName(decl)
      if (!name || !reachable.has(name)) return false
      return TOKEN_DEF_INLINE.test(decl) || HAS_VAR_FALLBACK_INLINE.test(decl)
    }),
  )
  return hasInline ? reachable : new Set()
}

function tokenDeclName(decl: string): string | null {
  if (!decl.startsWith('--')) return null
  const colon = decl.indexOf(':')
  return colon > 0 ? decl.slice(0, colon).trim() : null
}

function collectNodes(node: IRNode, out: IRNode[]): void {
  out.push(node)
  for (const kid of effectiveKids(node)) collectNodes(kid, out)
}

function irTree(node: IRNode): PlateNode {
  const out: PlateNode = { id: node.id }
  const kind = effectiveKind(node)
  if (isLeafKind(kind)) out.leaf = kind
  if (node.ref !== undefined) out.ref = node.ref
  if (node.count !== undefined) out.count = node.count
  const kids = effectiveKids(node)
  if (kids.length > 0) out.kids = kids.map(irTree)
  return out
}

/**
 * Return a node's surviving children after realizing `folded`, `dropped`, and `flattened`
 * Annotations (ADR 0022).
 */
export function effectiveKids(node: IRNode): IRNode[] {
  if (node.folded) return []
  const out: IRNode[] = []
  for (const kid of node.kids) {
    if (kid.dropped !== undefined) continue
    if (kid.flattened) out.push(...effectiveKids(kid))
    else out.push(kid)
  }
  return out
}

/** Return the node's effective bounding box, preferring `folded.box` over raw `box`. */
export function boneBox(node: IRNode): IRRect | undefined {
  return node.folded?.box ?? node.box
}

/** Return the node's effective kind (`text-line` for a Glyph-fold survivor, else raw `kind`). */
export function effectiveKind(node: IRNode): IRKind {
  return node.folded ? 'text-line' : node.kind
}

/**
 * Return the node's effective declarations (`folded.decls` for a Glyph-fold survivor, else raw
 * `decls`).
 */
export function effectiveDecls(node: IRNode): IRNode['decls'] {
  return node.folded ? node.folded.decls : node.decls
}

/** Index every node in the IR subtree by its unique plate-local id. */
export function indexById(root: IRNode): Map<number, IRNode> {
  const map = new Map<number, IRNode>()
  const visit = (node: IRNode): void => {
    map.set(node.id, node)
    for (const kid of node.kids) visit(kid)
  }
  visit(root)
  return map
}
