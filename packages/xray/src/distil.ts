import {
  boneBox,
  effectiveDecls,
  effectiveKids,
  effectiveKind,
  type IRBundle,
  type IRNode,
  type IRRect,
  type IRTextInk,
} from './ir.ts'
import { normalizeDisplay } from './css.ts'
import { type DiagnosticsCollector } from './diagnostics.ts'
import {
  boneSize,
  establishesInlineFlow,
  isInlineish,
  pad,
  px,
  pxValue,
  typeFacts,
} from './style-cache.ts'

// Small epsilon catches `opacity: 0.001` visually-hidden patterns while keeping faint readable ink.
const INVISIBLE_OPACITY = 0.01

// Single-line text leaf or thin `<span>` wrapper around one; icons only fold onto a single line.
function textLineUnitIR(kid: IRNode): boolean {
  if (kid.kind === 'text-line' && kid.kids.length === 0) return true
  if (kid.kind === 'container' && kid.kids.length === 1) {
    const only = kid.kids[0]
    return only !== undefined && only.kind === 'text-line' && only.kids.length === 0
  }
  return false
}

// Icon reads as a glyph when text-height, sharing the row, and within a word gap.
function boxGlyphGeometry(icon: IRRect, text: IRRect, lineHeight: number): boolean {
  if (lineHeight <= 0) return false
  if (icon.height > lineHeight * 1.5) return false
  const overlap = Math.min(icon.y + icon.height, text.y + text.height) - Math.max(icon.y, text.y)
  if (overlap < Math.min(icon.height, text.height) * 0.5) return false
  const gap =
    icon.x >= text.x + text.width ? icon.x - (text.x + text.width) : text.x - (icon.x + icon.width)
  return gap <= lineHeight * 0.6
}

function inkIsMultiLine(ink: IRTextInk): boolean {
  return ink.lineCount > 1
}

/**
 * Mark-ink pass: assign final Bone kinds from snapshotted IR, annotate invisible subtrees `dropped:
 * 'invisible'`, realize `markKind` collapses, and apply Absorb to single-Run contrast surfaces (ADR
 * 0021, ADR 0022).
 */
export function markInk(node: IRNode, inherited: InkVisibility = NOT_HIDDEN): void {
  // Opacity hides the whole group unoverridably; `visibility` inherits but descendants can re-show.
  const groupHidden =
    inherited.groupHidden || Number.parseFloat(node.style.opacity) <= INVISIBLE_OPACITY
  const visHidden =
    node.style.visibility === 'visible'
      ? false
      : node.style.visibility === 'hidden' || node.style.visibility === 'collapse'
        ? true
        : inherited.visHidden
  const childContext: InkVisibility = { groupHidden, visHidden }
  for (const kid of node.kids) markInk(kid, childContext)

  if (node.dropped === undefined) {
    if (groupHidden && !inherited.groupHidden) {
      node.dropped = { reason: 'invisible' }
    } else if (visHidden && !groupHidden && effectiveKids(node).length === 0) {
      node.dropped = { reason: 'invisible' }
    }
  }

  // Realize declared `data-xr-bone-kind` / Walker bones after invisibility so hidden nodes stay dropped.
  if (node.markKind !== undefined && node.dropped === undefined) {
    node.kind = node.markKind
    if (node.markKind === 'media') node.isMedia = true
    for (const kid of effectiveKids(node)) kid.dropped = { reason: 'collapsed' }
    const fallback: string[] = []
    const display: string[] = []
    if (isInlineish(node.style.display)) {
      display.push('display: inline-block')
      if (node.markKind === 'media') display.push('vertical-align: middle')
    } else {
      const disp = normalizeDisplay(node.style.display)
      if (disp && disp !== 'block') fallback.push(`display: ${disp}`)
    }
    if (node.markKind === 'text-line' || node.markKind === 'text-block')
      fallback.push(...typeFacts(node.style))
    // Text-block bars tile every `1lh`, so pin the captured line height.
    const lineHeight = pxValue(node.style.lineHeight)
    if (node.markKind === 'text-block' && lineHeight !== null)
      fallback.push(`line-height: ${px(lineHeight)}`)
    node.decls = {
      ...node.decls,
      fallback,
      ...(node.box
        ? {
            size: [
              ...display,
              ...boneSize(node.style, node.box, { hint: true, ratio: node.markKind === 'media' }),
            ],
          }
        : {}),
    }
    return
  }

  if (node.ink) {
    node.kind = inkIsMultiLine(node.ink) ? 'text-block' : 'text-line'
    return
  }

  if (node.el !== null && node.kids.length === 0) {
    if (node.isMedia) node.kind = 'media'
    // Upgrade only `container` seeds so explicit media or box kinds are not overwritten.
    else if (node.kind === 'container' && node.paint?.surface) node.kind = 'box'
    return
  }

  // Absorb: a contrast surface containing only a single label renders as one box Bone (ADR 0021).
  const effKids = effectiveKids(node)
  if (
    node.dropped === undefined &&
    effKids.length > 0 &&
    node.paint?.standsOut &&
    isLabelContent(node)
  ) {
    node.kind = 'box'
    for (const kid of effKids) kid.dropped = { reason: 'absorbed' }
    const fallback: string[] = []
    const display = isInlineish(node.style.display) ? ['display: inline-block'] : []
    const disp = normalizeDisplay(node.style.display)
    if (display.length === 0 && disp && disp !== 'block') fallback.push(`display: ${disp}`)
    node.decls = {
      ...node.decls,
      fallback,
      ...(node.box
        ? { size: [...display, ...boneSize(node.style, node.box, { hint: true, ratio: false })] }
        : {}),
    }
  }
}

