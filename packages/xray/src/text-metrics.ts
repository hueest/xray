import { SPEC_LEAF } from './plate.ts'
import { EMPTY_STYLE, type IRNode } from './ir.ts'
import { isInlineish, pad, px, pxValue, type StyleCache, type WalkState } from './style-cache.ts'
// Capture-only text oracle for offline `@container` reflow bands; never bundled into render paths (ADR 0019).
import {
  measureLineStats,
  prepareWithSegments,
  layout,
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
  const parentLineHeight = first.parentElement
    ? (pxValue(state.styles.get(first.parentElement).lineHeight) ?? 0)
    : 0
  // Seed `text-line`; `markInk` finalizes `text-line` vs `text-block` from `ink` (ADR 0021, ADR 0022).
  const node: IRNode = {
    id: state.nextId++,
    el: null,
    kind: 'text-line',
    kids: [],
    depth,
    decls: { fallback: ['display: inline-block'] },
    style: EMPTY_STYLE,
    ink: {
      lineRects: [{ x: rect.x, y: rect.y, width, height }],
      lineCount: parentLineHeight > 0 ? Math.max(1, Math.round(height / parentLineHeight)) : 1,
      maxLineWidth: width,
      lineHeight: parentLineHeight,
    },
    box: { x: rect.x, y: rect.y, width: rectW, height: rectH },
  }
  if (width > 0 && height > 0) {
    node.decls.size = [
      `width: ${px(width)}`,
      `height: ${px(snapToLines(height, first.parentElement, state.styles))}`,
    ]
  }
  state.nodes.push(node)
  return node
}

/**
 * Align a text bar (or its reflow wrapper) to its line box.
 *
 * Solo bars align to the top with half-leading as block margin so row height holds in both normal
 * flow and flex/grid containers (`vertical-align: middle` centers on x-height rather than the glyph
 * box). Bars sharing a line stay centered. The margin lives in `decls.size` so sub-pixel glyph
 * differences still Template together.
 */
export function alignTextBar(node: IRNode, sharesLine: boolean, lineBox: number): void {
  if (sharesLine) {
    node.decls.fallback.push('vertical-align: middle')
    return
  }
  node.decls.fallback.push('vertical-align: top')
  const height = node.ink?.lineRects[0]?.height
  if (height === undefined || height >= lineBox) return
  node.decls.size?.push(`margin-block: ${px((lineBox - height) / 2)}`)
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
    if (!isInlineish(styles.get(host).display)) return host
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

function renderedLineCount(range: Range): number {
  const rects = Array.from(range.getClientRects())
  const tops: number[] = []
  for (const r of rects) {
    if (r.width === 0 && r.height === 0) continue
    if (!tops.some((t) => Math.abs(t - r.top) < 1)) tops.push(r.top)
  }
  return Math.max(1, tops.length)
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
  minWidth: number,
  maxWidth: number,
  maxLines: number,
): LineBand[] {
  const bands: LineBand[] = []
  let prev = -1
  for (let w = minWidth; w <= maxWidth; w++) {
    const lines = Math.min(maxLines, Math.max(1, layout(prepared, w, lh).lineCount))
    if (lines !== prev) {
      bands.push({ minWidth: w, lines })
      prev = lines
    }
    if (lines === 1) break
  }
  return bands
}

const REP_MIN_WIDTH = 16
// Upper sweep bound since breakpoints are derived after the walk.
const REP_MAX_WIDTH = 1920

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

  // Min-content width (maxWidth 1) checks for unbreakable tokens wider than the
  // container, where the browser overflows one line while pretext wraps.
  const longestToken = measureLineStats(prepared, 1).maxLineWidth
  if (longestToken > containerWidth + 0.5) return null

  // Guard against font substitution or wrap divergence at the capture width.
  const predictedAtCapture = Math.max(1, layout(prepared, containerWidth, lh).lineCount)
  if (predictedAtCapture !== renderedLineCount(range)) return null

  const clamp = activeLineClamp(parent, state.styles)
  const maxLines = clamp === null ? MAX_REP_LINES : Math.min(MAX_REP_LINES, clamp)
  const bands = lineCountStepFunction(prepared, lh, REP_MIN_WIDTH, REP_MAX_WIDTH, maxLines)
  if (bands.length < 2) return null

  const wrapperId = state.nextId++
  const boneId = state.nextId++
  // Leaf-scoped name prevents author `@container` rules from hijacking the bone's queries.
  const containerName = `xr-t${wrapperId}`

  const boneNode: IRNode = {
    id: boneId,
    el: null,
    kind: 'text-block',
    kids: [],
    depth: depth + 1,
    decls: { fallback: ['display: block', 'width: 100%'] },
    style: EMPTY_STYLE,
  }

  const wrapperNode: IRNode = {
    id: wrapperId,
    el: null,
    kind: 'container',
    kids: [boneNode],
    depth,
    decls: {
      fallback: [
        'display: inline-block',
        'container-type: inline-size',
        `container-name: ${containerName}`,
        // Use the definite wrapping width plus `max-width: 100%` instead of
        // `width: 100%`, because an empty bone collapses to 0 inside shrink-to-fit
        // ancestors and would fall back to the tallest baseline band.
        `width: ${px(containerWidth)}`,
        'max-width: 100%',
      ],
    },
    style: EMPTY_STYLE,
  }
  state.nodes.push(wrapperNode)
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
    // Wrapper never exceeds the rounded capture width, so bands above ceil(containerWidth) never match.
    if (!band || band.minWidth > Math.ceil(containerWidth)) continue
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

// `Range` rects measure tight glyphs rather than full line boxes. Round multi-line
// runs to whole line-heights, and cap single lines at line-height so tight headings
// do not grow the inline-block's line box and drift following rows down.
function snapToLines(height: number, parent: Element | null, styles: StyleCache): number {
  if (!parent) return height
  const lh = pxValue(styles.get(parent).lineHeight)
  if (lh === null || lh <= 0) return height
  if (height < lh * 1.5) return Math.min(height, lh)
  return Math.round(height / lh) * lh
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
