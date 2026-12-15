import {
  BOUNDARY_ATTR,
  type CropLimits,
  type PlateRule,
  type LeafKind,
  ROOT_ATTR,
  SPEC_CONTEXT,
} from './plate.ts'
import {
  eachView,
  effectiveKids,
  EMPTY_STYLE,
  indexById,
  type IRBundle,
  type IRNode,
  type PlateIR,
  snapshotStyle,
  type ViewIR,
} from './ir.ts'
import { normalizeDisplay } from './css.ts'
import { createDiagnostics, type DiagnosticsCollector } from './diagnostics.ts'
import {
  boneSize,
  establishesInlineFlow,
  isInlineish,
  pad,
  px,
  pxValue,
  StyleCache,
  type WalkState,
} from './style-cache.ts'
import { cropIR, flattenIR, foldGlyphRowsIR, markInk, supersetIR, templateIR } from './distil.ts'
import { alignTextBar, textBar } from './text-metrics.ts'
import { copyRules } from './css-extract.ts'

/** Options for capturing a live DOM subtree into a Plate. */
export interface CaptureOptions {
  /** Plate name from the virtual-module specifier. */
  name: string
  /** Collect limits (ADR 0022); refuse capture if the surviving tree exceeds any axis. */
  collect?: CollectLimits
  /** Plate-level Crop bounds from the Plate's top-left corner. Default: 2400px down, 150vw across. */
  crop?: CropLimits
  /** Optional capture-only programmable Walker (ADR 0018); never persisted. */
  walker?: XrayCaptureWalker
  /**
   * Skip the Stitch guard on the top-level roots. Set true only for manual roots whose own
   * `data-xr-boundary` bounds this plate; auto roots keep false so a direct-child nested
   * `<Skeleton>` stitches instead of leaking inline (ADR 0006, ADR 0014).
   */
  captureRootIsBoundary?: boolean
}

// Capture-only DOM Hints; subordinate to the Stitch guard (ADR 0006, ADR 0018).
const XR_IGNORE_ATTR = 'data-xr-ignore'
const XR_BONE_KIND_ATTR = 'data-xr-bone-kind'

const LEAF_KINDS: readonly LeafKind[] = ['text-line', 'text-block', 'media', 'box', 'hidden']

function asLeafKind(value: string): LeafKind | null {
  return LEAF_KINDS.find((kind) => kind === value) ?? null
}

/** Decision returned by a Walker `element` hook and applied by `applyWalker` (ADR 0018). */
export type WalkerDecision =
  | { type: 'ignore' }
  | { type: 'bone'; kind?: LeafKind }
  | { type: 'keep' }

/** Context passed to a Walker's `element` hook; helpers return pure decisions (ADR 0018). */
export interface CaptureWalkerContext {
  el: Element
  /** Drop this element and its subtree. */
  ignore(): WalkerDecision
  /** Collapse this element's subtree into one Bone, inferring the kind when omitted. */
  bone(opts?: { kind?: LeafKind }): WalkerDecision
  /** Defer to the default classifier and descend into children. */
  keep(): WalkerDecision
}

/**
 * Capture-only programmable customization hook applied top-down over measured IR (ADR 0018, ADR
 * 0022).
 */
export interface XrayCaptureWalker {
  /** Inspect each non-boundary element; `ignore` and `bone` stop descent while `keep` recurses. */
  element?(ctx: CaptureWalkerContext): WalkerDecision
}

/** Identity helper providing type inference when authoring a Walker (ADR 0018). */
export function defineXrayCaptureWalker(walker: XrayCaptureWalker): XrayCaptureWalker {
  return walker
}

function isElementNode(node: ChildNode): node is Element {
  return node.nodeType === 1
}

function isTextNode(node: ChildNode): node is Text {
  return node.nodeType === 3
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'TEMPLATE', 'NOSCRIPT', 'TITLE'])

const MEDIA_TAGS = new Set([
  'IMG',
  'SVG',
  'VIDEO',
  'CANVAS',
  'PICTURE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'PROGRESS',
  'METER',
  'AUDIO',
])

// Detect `::before`/`::after` content that sized the element, since Bones drop generated content.
function hasGeneratedContent(el: Element, win: Window): boolean {
  return (['::before', '::after'] as const).some((pseudo) => {
    const content = win.getComputedStyle(el, pseudo).content
    return !['', 'none', 'normal', '""'].includes(content)
  })
}

// Media whose height scales with width keeps aspect-ratio instead of a fixed height.
const SCALING_MEDIA_TAGS = new Set(['IMG', 'SVG', 'VIDEO', 'CANVAS', 'PICTURE', 'OBJECT', 'EMBED'])

