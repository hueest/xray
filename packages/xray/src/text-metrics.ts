import { SPEC_LEAF } from './plate.ts'
import { EMPTY_STYLE, type IRNode } from './ir.ts'
import {
  isInlineish,
  pad,
  px,
  pxValue,
  type StyleCache,
  typeFacts,
  type WalkState,
} from './style-cache.ts'
// Capture-only text oracle for offline `@container` reflow bands; never bundled into render paths (ADR 0019).
import {
  prepareWithSegments,
  layout,
  measureNaturalWidth,
  walkLineRanges,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'

/** Measure a Run of adjacent text nodes (plus any folded inline icons) into a synthetic text IRNode. */
export function textBar(
  run: readonly Text[],
  foldedMedia: readonly Element[],
  state: WalkState,
  depth: number,
): IRNode | null {
  const first = run[0]
  const last = run[run.length - 1]
  const doc = first?.ownerDocument
  if (!first || !last || !doc) return null
  if (run.every((node) => (node.textContent ?? '').trim() === '')) return null
  const range = doc.createRange()
  range.setStartBefore(first)
  range.setEndAfter(last)
  const rect = range.getBoundingClientRect()
  // Union any folded glyph-media boxes into the bar so one bone spans icon and text.
  let rectW = rect.width
  let rectH = rect.height
  if (foldedMedia.length > 0) {
    let left = rect.left
    let top = rect.top
    let right = rect.right
    let bottom = rect.bottom
    for (const m of foldedMedia) {
      const mr = m.getBoundingClientRect()
      left = Math.min(left, mr.left)
      top = Math.min(top, mr.top)
      right = Math.max(right, mr.right)
      bottom = Math.max(bottom, mr.bottom)
    }
    rectW = right - left
    rectH = bottom - top
  }
  const clipWin: ClippingWindow = { getComputedStyle: (el) => state.styles.get(el) }
  const { width, height } = clampToClipping(rectW, rectH, first.parentElement, clipWin)
  // Prefer `@container` reflow bands for wrapping prose; fall back to a measured bar otherwise (ADR 0019).
  const rep = textLineCountRep(run, range, height, first.parentElement, state, depth)
  if (rep) return rep
  const parentStyle = first.parentElement ? state.styles.get(first.parentElement) : undefined
  const pinned = parentStyle ? pxValue(parentStyle.lineHeight) : null
  const rendered = renderedLineCount(range)
  // `normal` line-height has no resolved px, so derive line height from the rendered run.
  const lineHeight = pinned || rect.height / rendered
  // Cap at rendered lines so a single line taller than its tight line box stays one line.
  const lineCount =
    lineHeight > 0 ? Math.min(rendered, Math.max(1, Math.round(height / lineHeight))) : 1
  // Seed `text-line`; `markInk` finalizes `text-line` vs `text-block` from `ink` (ADR 0021, ADR 0022).
  const node: IRNode = {
    id: state.nextId++,
    el: null,
    kind: 'text-line',
    kids: [],
    depth,
    decls: { fallback: ['display: inline-block', ...typeFacts(runStyle(run, state.styles))] },
    style: EMPTY_STYLE,
    ink: {
      lineRects: [{ x: rect.x, y: rect.y, width, height }],
      lineCount,
      maxLineWidth: width,
      lineHeight,
    },
    box: { x: rect.x, y: rect.y, width: rectW, height: rectH },
  }
  if (width > 0 && height > 0) {
    // Cap growth at the measured ink width while keeping `min-width` at the narrowest wrap width
    // so non-wrapping label rows still scroll instead of squeezing.
    node.decls.size = [`--xr-iw: ${px(width)}`]
    const style = runStyle(run, state.styles)
    const narrowest = ['nowrap', 'pre'].includes(style?.whiteSpace ?? '')
      ? width
      : Math.min(width, longestWord(run))
    if (narrowest > 0 && !/^(?:vertical|sideways)/u.test(parentStyle?.writingMode ?? ''))
      node.decls.size.push(`min-width: ${px(narrowest)}`)
    // `Range` rects measure tight glyphs rather than full line boxes; reserve whole line heights
    // for wrapped runs while single lines get their height from base CSS.
    if (lineCount > 1) {
      node.decls.size.push(`height: ${px(lineCount * lineHeight)}`)
      // Text-block bars tile every `1lh`, so pin the derived line height when CSS had `normal`.
      if (!pinned) node.decls.fallback.push(`line-height: ${px(lineHeight)}`)
    } else if (/^(?:vertical|sideways)/u.test(parentStyle?.writingMode ?? '')) {
      // Vertical text runs down the block axis, so height is its length rather than bar thickness.
      node.decls.size.push(`height: ${px(height)}`)
    }
  }
  state.nodes.push(node)
  return node
}

function longestWord(run: readonly Text[]): number {
  let widest = 0
  for (const node of run) {
    const range = node.ownerDocument.createRange()
    for (const word of node.data.matchAll(/\S+/gu)) {
      range.setStart(node, word.index)
      range.setEnd(node, word.index + word[0].length)
      widest = Math.max(widest, range.getBoundingClientRect().width)
    }
  }
  return widest
}

// Mixed-type runs take typography facts from the first visible text node.
function runStyle(run: readonly Text[], styles: StyleCache): CSSStyleDeclaration | undefined {
  const text = run.find((node) => (node.textContent ?? '').trim() !== '')
  return text?.parentElement ? styles.get(text.parentElement) : undefined
}

/**
 * Align a `text-line` Bone (or its reflow wrapper) and record its box height in `--xr-b`.
 *
 * Solo bars align to the top and hold their line box so row height holds in normal flow and
 * flex/grid containers (`vertical-align: middle` centers on x-height rather than the glyph box).
 * Shared bars hold their glyph box and follow the font baseline via `--xr-baseline`, while
 * explicit-height wrappers fall back to `vertical-align: middle`. Base CSS converts `--xr-b` into
 * block margins so bar thickness changes never shift layout, and keeping `--xr-b` in `decls.size`
 * lets rows with sub-pixel differences still Template together.
 */
export function alignTextBar(node: IRNode, sharesLine: boolean, lineBox: number): void {
  const { ink } = node
  // Wrapped and vertical runs already carry an explicit `height` that holds their box.
  const explicit = !ink || node.decls.size?.some((decl) => decl.startsWith('height:'))
  if (!sharesLine) node.decls.fallback.push('vertical-align: top')
  else if (explicit) node.decls.fallback.push('vertical-align: middle')
  else node.decls.fallback.push('--xr-baseline: "\\200b"')
  if (explicit) return
  // Cap at line-height so tight headings (`line-height < 1`) do not grow the inline-block's line
  // box and drift following rows down.
  const glyphBox = Math.min(ink.lineRects[0]?.height ?? 0, ink.lineHeight)
  node.decls.size?.push(`--xr-b: ${px(sharesLine ? glyphBox : Math.max(glyphBox, lineBox))}`)
}

// Generic families do not name a concrete face, so canvas `measureText` cannot match browser wrapping.
const GENERIC_FONT_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
])