function isLabelContent(node: IRNode): boolean {
  return effectiveKids(node).every(isLabelUnit)
}

function isLabelUnit(node: IRNode): boolean {
  const kind = effectiveKind(node)
  if (kind === 'text-line' || kind === 'text-block') return true
  if (kind !== 'container') return false
  // Recurse through single-child wrappers so reflow wrappers (two levels above their bar) still match.
  const kids = effectiveKids(node)
  const only = kids[0]
  return kids.length === 1 && only !== undefined && isLabelUnit(only)
}

interface InkVisibility {
  groupHidden: boolean
  visHidden: boolean
}

const NOT_HIDDEN: InkVisibility = { groupHidden: false, visHidden: false }

/**
 * Glyph-fold pass for non-flow rows (flex, grid, table): fold glyph-sized media into an adjacent
 * element-backed `text-line` via `folded` and `dropped: 'folded'` Annotations (ADR 0021, ADR
 * 0022).
 */
export function foldGlyphRowsIR(node: IRNode): void {
  for (const kid of node.kids) foldGlyphRowsIR(kid)
  if (establishesInlineFlow(node.style.display)) return
  const kids = node.kids
  if (kids.length <= 1) return
  const lineHeight = pxValue(node.style.lineHeight) ?? (pxValue(node.style.fontSize) ?? 0) * 1.2
  for (let i = 0; i < kids.length; i++) {
    const icon = kids[i]
    if (!icon || icon.kind !== 'media' || icon.el === null || !icon.box || icon.dropped) continue
    for (const j of [i - 1, i + 1]) {
      const unit = kids[j]
      // Skip dropped units so folding does not hide the icon with them.
      if (!unit || unit.el === null || !unit.box || unit.folded || unit.dropped) continue
      if (!textLineUnitIR(unit)) continue
      if (!boxGlyphGeometry(icon.box, unit.box, lineHeight)) continue
      const left = Math.min(icon.box.x, unit.box.x)
      const top = Math.min(icon.box.y, unit.box.y)
      const width = Math.max(icon.box.x + icon.box.width, unit.box.x + unit.box.width) - left
      const height = Math.max(icon.box.y + icon.box.height, unit.box.y + unit.box.height) - top
      const text = unit.kind === 'text-line' ? unit : unit.kids[0]
      const facts = text?.decls.fallback.filter((decl) => decl.startsWith('--xr-')) ?? []
      // Preserve the icon width while letting the text shrink only as far as it could alone.
      const min = sizeDim(text?.decls.size ?? [], 'min-width')
      unit.folded = {
        box: { x: left, y: top, width, height },
        decls: {
          fallback: ['display: inline-block', 'vertical-align: middle', ...facts],
          size: [
            `--xr-iw: ${px(width)}`,
            ...(min ? [`min-width: ${px(width - unit.box.width + min)}`] : []),
            `--xr-b: ${px(height)}`,
          ],
        },
      }
      icon.dropped = { reason: 'folded' }
      break
    }
  }
}