// Exclude Stitch markers and Hints from text runs so the walk reads them individually.
const RUN_BREAKER_ATTRS = [BOUNDARY_ATTR, ROOT_ATTR, XR_IGNORE_ATTR, XR_BONE_KIND_ATTR]
  .map((attr) => `[${attr}]`)
  .join(',')
const RUN_BREAKERS = [...MEDIA_TAGS, RUN_BREAKER_ATTRS].join(',')

// Only fold pure-inline text wrappers; any non-inline descendant (such as a badge
// or inline-block chip) must stay its own Bone.
function isInlineTextElement(el: Element, cs: CSSStyleDeclaration, styles: StyleCache): boolean {
  if (cs.display !== 'inline') return false
  if (MEDIA_TAGS.has(el.tagName.toUpperCase())) return false
  if (el.matches(RUN_BREAKER_ATTRS)) return false
  if (el.querySelector(RUN_BREAKERS) !== null) return false
  for (const desc of el.querySelectorAll('*')) {
    if (SKIP_TAGS.has(desc.tagName.toUpperCase())) continue
    if (styles.get(desc).display !== 'inline') return false
  }
  return true
}

function collectInlineText(el: Element, into: Text[]): void {
  for (const child of Array.from(el.childNodes)) {
    if (isTextNode(child)) into.push(child)
    else if (isElementNode(child) && !SKIP_TAGS.has(child.tagName.toUpperCase()))
      collectInlineText(child, into)
  }
}

function runTextRect(run: readonly Text[]): DOMRect | null {
  const first = run[0]
  const last = run[run.length - 1]
  const doc = first?.ownerDocument
  if (!first || !last || !doc) return null
  const r = doc.createRange()
  r.setStartBefore(first)
  r.setEndAfter(last)
  return r.getBoundingClientRect()
}

// Require the next sibling to be actual inline text so a leading icon cannot fold
// against a non-text box and get dropped when an empty run flushes.
function nextTextRect(nodes: readonly ChildNode[], i: number, styles: StyleCache): DOMRect | null {
  const next = nodes[i + 1]
  if (!next) return null
  if (isTextNode(next)) {
    if ((next.textContent ?? '').trim() === '') return null
    const doc = next.ownerDocument
    if (!doc) return null
    const r = doc.createRange()
    r.selectNode(next)
    return r.getBoundingClientRect()
  }
  if (isElementNode(next) && isInlineTextElement(next, styles.get(next), styles))
    return next.getBoundingClientRect()
  return null
}

// Display-agnostic Glyph-fold geometry: text-height, sharing the row, and within a word gap (ADR 0021).
function glyphGeometry(mediaRect: DOMRect, adj: DOMRect | null, lineHeight: number): boolean {
  if (lineHeight <= 0 || !adj) return false
  if (mediaRect.height > lineHeight * 1.5) return false
  const overlap = Math.min(mediaRect.bottom, adj.bottom) - Math.max(mediaRect.top, adj.top)
  if (overlap < Math.min(mediaRect.height, adj.height) * 0.5) return false
  const gap = mediaRect.left >= adj.right ? mediaRect.left - adj.right : adj.left - mediaRect.right
  return gap <= lineHeight * 0.6
}

function foldsAsGlyph(
  mediaCs: CSSStyleDeclaration,
  mediaRect: DOMRect,
  adj: DOMRect | null,
  lineHeight: number,
): boolean {
  return isInlineish(mediaCs.display) && glyphGeometry(mediaRect, adj, lineHeight)
}

/**
 * Apply a programmable Walker top-down over measured IR elements (ADR 0018, ADR 0022).
 *
 * Skips synthetic nodes and Stitches so a Walker cannot cross a nested `<Skeleton>` boundary (ADR
 * 0006); sets `dropped: 'ignored'` or `markKind` for `markInk` to realize.
 */
export function applyWalker(node: IRNode, walker: XrayCaptureWalker): void {
  if (!walker.element) return
  for (const kid of node.kids) {
    if (kid.el === null || kid.kind === 'stitch') {
      applyWalker(kid, walker)
      continue
    }
    const decision = walker.element({
      el: kid.el,
      ignore: () => ({ type: 'ignore' }),
      bone: (opts) => ({ type: 'bone', ...(opts?.kind ? { kind: opts.kind } : {}) }),
      keep: () => ({ type: 'keep' }),
    })
    if (decision.type === 'ignore') {
      kid.dropped = { reason: 'ignored' }
    } else if (decision.type === 'bone') {
      kid.markKind = decision.kind ?? inferLeafKind(kid.el)
    } else {
      applyWalker(kid, walker)
    }
  }
}

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

