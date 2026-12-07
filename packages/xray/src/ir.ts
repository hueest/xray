import type { CaptureDiagnostic } from './diagnostics.ts'
import { type LeafKind, type PlateNode, type PlateRule, SPEC_FALLBACK, SPEC_LEAF } from './plate.ts'
import type { Salience } from './salience.ts'

/** Leaf bone kind or structural node role in the Light-DOM IR. */
export type IRKind = LeafKind | 'root' | 'container' | 'stitch'

/**
 * Frozen snapshot of the computed-style properties read by Distil passes so only Measure touches
 * the DOM (ADR 0022).
 */
export interface LiteStyleDeclaration {
  display: string
  lineHeight: string
  fontSize: string
  position: string
  top: string
  transform: string
  margin: string
  padding: string
  overflowY: string
  overflowX: string
  visibility: string
  opacity: string
  backgroundColor: string
  backgroundImage: string
  borderTopWidth: string
  borderRightWidth: string
  borderBottomWidth: string
  borderLeftWidth: string
  borderWidth: string
  borderStyle: string
  borderTopStyle: string
  borderRightStyle: string
  borderBottomStyle: string
  borderLeftStyle: string
  borderColor: string
  borderTopColor: string
  boxShadow: string
  rowGap: string
  columnGap: string
  paddingTop: string
  paddingRight: string
  paddingBottom: string
  paddingLeft: string
  marginTop: string
  marginRight: string
  marginBottom: string
  marginLeft: string
  fontWeight: string
  justifyContent: string
  alignContent: string
  justifyItems: string
  alignItems: string
  verticalAlign: string
}

/** Frozen all-empty style snapshot for entry-less nodes (root, stitch, synthetic text bars). */
export const EMPTY_STYLE: LiteStyleDeclaration = Object.freeze({
  display: '',
  lineHeight: '',
  fontSize: '',
  position: '',
  top: '',
  transform: '',
  margin: '',
  padding: '',
  overflowY: '',
  overflowX: '',
  visibility: '',
  opacity: '',
  backgroundColor: '',
  backgroundImage: '',
  borderTopWidth: '',
  borderRightWidth: '',
  borderBottomWidth: '',
  borderLeftWidth: '',
  borderWidth: '',
  borderStyle: '',
  borderTopStyle: '',
  borderRightStyle: '',
  borderBottomStyle: '',
  borderLeftStyle: '',
  borderColor: '',
  borderTopColor: '',
  boxShadow: '',
  rowGap: '',
  columnGap: '',
  paddingTop: '',
  paddingRight: '',
  paddingBottom: '',
  paddingLeft: '',
  marginTop: '',
  marginRight: '',
  marginBottom: '',
  marginLeft: '',
  fontWeight: '',
  justifyContent: '',
  alignContent: '',
  justifyItems: '',
  alignItems: '',
  verticalAlign: '',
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
  paint?: { surface: boolean; bg?: string; contrastingFill?: boolean; radius?: string }
  /** Visual Salience vector computed by Measure so Distil passes avoid re-reading the DOM. */
  salience?: Salience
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
    lineHeight: cs.lineHeight ?? '',
    fontSize: cs.fontSize ?? '',
    position: cs.position ?? '',
    top: cs.top ?? '',
    transform: cs.transform ?? '',
    margin: cs.margin ?? '',
    padding: cs.padding ?? '',
    overflowY: cs.overflowY ?? '',
    overflowX: cs.overflowX ?? '',
    visibility: cs.visibility ?? '',
    opacity: cs.opacity ?? '',
    backgroundColor: cs.backgroundColor ?? '',
    backgroundImage: cs.backgroundImage ?? '',
    borderTopWidth: cs.borderTopWidth ?? '',
    borderRightWidth: cs.borderRightWidth ?? '',
    borderBottomWidth: cs.borderBottomWidth ?? '',
    borderLeftWidth: cs.borderLeftWidth ?? '',
    borderWidth: cs.borderWidth ?? '',
    borderStyle: cs.borderStyle ?? '',
    borderTopStyle: cs.borderTopStyle ?? '',
    borderRightStyle: cs.borderRightStyle ?? '',
    borderBottomStyle: cs.borderBottomStyle ?? '',
    borderLeftStyle: cs.borderLeftStyle ?? '',
    borderColor: cs.borderColor ?? '',
    borderTopColor: cs.borderTopColor ?? '',
    boxShadow: cs.boxShadow ?? '',
    rowGap: cs.rowGap ?? '',
    columnGap: cs.columnGap ?? '',
    paddingTop: cs.paddingTop ?? '',
    paddingRight: cs.paddingRight ?? '',
    paddingBottom: cs.paddingBottom ?? '',
    paddingLeft: cs.paddingLeft ?? '',
    marginTop: cs.marginTop ?? '',
    marginRight: cs.marginRight ?? '',
    marginBottom: cs.marginBottom ?? '',
    marginLeft: cs.marginLeft ?? '',
    fontWeight: cs.fontWeight ?? '',
    justifyContent: cs.justifyContent ?? '',
    alignContent: cs.alignContent ?? '',
    justifyItems: cs.justifyItems ?? '',
    alignItems: cs.alignItems ?? '',
    verticalAlign: cs.verticalAlign ?? '',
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
  for (const node of nodes) {
    const decls = effectiveDecls(node)
    for (const rule of decls.author ?? []) {
      if (!seen.has(rule)) {
        seen.add(rule)
        rules.push(rule)
      }
    }
    for (const rule of decls.carried ?? []) {
      if (!seen.has(rule)) {
        seen.add(rule)
        rules.push(rule)
      }
    }
  }
  // Prune `@container` bands whose target bones were all dropped so no dead CSS ships.
  const survivingIds = new Set(nodes.map((node) => node.id))
  for (const rule of bundle.extraRules) {
    if (rule.ids.length > 0 && rule.ids.every((id) => !survivingIds.has(id))) continue
    rules.push(rule)
  }
  return { tree, rules }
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