/**
 * Flatten pass: annotate geometry-redundant wrapper chains `flattened` under normal-flow parents so
 * Serialize splices them out without disturbing flex/grid item sizing or crossing Stitches (ADR
 * 0022).
 */
export function flattenIR(node: IRNode): void {
  if (node.kind === 'stitch') return
  for (const kid of node.kids) flattenIR(kid)
  // Flex and grid parents rely on the wrapper's own item sizing, so flatten only under normal flow.
  if (establishesInlineFlow(node.style.display)) {
    for (const kid of node.kids) markWrapperChain(kid)
  }
}

function markWrapperChain(node: IRNode): void {
  let cursor = node
  while (isPassthroughWrapper(cursor)) {
    cursor.flattened = true
    const only = cursor.kids[0]
    if (!only) break
    cursor = only
  }
}

// Keep wrappers carrying custom-property definitions, inherited layout props, pinned line-height,
// borders (hairlines fit inside the 1px box tolerance), margin, positioning, transforms, or
// non-coincident boxes (including boxless stitches) so splicing never shifts layout.
function isPassthroughWrapper(node: IRNode): boolean {
  if (node.kind !== 'container' || node.kids.length !== 1) return false
  if (node.decls.carried && node.decls.carried.length > 0) return false
  if (node.setsInherited) return false
  if (node.decls.fallback.some((decl) => decl.startsWith('line-height:'))) return false
  // Bones take their width from the page's rules, so a wrapper's own width still sizes its child.
  if (node.decls.author?.some((rule) => rule.decls.some((decl) => SIZING.test(decl)))) return false
  if (BORDER_WIDTHS.some((side) => pad(node.style[side]) > 0)) return false
  const child = node.kids[0]
  if (!child || !boxesCoincide(node.box, child.box)) return false
  if (!marginIsZero(node.style.margin)) return false
  if (node.style.position !== 'static') return false
  if (node.style.transform && node.style.transform !== 'none') return false
  return true
}

const SIZING = /^\s*(min-|max-)?(width|inline-size)\s*:/u

const BORDER_WIDTHS = [
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
] as const

function boxesCoincide(a: IRRect | undefined, b: IRRect | undefined): boolean {
  if (!a || !b) return false
  if (a.width <= 0 || a.height <= 0) return false
  return (
    Math.abs(a.x - b.x) <= 1 &&
    Math.abs(a.y - b.y) <= 1 &&
    Math.abs(a.width - b.width) <= 1 &&
    Math.abs(a.height - b.height) <= 1
  )
}

function marginIsZero(margin: string | undefined): boolean {
  if (!margin) return false
  return margin.split(/\s+/).every((v) => v === '0px' || v === '0')
}

/**
 * Superset pass: annotate any Bone wholly contained within a solid (`box` or `media`) Bone
 * `dropped: 'subset'`, then orphan-prune emptied containers (ADR 0022).
 */
export function supersetIR(root: IRNode, diagnostics: DiagnosticsCollector): void {
  const leaves: { node: IRNode; rect: Edges }[] = []
  collectLeaves(root, leaves, null)
  const solids = leaves.filter((leaf) => isSolidLeaf(effectiveKind(leaf.node)))
  for (const a of leaves) {
    if (a.node.dropped) continue
    for (const b of solids) {
      if (b.node === a.node || b.node.dropped) continue
      if (!coversFully(b.rect, a.rect)) continue
      // Break mutual-containment ties between two solids by keeping the lower id.
      if (
        coversFully(a.rect, b.rect) &&
        isSolidLeaf(effectiveKind(a.node)) &&
        b.node.id > a.node.id
      )
        continue
      a.node.dropped = { reason: 'subset', by: b.node.id }
      diagnostics.add('dropped-subset', { count: 1 })
      break
    }
  }
  pruneEmptyBranches(root)
}