function parseRgb(value: string): Rgba | null {
  const match = /rgba?\(([^)]+)\)/.exec(value)
  if (!match?.[1]) return null
  const parts = match[1].split(/[,/]/).map((p) => Number.parseFloat(p.trim()))
  const [r, g, b] = parts
  if (r === undefined || g === undefined || b === undefined) return null
  return { r, g, b, a: parts.length > 3 ? (parts[3] ?? 1) : 1 }
}

const rgbCache = new Map<string, Rgba | null>()

// Browsers serialize computed modern colors (like `oklch()`) verbatim; fall back to
// 1x1 canvas readback so non-rgb fills are still resolved to sRGB.
function toRgb(value: string, win: Window): Rgba | null {
  const direct = parseRgb(value)
  if (direct) return direct
  const cached = rgbCache.get(value)
  if (cached !== undefined) return cached
  let result: Rgba | null = null
  try {
    const ctx = win.document.createElement('canvas').getContext('2d')
    if (ctx) {
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
      if (r !== undefined && g !== undefined && b !== undefined) {
        result = { r, g, b, a: (a ?? 255) / 255 }
      }
    }
  } catch {
    result = null
  }
  rgbCache.set(value, result)
  return result
}

function hasPaintedImage(cs: CSSStyleDeclaration): boolean {
  return /url\(|gradient\(/.test(cs.backgroundImage)
}

function hasVisibleBackground(cs: CSSStyleDeclaration, win: Window): boolean {
  if (hasPaintedImage(cs)) return true
  const bg = toRgb(cs.backgroundColor, win)
  return bg !== null && bg.a > 0
}

// Channel-sum contrast threshold (~24 per channel).
const FILL_CONTRAST = 72

function nearestPaintedBackground(el: Element, win: Window, styles: StyleCache): Rgba | null {
  for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const candidate = toRgb(styles.get(ancestor).backgroundColor, win)
    if (candidate && candidate.a > 0) return candidate
  }
  return null
}

function hasContrastingFill(
  el: Element,
  cs: CSSStyleDeclaration,
  win: Window,
  styles: StyleCache,
): boolean {
  if (hasPaintedImage(cs)) return true
  const bg = toRgb(cs.backgroundColor, win)
  if (!bg || bg.a < 0.5) return false
  // Assume a white page ground when no ancestor paints.
  const base = nearestPaintedBackground(el, win, styles) ?? { r: 255, g: 255, b: 255, a: 1 }
  return Math.abs(bg.r - base.r) + Math.abs(bg.g - base.g) + Math.abs(bg.b - base.b) > FILL_CONTRAST
}

// Hairlines show at much lower contrast than fills (~8 per channel after alpha).
const FRAME_CONTRAST = 24

const BORDER_SIDES = ['top', 'right', 'bottom', 'left'] as const

// Resolve the opaque backdrop under a border so contrast checks compare against what shows behind it.
// Return null when an image, gradient, or dark default canvas prevents reducing the backdrop to one color.
function surfaceUnder(el: Element, win: Window, styles: StyleCache): Rgba | null {
  const fills: Rgba[] = []
  let opaque = false
  for (let node: Element | null = el; node && !opaque; node = node.parentElement) {
    const cs = styles.get(node)
    if (hasPaintedImage(cs)) return null
    const fill = toRgb(cs.backgroundColor, win)
    if (!fill || fill.a <= 0) continue
    fills.push(fill)
    opaque = fill.a >= 1
  }
  if (!opaque && /\bdark\b/u.test(styles.get(win.document.documentElement).colorScheme ?? '')) {
    return null
  }
  let under: Rgba = { r: 255, g: 255, b: 255, a: 1 }
  for (const fill of fills.toReversed()) {
    under = {
      r: fill.r * fill.a + under.r * (1 - fill.a),
      g: fill.g * fill.a + under.g * (1 - fill.a),
      b: fill.b * fill.a + under.b * (1 - fill.a),
      a: 1,
    }
  }
  return under
}

// Measure a border side's alpha-weighted contrast from the backdrop; fall back to mid-range
// distance when the backdrop cannot be reduced to one color.
function sideContrast(
  side: (typeof BORDER_SIDES)[number],
  cs: CSSStyleDeclaration,
  under: Rgba | null,
  win: Window,
): number {
  if (pad(cs.getPropertyValue(`border-${side}-width`)) <= 0) return 0
  const color = toRgb(cs.getPropertyValue(`border-${side}-color`), win)
  if (!color) return 0
  const distance = under
    ? Math.abs(color.r - under.r) + Math.abs(color.g - under.g) + Math.abs(color.b - under.b)
    : 382
  return color.a * distance
}

// Paint only visible border sides with the Frame token so hover-only transparent borders stay invisible.
function frameDecls(
  el: Element,
  cs: CSSStyleDeclaration,
  win: Window,
  styles: StyleCache,
): string[] {
  if (BORDER_SIDES.every((side) => pad(cs.getPropertyValue(`border-${side}-width`)) <= 0)) return []
  const under = surfaceUnder(el, win, styles)
  const shown = BORDER_SIDES.filter((side) => sideContrast(side, cs, under, win) > FRAME_CONTRAST)
  if (shown.length === BORDER_SIDES.length) return ['border-color: var(--xr-frame)']
  return shown.map((side) => `border-${side}-color: var(--xr-frame)`)
}

// Borders thinner than 2px read as hairlines rather than a standalone Absorb surface.
const OUTLINE_MIN_WIDTH = 2

// Decide whether an element reads as one shape for Absorb (contrasting fill, shadow, or visible outline).
function standsOut(el: Element, cs: CSSStyleDeclaration, win: Window, styles: StyleCache): boolean {
  if (hasContrastingFill(el, cs, win, styles)) return true
  if (cs.boxShadow && cs.boxShadow !== 'none') return true
  const thick = BORDER_SIDES.filter(
    (side) => pad(cs.getPropertyValue(`border-${side}-width`)) >= OUTLINE_MIN_WIDTH,
  )
  if (thick.length === 0) return false
  const under = surfaceUnder(el, win, styles)
  return thick.some((side) => sideContrast(side, cs, under, win) > FILL_CONTRAST)
}

function rgbaString(c: Rgba): string {
  return c.a < 1 ? `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})` : `rgb(${c.r}, ${c.g}, ${c.b})`
}

// Resolve canvas-backed paint signals at Measure time so Distil passes stay DOM-free (ADR 0022).
function resolvePaint(
  el: Element,
  cs: CSSStyleDeclaration,
  state: WalkState,
): NonNullable<IRNode['paint']> {
  const bg = toRgb(cs.backgroundColor, state.win)
  const radius = cs.borderRadius
  return {
    surface: hasVisibleBackground(cs, state.win),
    ...(bg && bg.a > 0 ? { bg: rgbaString(bg) } : {}),
    standsOut: standsOut(el, cs, state.win, state.styles),
    ...(radius && radius !== '0px' ? { radius } : {}),
  }
}

/** Measured size of a capture's surviving tree along each Collect axis (ADR 0022). */
export type CaptureSize = { nodes: number; breadth: number; depth: number }

/** Collect size axis that a refused capture exceeded. */
export type CollectAxis = 'nodes' | 'breadth' | 'depth'

/**
 * Thrown before CSS extraction when a capture's surviving tree exceeds a Collect limit, preventing
 * oversized subtrees from stalling the main thread.
 */
export class CaptureTooLargeError extends Error {
  readonly size: CaptureSize
  readonly axis: CollectAxis
  readonly max: number
  /** Alias for `size.nodes`. */
  readonly nodeCount: number
  /** Shared diagnostic code for oversized captures. */
  readonly code = 'too-large' as const
  constructor(size: CaptureSize, axis: CollectAxis, max: number) {
    super(
      `xray: capture ${axis} ${size[axis]} over the limit ${max} ` +
        `(nodes ${size.nodes}, breadth ${size.breadth}, depth ${size.depth})`,
    )
    this.name = 'CaptureTooLargeError'
    this.size = size
    this.axis = axis
    this.max = max
    this.nodeCount = size.nodes
  }
}

/** Collect-stage size caps enforced per axis when defined (ADR 0022). */
export type CollectLimits = {
  maxNodes?: number
  maxBreadth?: number
  maxDepth?: number
}

/** Options for measuring a single View with `captureView` or `captureBundle`. */
export interface CaptureViewOptions {
  /** Collect limits; throws `CaptureTooLargeError` before CSS extraction when exceeded. */
  collect?: CollectLimits
  /** Plate-level Crop bounds from the Plate's top-left corner. Default: 2400px down, 150vw across. */
  crop?: CropLimits
  /** Optional capture-only programmable Walker (ADR 0018); never persisted. */
  walker?: XrayCaptureWalker
  /**
   * Skip the Stitch guard on the top-level roots. Set true only for manual roots whose own
   * `data-xr-boundary` bounds this plate (ADR 0006, ADR 0014).
   */
  captureRootIsBoundary?: boolean
}

function build(
  walked: { root: IRNode; nodes: IRNode[]; extraRules: PlateRule[] },
  doc: Document,
  win: Window,
  styles: StyleCache,
  diagnostics: DiagnosticsCollector,
  collect?: CollectLimits,
  walker?: XrayCaptureWalker,
): IRBundle {
  const bundle: IRBundle = { root: walked.root, nodes: walked.nodes, extraRules: walked.extraRules }
  // Run Walker and `markInk` before the Collect gate so hidden or ignored subtrees
  // do not push borderline captures over limits.
  if (walker?.element) applyWalker(bundle.root, walker)
  markInk(bundle.root)
  // Gate before `copyRules` so oversized subtrees are refused before CSS matching.
  const gated =
    collect?.maxNodes !== undefined ||
    collect?.maxBreadth !== undefined ||
    collect?.maxDepth !== undefined
  if (gated) {
    const size = measureTree(bundle.root)
    if (collect?.maxNodes !== undefined && size.nodes > collect.maxNodes)
      throw new CaptureTooLargeError(size, 'nodes', collect.maxNodes)
    if (collect?.maxBreadth !== undefined && size.breadth > collect.maxBreadth)
      throw new CaptureTooLargeError(size, 'breadth', collect.maxBreadth)
    if (collect?.maxDepth !== undefined && size.depth > collect.maxDepth)
      throw new CaptureTooLargeError(size, 'depth', collect.maxDepth)
  }
  const flat = copyRules(
    walked.nodes,
    doc,
    win,
    styles,
    diagnostics,
    walked.extraRules,
    indexById(bundle.root),
  )
  // Pull out the root text-context rule; `emit` rebuilds all node-anchored rules from the IR.
  const contextRule = flat.find((rule) => rule.spec === SPEC_CONTEXT && rule.ids.length === 0)
  if (contextRule) bundle.contextRule = contextRule
  return bundle
}

// Fixed pass order (ADR 0022): normalize (Glyph-fold, Flatten), drop imperceptible
// bones (Superset, Crop), then compress surviving on-screen runs (Template last).
function runPasses(
  bundle: IRBundle,
  crop: { height: number; width: number },
  diagnostics: DiagnosticsCollector,
): void {
  foldGlyphRowsIR(bundle.root)
  flattenIR(bundle.root)
  supersetIR(bundle.root, diagnostics)
  cropIR(bundle.root, crop, diagnostics)
  templateIR(bundle)
}

const NO_CROP = { height: Number.POSITIVE_INFINITY, width: Number.POSITIVE_INFINITY }

/**
 * Run the per-View Distil passes across every View of `plate` and merge pass diagnostics into each
 * View (ADR 0022).
 */
export function distilPlate(plate: PlateIR): void {
  eachView(plate, (view) => {
    const diagnostics = createDiagnostics()
    // Default unset `crop` to Infinity so manually-built bundles fold only at clipping ancestors.
    runPasses(view.bundle, view.crop ?? NO_CROP, diagnostics)
    const list = diagnostics.list()
    if (list.length > 0) view.diagnostics = [...(view.diagnostics ?? []), ...list]
  })
}

// Walk `effectiveKids` excluding the synthetic root so limits measure surviving output.
function measureTree(root: IRNode): CaptureSize {
  let nodes = 0
  let depth = 0
  const perLevel: number[] = []
  const visit = (node: IRNode, d: number): void => {
    nodes += 1
    if (d > depth) depth = d
    perLevel[d] = (perLevel[d] ?? 0) + 1
    for (const kid of effectiveKids(node)) visit(kid, d + 1)
  }
  for (const kid of effectiveKids(root)) visit(kid, 1)
  let breadth = 0
  for (let d = 1; d <= depth; d += 1) {
    const w = perLevel[d] ?? 0
    if (w > breadth) breadth = w
  }
  return { nodes, depth, breadth }
}

function measureBundle(
  roots: readonly Element[],
  options: CaptureViewOptions = {},
): { bundle: IRBundle; win: Window; diagnostics: DiagnosticsCollector } {
  const doc = roots[0]?.ownerDocument
  const win = doc?.defaultView
  if (!doc || !win) throw new Error('xray: capture roots must be attached to a document')
  const diagnostics = createDiagnostics()
  const styles = new StyleCache(win)
  const walked = walkAll(roots, win, styles, diagnostics, options.captureRootIsBoundary ?? false)
  const bundle = build(walked, doc, win, styles, diagnostics, options.collect, options.walker)
  return { bundle, win, diagnostics }
}

/**
 * Measure a subtree into a raw `IRBundle` with node declarations populated.
 *
 * @internal
 */
export function captureBundle(
  roots: readonly Element[],
  options: CaptureViewOptions = {},
): IRBundle {
  return measureBundle(roots, options).bundle
}

// Fixed vertical default matches the Sweep height so captures stay consistent across screen sizes.
const DEFAULT_CROP_HEIGHT = 2400
const DEFAULT_CROP_WIDTHS = 1.5

function cropPx(value: number | string, axis: 'height' | 'width', win: Window): number {
  const length = typeof value === 'string' ? cssLengthPx(value, win) : value
  if (length >= 0) return length
  throw new Error(`xray: crop.${axis} must be a length of zero or more, got "${value}"`)
}

// Resolve any CSS length or `calc()` via a hidden probe using `outline-offset`, which accepts only lengths.
function cssLengthPx(value: string, win: Window): number {
  const probe = win.document.createElement('div')
  probe.style.display = 'none'
  // Use `!important` against page rules, and add 1px so an unresolved `var()` (0) differs from 0px (1).
  probe.style.setProperty('outline-offset', `calc(${value} + 1px)`, 'important')
  if (probe.style.outlineOffset === '') return Number.NaN
  win.document.documentElement.append(probe)
  const length = Number.parseFloat(win.getComputedStyle(probe).outlineOffset) - 1
  probe.remove()
  return length
}

/**
 * Measure one View's subtree and append it to `plate` (or create a new unnamed `PlateIR`),
 * deferring Distil passes to `distilPlate` (ADR 0022).
 */
export function captureView(
  roots: readonly Element[],
  options: CaptureViewOptions = {},
  plate?: PlateIR,
): PlateIR {
  const { bundle, win, diagnostics } = measureBundle(roots, options)
  const list = diagnostics.list()
  // Resolve Crop lengths now because CSS lengths need the page and `window` moves during a Sweep (ADR 0022).
  const view: ViewIR = {
    width: win.innerWidth,
    crop: {
      height: cropPx(options.crop?.height ?? DEFAULT_CROP_HEIGHT, 'height', win),
      width: cropPx(options.crop?.width ?? win.innerWidth * DEFAULT_CROP_WIDTHS, 'width', win),
    },
    bundle,
    ...(list.length > 0 ? { diagnostics: list } : {}),
  }
  if (plate) {
    plate.views.push(view)
    return plate
  }
  return { name: '', views: [view], breakpoints: [] }
}

function walkAll(
  roots: readonly Element[],
  win: Window,
  styles: StyleCache,
  diagnostics: DiagnosticsCollector,
  captureRootIsBoundary = false,
): { root: IRNode; nodes: IRNode[]; extraRules: PlateRule[] } {
  const state: WalkState = {
    nextId: 1,
    nodes: [],
    win,
    styles,
    diagnostics,
    extraRules: [],
  }
  const kids: IRNode[] = []
  for (const root of roots) {
    // Only skip the Stitch guard on a manual root (its own boundary); auto roots
    // may be direct-child nested `<Skeleton>` boundaries that must stitch (ADR 0006, ADR 0014).
    const node = walk(root, state, 1, captureRootIsBoundary)
    if (node) kids.push(node)
  }
  // Keep synthetic root (id 0) out of `state.nodes` so Collect limits and rule ordering skip it.
  const root: IRNode = {
    id: 0,
    el: null,
    kind: 'root',
    kids,
    depth: 0,
    decls: { fallback: [] },
    style: EMPTY_STYLE,
  }
  return { root, nodes: state.nodes, extraRules: state.extraRules }
}

function walk(el: Element, state: WalkState, depth: number, isCaptureRoot = false): IRNode | null {
  const tag = el.tagName.toUpperCase()
  if (SKIP_TAGS.has(tag)) {
    state.diagnostics.add('dropped-tag')
    return null
  }
  const cs = state.styles.get(el)
  if (cs.display === 'none') {
    // `display: none` has no box to measure; `visibility: hidden` and low `opacity`
    // are descended instead so `markInk` can preserve `visibility: visible` children (ADR 0022).
    state.diagnostics.add('dropped-tag')
    return null
  }

  // Stitch guard runs before Hints and Walker so nested `<Skeleton>` boundaries
  // cannot leak inline into the parent plate (ADR 0006, ADR 0018).
  if (!isCaptureRoot) {
    const refName = el.getAttribute(BOUNDARY_ATTR) ?? el.getAttribute(ROOT_ATTR)
    if (refName) {
      return {
        id: state.nextId++,
        el: null,
        kind: 'stitch',
        kids: [],
        depth,
        decls: { fallback: [] },
        style: EMPTY_STYLE,
        ref: refName,
      }
    }
  }

  return hintWalk(el, cs, state, depth)
}

function hintWalk(
  el: Element,
  cs: CSSStyleDeclaration,
  state: WalkState,
  depth: number,
): IRNode | null {
  if (el.hasAttribute(XR_IGNORE_ATTR)) return ignoreElement(state)
  // Descend normally on `data-xr-bone-kind` and tag `markKind` so `markInk` collapses
  // the measured subtree uniformly with Walker bones (ADR 0018, ADR 0022).
  const kindAttr = el.getAttribute(XR_BONE_KIND_ATTR)
  if (kindAttr !== null) {
    const kind = asLeafKind(kindAttr.trim())
    if (kind !== null) return defaultClassify(el, cs, state, depth, kind)
    state.diagnostics.add('dropped-tag')
  }
  return defaultClassify(el, cs, state, depth)
}

function ignoreElement(state: WalkState): null {
  state.diagnostics.add('dropped-tag')
  return null
}

// Gate `scroll*`/`client*` reads on non-visible overflow to avoid forcing layout on every node.
function snapshotClipInputs(el: Element, cs: CSSStyleDeclaration, node: IRNode): void {
  if (cs.overflowY !== 'visible') {
    node.scrollHeight = el.scrollHeight
    node.clientHeight = el.clientHeight
  }
  if (cs.overflowX !== 'visible') {
    node.scrollWidth = el.scrollWidth
    node.clientWidth = el.clientWidth
  }
}

function inferLeafKind(el: Element): LeafKind {
  return MEDIA_TAGS.has(el.tagName.toUpperCase()) ? 'media' : 'box'
}

type Band = { y: number; height: number }

function bandsOverlap(a: Band, b: Band): boolean {
  return Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
}

// Treat `display: contents` nodes via their kids and boxless nodes (such as Stitches)
// as overlapping so adjacent text bars stay centered rather than assuming an empty line.
function crossesLine(node: IRNode, line: Band): boolean {
  const box = node.box
  if (!box) return true
  if (box.width > 0 && box.height > 0) return bandsOverlap(box, line)
  return node.kids.some((kid) => crossesLine(kid, line))
}

const INHERITED_LAYOUT = ['textAlign', 'direction', 'writingMode'] as const

function defaultClassify(
  el: Element,
  cs: CSSStyleDeclaration,
  state: WalkState,
  depth: number,
  markKind?: LeafKind,
): IRNode | null {
  const tag = el.tagName.toUpperCase()
  const rect = el.getBoundingClientRect()
  const node: IRNode = {
    id: state.nextId++,
    el,
    kind: 'container',
    kids: [],
    depth,
    decls: { fallback: [] },
    style: snapshotStyle(cs),
    box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    paint: resolvePaint(el, cs, state),
  }
  const parent = el.parentElement
  const pcs = parent && state.styles.get(parent)
  if (pcs && INHERITED_LAYOUT.some((prop) => cs[prop] !== pcs[prop])) node.setsInherited = true
  state.nodes.push(node)
  const fallback = node.decls.fallback
  if (markKind !== undefined) node.markKind = markKind
  snapshotClipInputs(el, cs, node)

  if (MEDIA_TAGS.has(tag)) {
    node.isMedia = true
    node.kind = 'media'
    // Inline media keeps `inline-block` and `vertical-align: middle` at fallback so responsive
    // author rules (like `display: none` or `vertical-align: top`) still override it, while `emit()`
    // normalizes author `display: inline` to `inline-block` on leaf Bones.
    const inline = isInlineish(cs.display)
    if (inline) fallback.push('display: inline-block', 'vertical-align: middle')
    else if (!/flex|grid/u.test(pcs?.display ?? '')) fallback.push('width: fit-content')
    // Replaced elements with degenerate boxes (such as overflow-painting chart SVGs)
    // fall back to their sole parent's content box as the honest paint area.
    let { width, height } = rect
    if ((width < 8 || height < 8) && parent && pcs && parent.childElementCount === 1) {
      const prect = parent.getBoundingClientRect()
      const pw = prect.width - pad(pcs.paddingLeft) - pad(pcs.paddingRight)
      const ph = prect.height - pad(pcs.paddingTop) - pad(pcs.paddingBottom)
      if (pw * ph > width * height) {
        width = pw
        height = ph
      }
    }
    const size = boneSize(
      node.style,
      { x: rect.x, y: rect.y, width, height },
      { hint: true, ratio: SCALING_MEDIA_TAGS.has(tag) },
    )
    // Keep height in fallback so author rules (such as `height: 100%` inside a ratio box) can override it.
    node.decls.size = size.filter((decl) => !decl.startsWith('height:'))
    fallback.push(...size.filter((decl) => decl.startsWith('height:')))
    return node
  }

  const kids: IRNode[] = []
  // Coalesce adjacent text, pure-inline wrappers, and glyph-sized icons into one Run
  // within normal flow; flex/grid/table parents blockify each child instead (ADR 0021).
  const flowParent = establishesInlineFlow(cs.display)
  const lineHeight = pxValue(cs.lineHeight) ?? (pxValue(cs.fontSize) ?? 0) * 1.2
  let textRun: Text[] = []
  let foldedMedia: Element[] = []
  const lines = new Map<IRNode, Band | null>()
  let hasInlineBox = false
  const flushTextRun = () => {
    if (textRun.length === 0) {
      foldedMedia = []
      return
    }
    const kid = textBar(textRun, foldedMedia, state, depth + 1)
    if (kid) {
      kids.push(kid)
      lines.set(kid, kid.box ?? runTextRect(textRun))
    }
    textRun = []
    foldedMedia = []
  }
  const childNodes = Array.from(el.childNodes)
  for (let i = 0; i < childNodes.length; i++) {
    const child = childNodes[i]
    if (!child) continue
    if (isElementNode(child)) {
      if (flowParent && isInlineTextElement(child, state.styles.get(child), state.styles)) {
        collectInlineText(child, textRun)
        continue
      }
      if (
        flowParent &&
        MEDIA_TAGS.has(child.tagName.toUpperCase()) &&
        !child.matches(RUN_BREAKER_ATTRS)
      ) {
        // Check for non-whitespace text so an icon does not fold into a run that makes no bar.
        const adj = textRun.some((text) => (text.textContent ?? '').trim() !== '')
          ? runTextRect(textRun)
          : nextTextRect(childNodes, i, state.styles)
        if (foldsAsGlyph(state.styles.get(child), child.getBoundingClientRect(), adj, lineHeight)) {
          foldedMedia.push(child)
          continue
        }
      }
      flushTextRun()
      const kid = walk(child, state, depth + 1)
      if (kid) {
        kids.push(kid)
        if (flowParent && isInlineish(state.styles.get(child).display)) hasInlineBox = true
      }
    } else if (isTextNode(child)) {
      textRun.push(child)
    }
  }
  flushTextRun()
  // Loose text in a flex or grid container is an item of its own, so nothing
  // shares its line. Elsewhere the measured boxes decide: display values miss an
  // inline box behind `display: contents` or inside a table cell.
  const ownItems = /\b(?:flex|grid)\b/u.test(cs.display)
  // An inline or `display: contents` element has no line of its own: its text
  // sits on a line an ancestor lays out, next to boxes this node cannot see.
  const centred =
    cs.display === 'inline' ||
    cs.display === 'contents' ||
    /^(?:vertical|sideways)/u.test(cs.writingMode ?? '')
  const ownLineHeight = pxValue(cs.lineHeight) ?? 0
  for (const [bar, line] of lines) {
    const sharesLine =
      centred ||
      (!ownItems &&
        (!line ||
          kids.some((kid) => {
            if (kid === bar) return false
            const other = lines.get(kid)
            return other ? bandsOverlap(other, line) : crossesLine(kid, line)
          })))
    alignTextBar(bar, sharesLine, Math.max(ownLineHeight, bar.ink?.lineHeight ?? 0))
  }

  if (kids.length > 0) {
    node.kids = kids
    // Spell out UA-default displays (table parts, list items, inline spans) because
    // bones render as `<div>`s and author CSS rarely restates UA defaults.
    const branchDisplay = normalizeDisplay(cs.display)
    if (branchDisplay && branchDisplay !== 'block') {
      fallback.push(`display: ${branchDisplay}`)
    }
    fallback.push(...frameDecls(el, cs, state.win, state.styles))
    // Pin resolved px line-height on rows with text or inline boxes so smaller captions
    // or badges do not inherit a taller line box from the root context rule.
    if (lines.size > 0 || hasInlineBox) {
      const lh = pxValue(cs.lineHeight)
      if (lh !== null) fallback.push(`line-height: ${px(lh)}`)
    }
    return node
  }

  const painted = hasVisibleBackground(cs, state.win)
  // Keep `display: inline-block` at fallback so responsive `display: none` still overrides it, while
  // `emit()` normalizes author `display: inline` to `inline-block` on leaf Bones.
  const inline = isInlineish(cs.display)
  if (inline) fallback.push('display: inline-block')
  const disp = normalizeDisplay(cs.display)
  if (!inline && disp && disp !== 'block') fallback.push(`display: ${disp}`)
  if (painted) {
    // Keep an intrinsic width hint only when generated content sized the element, since Bones drop it.
    node.kind = 'box'
    node.decls.size = boneSize(node.style, rect, {
      hint: hasGeneratedContent(el, state.win),
      ratio: false,
    })
  } else {
    // Unpainted empty elements act as spacers whose min-size author CSS may override.
    fallback.push(
      'box-sizing: border-box',
      `min-height: ${px(rect.height)}`,
      ...frameDecls(el, cs, state.win, state.styles),
    )
  }
  return node
}