function firstFontFamily(fontFamily: string): string | null {
  const first = splitTopLevelComma(fontFamily)[0]
  if (first === undefined) return null
  const trimmed = first.trim().replace(/^['"]|['"]$/g, '')
  return trimmed === '' ? null : trimmed.toLowerCase()
}

function splitTopLevelComma(value: string): string[] {
  const out: string[] = []
  let cur = ''
  let quote = ''
  for (const ch of value) {
    if (quote) {
      if (ch === quote) quote = ''
      cur += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      cur += ch
    } else if (ch === ',') {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

function canvasFontShorthand(cs: CSSStyleDeclaration): string | null {
  const sizePx = pxValue(cs.fontSize)
  if (sizePx === null || sizePx <= 0) return null
  const parts: string[] = []
  if (cs.fontStyle && cs.fontStyle !== 'normal') parts.push(cs.fontStyle)
  if (cs.fontWeight && cs.fontWeight !== 'normal' && cs.fontWeight !== '400')
    parts.push(cs.fontWeight)
  parts.push(`${sizePx}px`)
  parts.push(cs.fontFamily)
  return parts.join(' ')
}

// Pretext requires real Canvas 2D `measureText` and `Intl.Segmenter`; layout-less test envs fail this gate.
function hasUsableTextMetrics(win: Window): boolean {
  if (!('Intl' in win) || !('Segmenter' in Intl)) return false
  try {
    const ctx = win.document.createElement('canvas').getContext('2d')
    if (!ctx || typeof ctx.measureText !== 'function') return false
    const w = ctx.measureText('xray').width
    return typeof w === 'number' && Number.isFinite(w) && w > 0
  } catch {
    return false
  }
}

// Inline wrappers do not constrain wrapping; climb to the nearest block-level host.
function wrappingBlock(parent: Element | null, styles: StyleCache): Element | null {
  for (let host = parent; host; host = host.parentElement) {
    const display = styles.get(host).display
    // A `display: contents` element has no box to wrap in.
    if (!isInlineish(display) && display !== 'contents') return host
  }
  return parent
}

function innerContentWidth(el: Element, styles: StyleCache): number {
  const cs = styles.get(el)
  return (
    el.getBoundingClientRect().width -
    pad(cs.paddingLeft) -
    pad(cs.paddingRight) -
    pad(cs.borderLeftWidth) -
    pad(cs.borderRightWidth)
  )
}

// Group fragments whose vertical midpoint falls inside the current line so mixed font sizes stay
// on one line while overlapping lines under tight line-height stay separate.
function renderedLineCount(range: Range): number {
  let lines = 0
  let top = 0
  let bottom = 0
  for (const r of Array.from(range.getClientRects())) {
    if (r.width === 0 && r.height === 0) continue
    const middle = r.top + r.height / 2
    if (lines > 0 && middle >= top && middle <= bottom) {
      top = Math.min(top, r.top)
      bottom = Math.max(bottom, r.bottom)
      continue
    }
    lines += 1
    top = r.top
    bottom = r.bottom
  }
  return Math.max(1, lines)
}

// Pretext measures unclamped text, so cap reflow bands at any active `-webkit-line-clamp`.
// Check the clamp + box-orient pair rather than computed `display`, because Chromium
// normalizes `display: -webkit-box` to `flow-root`.
function activeLineClamp(parent: Element | null, styles: StyleCache): number | null {
  for (let el = parent; el; el = el.parentElement) {
    const cs = styles.get(el)
    const clamp = Number.parseInt(cs.getPropertyValue('-webkit-line-clamp'), 10)
    if (!Number.isFinite(clamp) || clamp <= 0) continue
    const orient = cs.getPropertyValue('-webkit-box-orient')
    if (orient === 'vertical' || orient === 'block-axis') return clamp
  }
  return null
}

interface LineBand {
  minWidth: number
  lines: number
}

// Bounds the `@container` band stack so extreme-narrow widths cannot emit dozens of bands.
const MAX_REP_LINES = 16

function lineCountStepFunction(
  prepared: PreparedTextWithSegments,
  lh: number,
  maxWidth: number,
  maxLines: number,
): LineBand[] {
  const linesAt = (width: number): number =>
    Math.min(maxLines, Math.max(1, layout(prepared, width, lh).lineCount))
  // Line counts decrease monotonically with width, so binary search finds each wrap step without sweeping thousands of px.
  const firstWhere = (from: number, test: (width: number) => boolean): number => {
    let lo = from
    let hi = maxWidth + 1
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (test(mid)) hi = mid
      else lo = mid + 1
    }
    return lo
  }
  const bands: LineBand[] = []
  // Pretext breaks words wider than the line while CSS overflows by default, so start where the longest word fits.
  let width = firstWhere(1, (w) => !breaksWord(prepared, w))
  while (width <= maxWidth) {
    const lines = linesAt(width)
    bands.push({ minWidth: width, lines })
    if (lines === 1) break
    width = firstWhere(width + 1, (w) => linesAt(w) < lines)
  }
  return bands
}

function breaksWord(prepared: PreparedTextWithSegments, width: number): boolean {
  let broken = false
  walkLineRanges(prepared, width, ({ start, end }) => {
    if (start.graphemeIndex !== 0 || end.graphemeIndex !== 0) broken = true
  })
  return broken
}

// Emit a leaf-scoped `@container` wrapper + `text-block` bone whose height steps at
// each wrap width, or return null to fall back to a fixed pill bar (ADR 0019).
function textLineCountRep(
  run: readonly Text[],
  range: Range,
  height: number,
  parent: Element | null,
  state: WalkState,
  depth: number,
): IRNode | null {
  if (!parent) return null
  if (state.canvasMetrics === undefined) state.canvasMetrics = hasUsableTextMetrics(state.win)
  if (!state.canvasMetrics) return null

  const block = wrappingBlock(parent, state.styles)
  if (!block) return null
  const cs = state.styles.get(block)

  // Fixed px line-height is required for `calc(lines * lh)` to stay exact.
  const lh = pxValue(state.styles.get(parent).lineHeight) ?? pxValue(cs.lineHeight)
  if (lh === null || lh <= 0) return null

  const fontCs = state.styles.get(parent)
  const family = firstFontFamily(fontCs.fontFamily)
  if (family === null || GENERIC_FONT_FAMILIES.has(family)) return null
  const font = canvasFontShorthand(fontCs)
  if (font === null) return null

  // Reject wrap modes pretext does not model.
  if (cs.textAlign === 'justify') return null
  if (cs.hyphens === 'auto') return null
  if (cs.wordBreak === 'break-all') return null
  const ws = cs.whiteSpace === '' ? 'normal' : cs.whiteSpace
  if (ws !== 'normal' && ws !== 'pre-wrap') return null

  const containerWidth = innerContentWidth(block, state.styles)
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return null

  // Single-line runs stay a thin pill bar rather than a full-height block.
  if (height < lh * 1.5) return null

  const text = run.map((node) => node.textContent ?? '').join('')
  if (text.trim() === '') return null

  const letterSpacing = pxValue(fontCs.letterSpacing) ?? 0
  const wordBreak = fontCs.wordBreak === 'keep-all' ? 'keep-all' : 'normal'
  let prepared: PreparedTextWithSegments
  try {
    prepared = prepareWithSegments(text, font, {
      whiteSpace: ws === 'pre-wrap' ? 'pre-wrap' : 'normal',
      wordBreak,
      letterSpacing,
    })
  } catch {
    return null
  }

  // Keep single-line Runs as `text-line` Bones and guard against wrap divergence at capture.
  const predictedAtCapture = Math.max(1, layout(prepared, containerWidth, lh).lineCount)
  if (predictedAtCapture === 1 || predictedAtCapture !== renderedLineCount(range)) return null

  const clamp = activeLineClamp(parent, state.styles)
  // Fall back if unclamped capture exceeds the band cap so the baseline is not shorter than captured.
  if (clamp === null && predictedAtCapture > MAX_REP_LINES) return null
  const maxLines = clamp === null ? MAX_REP_LINES : Math.min(MAX_REP_LINES, clamp)
  const oneLine = Math.ceil(measureNaturalWidth(prepared))
  const bands = lineCountStepFunction(prepared, lh, oneLine, maxLines)
  // Fall back when a single band adds nothing over a pill bar, or when an overflowing word breaks pretext parity.
  if (bands.length < 2 || (bands[0]?.minWidth ?? 0) > Math.ceil(containerWidth)) return null

  const wrapperId = state.nextId++
  const containerId = state.nextId++
  const boneId = state.nextId++
  // Leaf-scoped name prevents author `@container` rules from hijacking the bone's queries.
  const containerName = `xr-t${wrapperId}`

  const boneNode: IRNode = {
    id: boneId,
    el: null,
    kind: 'text-block',
    kids: [],
    depth: depth + 2,
    decls: {
      fallback: ['display: block', 'width: 100%', ...typeFacts(runStyle(run, state.styles))],
    },
    style: EMPTY_STYLE,
  }
  // Separate query container so inline-size containment inherits the wrapper's grid column rather than collapsing to 0.
  const containerNode: IRNode = {
    id: containerId,
    el: null,
    kind: 'container',
    kids: [boneNode],
    depth: depth + 1,
    decls: {
      fallback: ['container-type: inline-size', `container-name: ${containerName}`],
    },
    style: EMPTY_STYLE,
  }
  // Grid track stands in for the dropped text's min/max-content width so empty Bones do not collapse in shrink-to-fit boxes.
  const wrapperNode: IRNode = {
    id: wrapperId,
    el: null,
    kind: 'container',
    kids: [containerNode],
    depth,
    decls: {
      fallback: [
        'display: inline-grid',
        'width: 100%',
        `grid-template-columns: minmax(${px(bands[0]?.minWidth ?? 0)}, ${px(oneLine)})`,
      ],
    },
    style: EMPTY_STYLE,
  }
  state.nodes.push(wrapperNode)
  state.nodes.push(containerNode)
  state.nodes.push(boneNode)

  // Emit ascending `min-width` bands at `SPEC_LEAF` so the widest matching band wins by source order.
  let order = 0
  const baseline = bands[0]
  if (!baseline) return null
  state.extraRules.push({
    ids: [boneId],
    decls: [`height: calc(${baseline.lines} * ${px(lh)})`],
    spec: SPEC_LEAF,
    order: order++,
  })
  for (let i = 1; i < bands.length; i++) {
    const band = bands[i]
    if (!band) continue
    state.extraRules.push({
      ids: [boneId],
      decls: [`height: calc(${band.lines} * ${px(lh)})`],
      container: [`${containerName} (min-width: ${px(band.minWidth)})`],
      spec: SPEC_LEAF,
      order: order++,
    })
  }

  return wrapperNode
}

interface ClippingStyle {
  overflowX: string
  overflowY: string
  paddingTop: string
  paddingBottom: string
  paddingLeft: string
  paddingRight: string
  borderTopWidth: string
  borderBottomWidth: string
  borderLeftWidth: string
  borderRightWidth: string
}

interface ClippingWindow {
  getComputedStyle(element: Element): ClippingStyle
}

/**
 * Clamp a text Run's measured box against clipping ancestors' content boxes.
 *
 * `Range` rects ignore ancestor overflow clipping such as `-webkit-line-clamp` and `text-overflow:
 * ellipsis`, so without clamping they over-measure.
 */
export function clampToClipping(
  width: number,
  height: number,
  fromParent: Element | null,
  win: ClippingWindow,
): { width: number; height: number } {
  for (let host = fromParent; host; host = host.parentElement) {
    const cs = win.getComputedStyle(host)
    const clipsX = cs.overflowX !== 'visible'
    const clipsY = cs.overflowY !== 'visible'
    if (!clipsX && !clipsY) continue
    const hrect = host.getBoundingClientRect()
    if (clipsY) {
      const inner =
        hrect.height -
        pad(cs.paddingTop) -
        pad(cs.paddingBottom) -
        pad(cs.borderTopWidth) -
        pad(cs.borderBottomWidth)
      if (inner > 0) height = Math.min(height, inner)
    }
    if (clipsX) {
      const inner =
        hrect.width -
        pad(cs.paddingLeft) -
        pad(cs.paddingRight) -
        pad(cs.borderLeftWidth) -
        pad(cs.borderRightWidth)
      if (inner > 0) width = Math.min(width, inner)
    }
  }
  return { width, height }
}