interface Edges {
  left: number
  top: number
  right: number
  bottom: number
}

// Boxless non-solid leaves (such as `@container` text-block bones) inherit their
// nearest box-bearing ancestor's rect; solid leaves never fall back so they only
// superset areas they actually paint.
function collectLeaves(
  node: IRNode,
  out: { node: IRNode; rect: Edges }[],
  inherited: Edges | null,
): void {
  const own = edgesOf(node)
  const kind = effectiveKind(node)
  if (isLeaf(kind)) {
    const rect = own ?? (isSolidLeaf(kind) ? null : inherited)
    if (rect) out.push({ node, rect })
  }
  for (const kid of effectiveKids(node)) collectLeaves(kid, out, own ?? inherited)
}

function isLeaf(kind: IRNode['kind']): boolean {
  return kind === 'box' || kind === 'media' || kind === 'text-line' || kind === 'text-block'
}

function isSolidLeaf(kind: IRNode['kind']): boolean {
  return kind === 'box' || kind === 'media'
}

function edgesOf(node: IRNode): Edges | null {
  const b = boneBox(node)
  if (!b || b.width <= 0 || b.height <= 0) return null
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }
}

function coversFully(outer: Edges, inner: Edges): boolean {
  return (
    outer.left <= inner.left + 1 &&
    outer.top <= inner.top + 1 &&
    outer.right >= inner.right - 1 &&
    outer.bottom >= inner.bottom - 1
  )
}

// Drop containers emptied by Superset or Crop; leave originally empty spacers untouched.
function pruneEmptyBranches(node: IRNode): void {
  for (const kid of node.kids) pruneEmptyBranches(kid)
  if (node.kind !== 'container' || node.kids.length === 0) return
  if (node.kids.every((kid) => kid.dropped !== undefined)) node.dropped = { reason: 'orphaned' }
}

// Buffer clipping-ancestor folds for render-time reflow; applied per ancestor without compounding.
// Plate-level folds take no buffer.
const CROP_BUFFER = 1.5

/**
 * Crop pass: annotate Bones, hidden Bones, and empty containers past the Plate-level fold or their
 * nearest clipping ancestor's buffered fold `dropped: 'cropped'`, then orphan-prune emptied
 * containers (ADR 0022).
 *
 * Drops without spacers because off-screen or overflow-clipped shifts do not cause CLS. Measures
 * Plate-level folds from the Plate's top-left corner (ignoring pinned fixed/stuck-sticky nodes) and
 * targets the right edge horizontally (LTR).
 */
export function cropIR(
  root: IRNode,
  crop: { height: number; width: number },
  diagnostics: DiagnosticsCollector,
): void {
  const origin = plateOrigin(root)
  cropNode(root, origin.y + crop.height, origin.x + crop.width, null, diagnostics)
  pruneEmptyBranches(root)
}

// Fixed and stuck-sticky nodes track the window rather than the Plate, so they skip Plate-level folds.
function isPinned(node: IRNode): boolean {
  const { position, top } = node.style
  if (position === 'fixed') return true
  if (position !== 'sticky' || !node.box) return false
  return Math.abs(node.box.y - Number.parseFloat(top)) < 1
}

// Measure from the Plate's outermost non-pinned boxes so scroll position at capture does not shift the fold.
function plateOrigin(root: IRNode): { x: number; y: number } {
  let x = Number.POSITIVE_INFINITY
  let y = Number.POSITIVE_INFINITY
  const visit = (node: IRNode): void => {
    for (const kid of effectiveKids(node)) {
      if (isPinned(kid)) continue
      const edges = edgesOf(kid)
      if (!edges) {
        visit(kid)
        continue
      }
      x = Math.min(x, edges.left)
      y = Math.min(y, edges.top)
    }
  }
  visit(root)
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 }
}

function nodeClipsY(node: IRNode): boolean {
  if (!/^(auto|scroll|hidden|clip)$/.test(node.style.overflowY)) {
    return false
  }
  return (
    node.scrollHeight !== undefined &&
    node.clientHeight !== undefined &&
    node.scrollHeight > node.clientHeight + 1
  )
}

function nodeClipsX(node: IRNode): boolean {
  if (!/^(auto|scroll|hidden|clip)$/.test(node.style.overflowX)) {
    return false
  }
  return (
    node.scrollWidth !== undefined &&
    node.clientWidth !== undefined &&
    node.scrollWidth > node.clientWidth + 1
  )
}

function cropNode(
  node: IRNode,
  inheritedFoldBottom: number,
  inheritedFoldRight: number,
  inheritedAncestorBox: Edges | null,
  diagnostics: DiagnosticsCollector,
): void {
  const own = edgesOf(node)
  const pinned = isPinned(node)
  const foldBottom = pinned ? Number.POSITIVE_INFINITY : inheritedFoldBottom
  const foldRight = pinned ? Number.POSITIVE_INFINITY : inheritedFoldRight
  const kind = effectiveKind(node)
  // Drop hidden Bones and empty containers too so orphan pruning does not leave empty card Frames past the fold.
  const unpainted = kind === 'hidden' || (kind === 'container' && node.kids.length === 0)
  if ((isLeaf(kind) || unpainted) && !node.dropped) {
    // Zero-area nodes (boxless text-blocks, 0x0 icons, 0-wide spacers) inherit their nearest boxed ancestor's position.
    const rect = own ?? inheritedAncestorBox
    if (rect && (rect.top >= foldBottom || rect.left >= foldRight)) {
      node.dropped = { reason: 'cropped' }
      if (!unpainted) diagnostics.add('dropped-cropped', { count: 1 })
    }
  }
  // Tighten folds only for genuinely overflowing clip containers so wrapping layouts stay uncropped.
  const childFoldBottom =
    nodeClipsY(node) && own
      ? Math.min(foldBottom, own.top + CROP_BUFFER * (own.bottom - own.top))
      : foldBottom
  const childFoldRight =
    nodeClipsX(node) && own
      ? Math.min(foldRight, own.left + CROP_BUFFER * (own.right - own.left))
      : foldRight
  for (const kid of effectiveKids(node))
    cropNode(kid, childFoldBottom, childFoldRight, own ?? inheritedAncestorBox, diagnostics)
}

const MIN_TEMPLATE_RUN = 3
const TEMPLATE_SHAPE_TOLERANCE = 1
// Require a clear modal majority so alternating A/B runs are not normalized to the wrong shape.
const MIN_TEMPLATE_MAJORITY = 2 / 3
// NUL cannot appear inside structural hashes.
const SHAPE_SEP = '\0'

/**
 * Template pass: collapse consecutive structurally-similar surviving sibling cells into one modal
 * representative with median fixed dimensions and `count` (ADR 0022).
 *
 * Runs last so it compresses only on-screen survivors left after Crop, and prunes `extraRules`
 * anchored exclusively to collapsed cells.
 */
export function templateIR(bundle: IRBundle): void {
  const dropped = new Set<number>()
  collapseTemplateRuns(bundle.root, dropped)
  if (dropped.size > 0) {
    bundle.extraRules = bundle.extraRules.filter((rule) => !rule.ids.every((id) => dropped.has(id)))
  }
}

function collapseTemplateRuns(node: IRNode, dropped: Set<number>): void {
  // Folded survivors serialize as childless leaves.
  if (node.folded) return
  // Recurse bottom-up so inner templated cells become non-static before outer runs scan them.
  for (const kid of node.kids) collapseTemplateRuns(kid, dropped)
  const kids = node.kids
  if (kids.length < MIN_TEMPLATE_RUN) return
  const out: IRNode[] = []
  let i = 0
  while (i < kids.length) {
    const run = templateRun(kids, i)
    if (run.length >= MIN_TEMPLATE_RUN && hasModalMajority(run)) {
      out.push(synthesizeTemplate(run, dropped))
      i += run.length
    } else if (run.length >= MIN_TEMPLATE_RUN) {
      // Skip the whole no-majority run so re-anchoring inside it cannot normalize minority cells.
      for (const cell of run) out.push(cell)
      i += run.length
    } else {
      const kid = kids[i]
      if (kid) out.push(kid)
      i += 1
    }
  }
  node.kids = out
}

function templateRun(kids: readonly IRNode[], start: number): IRNode[] {
  const first = kids[start]
  if (!first || !isStaticCell(first)) return []
  const run: IRNode[] = [first]
  const shapes: string[][] = [cellShape(first)]
  for (let j = start + 1; j < kids.length; j += 1) {
    const kid = kids[j]
    if (!kid || !isStaticCell(kid)) break
    const shape = cellShape(kid)
    if (shapeDistance(shape, modalShape(shapes)) > TEMPLATE_SHAPE_TOLERANCE) break
    run.push(kid)
    shapes.push(shape)
  }
  return run
}

function hasModalMajority(run: readonly IRNode[]): boolean {
  const shapes = run.map(cellShape)
  const modalKey = modalShape(shapes).join(SHAPE_SEP)
  const exact = shapes.filter((shape) => shape.join(SHAPE_SEP) === modalKey).length
  return exact >= run.length * MIN_TEMPLATE_MAJORITY
}

function synthesizeTemplate(run: readonly IRNode[], dropped: Set<number>): IRNode {
  const modalKey = modalShape(run.map(cellShape)).join(SHAPE_SEP)
  const modalCells = run.filter((cell) => cellShape(cell).join(SHAPE_SEP) === modalKey)
  const template = modalCells[0] ?? run[0]
  if (!template) throw new Error('xray: empty template run')
  applyMedianDims(template, modalCells)
  // A flattened cell serializes as its sole child, so a count on the wrapper would never render.
  const repeated = template.flattened ? effectiveKids(template)[0] : template
  if (repeated) repeated.count = run.length
  for (const cell of run) if (cell !== template) collectSubtreeIds(cell, dropped)
  return template
}

// Cells must flatten to one static HTML string (no stitches, no nested templates, not dropped).
function isStaticCell(node: IRNode): boolean {
  if (node.dropped !== undefined) return false
  if (
    !node.flattened &&
    (node.kind === 'stitch' || node.ref !== undefined || node.count !== undefined)
  )
    return false
  return effectiveKids(node).every(isStaticCell)
}

// Exclude measured dimensions so cells of the same component match across varying text lengths.
function structuralHash(node: IRNode): string {
  if (node.structuralHash !== undefined) return node.structuralHash
  const decls = effectiveDecls(node)
  const sig: string[] = [...decls.fallback]
  for (const rule of decls.author ?? []) sig.push(...rule.decls)
  const hash = `${effectiveKind(node)}|${sig.toSorted().join(';')}`
  node.structuralHash = hash
  return hash
}

function cellShape(node: IRNode): string[] {
  const out: string[] = []
  const visit = (n: IRNode): void => {
    if (!n.flattened) out.push(structuralHash(n))
    for (const kid of effectiveKids(n)) visit(kid)
  }
  visit(node)
  return out.toSorted()
}

function modalShape(shapes: readonly string[][]): string[] {
  const counts = new Map<string, { shape: string[]; n: number }>()
  for (const shape of shapes) {
    const key = shape.join(SHAPE_SEP)
    const hit = counts.get(key)
    if (hit) hit.n += 1
    else counts.set(key, { shape, n: 1 })
  }
  let best = shapes[0] ?? []
  let bestN = 0
  for (const entry of counts.values()) {
    if (entry.n > bestN) {
      bestN = entry.n
      best = entry.shape
    }
  }
  return best
}

function shapeDistance(a: readonly string[], b: readonly string[]): number {
  let i = 0
  let j = 0
  let diff = 0
  while (i < a.length && j < b.length) {
    const x = a[i]
    const y = b[j]
    if (x === y) {
      i += 1
      j += 1
    } else if (x !== undefined && (y === undefined || x < y)) {
      diff += 1
      i += 1
    } else {
      diff += 1
      j += 1
    }
  }
  return diff + (a.length - i) + (b.length - j)
}

// Pair fixed-size bones by effective pre-order index and apply rounded medians;
// a kind guard skips cells whose DOM order differs.
function applyMedianDims(template: IRNode, cells: readonly IRNode[]): void {
  const lists = cells.map(fixedSizeLeaves)
  const target = fixedSizeLeaves(template)
  for (let i = 0; i < target.length; i += 1) {
    const leaf = target[i]
    if (!leaf) continue
    const leafDecls = effectiveDecls(leaf)
    if (!leafDecls.size) continue
    const leafKind = effectiveKind(leaf)
    const others: (readonly string[])[] = []
    for (const list of lists) {
      const other = list[i]
      if (!other) continue
      const otherDecls = effectiveDecls(other)
      if (effectiveKind(other) !== leafKind || !otherDecls.size) continue
      others.push(otherDecls.size)
    }
    let size = leafDecls.size
    for (const prop of MEDIAN_DIMS) {
      const value = medianRounded(others.flatMap((decls) => sizeDim(decls, prop) ?? []))
      if (value !== null) size = withDim(size, prop, value)
    }
    const ratios = others.map(sizeRatio).filter((ratio) => ratio !== null)
    const ratioW = medianRounded(ratios.map(([w]) => w))
    const ratioH = medianRounded(ratios.map(([, h]) => h))
    if (ratioW !== null && ratioH !== null)
      size = size.map((decl) =>
        decl.startsWith('aspect-ratio:') ? `aspect-ratio: ${ratioW} / ${ratioH}` : decl,
      )
    leafDecls.size = size
  }
}

const MEDIAN_DIMS = ['width', 'min-width', 'height', '--xr-iw'] as const

// Exclude `text-block` bones because they reflow via `@container` bands rather than fixed dimensions.
function fixedSizeLeaves(node: IRNode): IRNode[] {
  const out: IRNode[] = []
  const visit = (n: IRNode): void => {
    const kind = effectiveKind(n)
    if (
      !n.flattened &&
      (kind === 'text-line' || kind === 'box' || kind === 'media') &&
      effectiveDecls(n).size
    )
      out.push(n)
    for (const kid of effectiveKids(n)) visit(kid)
  }
  visit(node)
  return out
}

function sizeDim(decls: readonly string[], prop: string): number | null {
  for (const decl of decls) {
    const colon = decl.indexOf(':')
    if (colon > 0 && decl.slice(0, colon).trim() === prop) return pxValue(decl.slice(colon + 1))
  }
  return null
}

function sizeRatio(decls: readonly string[]): [number, number] | null {
  for (const decl of decls) {
    const match = /^aspect-ratio:\s*([\d.]+)\s*\/\s*([\d.]+)$/u.exec(decl)
    if (match) return [Number(match[1]), Number(match[2])]
  }
  return null
}

function withDim(decls: readonly string[], prop: string, value: number): string[] {
  return decls.map((decl) => {
    const colon = decl.indexOf(':')
    return colon > 0 && decl.slice(0, colon).trim() === prop ? `${prop}: ${value}px` : decl
  })
}

function medianRounded(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].toSorted((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const lo = sorted[mid - 1]
  const hi = sorted[mid]
  if (hi === undefined) return null
  const median = sorted.length % 2 === 0 && lo !== undefined ? (lo + hi) / 2 : hi
  return Math.round(median)
}

function collectSubtreeIds(node: IRNode, set: Set<number>): void {
  set.add(node.id)
  for (const kid of node.kids) collectSubtreeIds(kid, set)
}
