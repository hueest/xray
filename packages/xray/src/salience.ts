/** Read-only slice of computed style properties needed by the Salience scorer. */
export interface CssReader {
  getPropertyValue: (property: string) => string
}

/** Rendered bounding box dimensions in pixels. */
export interface SalienceRect {
  width: number
  height: number
}

/** SRGB color with straight alpha in 0..1. */
export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/** Ancestor and reference measurements a node's Salience is scored against. */
export interface SalienceContext {
  /** Nearest painted ancestor background, or null when nothing behind paints (treated as white). */
  behind: Rgba | null
  /** Reference font-size in px for type-scale; non-positive values fall back to 16px. */
  baseFontSizePx: number
  /** Reference area in px squared for size; non-positive values score size as 0. */
  rootAreaPx: number
}

/** Per-axis visual Salience scores (each 0..1) plus a weighted convenience blend. */
export interface Salience {
  /** Fill, border, or shadow contrast against what sits behind the node. */
  contrast: number
  /** Layout rhythm from padding, margin, gap, border width, and explicit alignment. */
  spacing: number
  /** Rendered area relative to the reference area. */
  size: number
  /** Font size and weight relative to the base font size. */
  typeScale: number
  /** Weighted blend of the four axes. */
  score: number
}

// Fast-path parser for computed `rgb()`/`rgba()` values; unparseable colors read as no paint.
function parseRgb(value: string): Rgba | null {
  const match = /rgba?\(([^)]+)\)/.exec(value)
  if (!match?.[1]) return null
  const parts = match[1].split(/[,/]/).map((p) => Number.parseFloat(p.trim()))
  const [r, g, b] = parts
  if (r === undefined || g === undefined || b === undefined) return null
  return { r, g, b, a: parts.length > 3 ? (parts[3] ?? 1) : 1 }
}

function hasPaintedImage(backgroundImage: string): boolean {
  return /url\(|gradient\(/.test(backgroundImage)
}

function channelDistance(a: Rgba, b: Rgba): number {
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)
}

// Matches `FILL_CONTRAST` in measure.ts (~24 per channel).
const FILL_CONTRAST = 72
const FILL_CONTRAST_MAX = 384
const BORDER_WIDTH_SATURATION = 4
const SPACING_SATURATION = 64
const TYPE_SCALE_SATURATION = 2.5
const BOLD_WEIGHT = 700
const NORMAL_WEIGHT = 400
const DEFAULT_FONT_SIZE = 16

// Contrast and size lead because a bone exists when something paints at visible scale.
const WEIGHTS = { contrast: 0.35, size: 0.3, typeScale: 0.2, spacing: 0.15 } as const

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0
  if (n < 0) return 0
  if (n > 1) return 1
  return n
}

function pad(value: string): number {
  const n = Number.parseFloat(value)
  return Number.isFinite(n) ? n : 0
}

function ramp(value: number, lo: number, hi: number): number {
  if (hi <= lo) return value > lo ? 1 : 0
  return clamp01((value - lo) / (hi - lo))
}

// Take the max of fill, border, and shadow so any one strong differentiator reads as a surface.
function contrastAxis(cs: CssReader, ctx: SalienceContext): number {
  // Assume a white page ground when no ancestor paints.
  const behind = ctx.behind ?? { r: 255, g: 255, b: 255, a: 1 }

  let fill = 0
  if (hasPaintedImage(cs.getPropertyValue('background-image'))) {
    fill = 1
  } else {
    const bg = parseRgb(cs.getPropertyValue('background-color'))
    if (bg && bg.a >= 0.5) {
      fill = ramp(channelDistance(bg, behind), FILL_CONTRAST, FILL_CONTRAST_MAX) * bg.a
    }
  }

  let border = 0
  const borderStyle = cs.getPropertyValue('border-style')
  const hasBorderStyle = borderStyle !== '' && borderStyle !== 'none' && borderStyle !== 'hidden'
  if (hasBorderStyle || borderHasVisibleSide(cs)) {
    const width = maxBorderWidth(cs)
    const bc = parseRgb(
      cs.getPropertyValue('border-color') || cs.getPropertyValue('border-top-color'),
    )
    const colorContrasts = bc !== null && bc.a >= 0.5 && channelDistance(bc, behind) > FILL_CONTRAST
    if (width > 0 && colorContrasts) {
      border = ramp(width, 0, BORDER_WIDTH_SATURATION)
    }
  }

  const boxShadow = cs.getPropertyValue('box-shadow')
  const shadow = boxShadow !== '' && boxShadow !== 'none' ? 1 : 0

  return clamp01(Math.max(fill, border, shadow))
}

function borderHasVisibleSide(cs: CssReader): boolean {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const style = cs.getPropertyValue(`border-${side}-style`)
    if (style !== '' && style !== 'none' && style !== 'hidden') return true
  }
  return false
}

function maxBorderWidth(cs: CssReader): number {
  const shorthand = pad(cs.getPropertyValue('border-width'))
  let max = shorthand
  for (const side of ['top', 'right', 'bottom', 'left']) {
    max = Math.max(max, pad(cs.getPropertyValue(`border-${side}-width`)))
  }
  return max
}

function spacingAxis(cs: CssReader): number {
  let total = 0
  // Use absolute values so negative pull-in margins still count as rhythm.
  for (const box of ['padding', 'margin']) {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      total += Math.abs(pad(cs.getPropertyValue(`${box}-${side}`)))
    }
  }
  total += Math.abs(pad(cs.getPropertyValue('row-gap')))
  total += Math.abs(pad(cs.getPropertyValue('column-gap')))
  total += maxBorderWidth(cs)

  let score = ramp(total, 0, SPACING_SATURATION)

  // Explicit alignment imposes layout rhythm without reserving a pixel length.
  if (hasExplicitAlignment(cs)) score = Math.max(score, 0.2)

  return clamp01(score)
}

function hasExplicitAlignment(cs: CssReader): boolean {
  const inert = new Set(['', 'normal', 'stretch', 'start', 'flex-start', 'baseline', 'auto'])
  for (const prop of ['justify-content', 'align-content', 'justify-items', 'align-items']) {
    if (!inert.has(cs.getPropertyValue(prop).trim())) return true
  }
  return false
}

function sizeAxis(rect: SalienceRect, ctx: SalienceContext): number {
  if (ctx.rootAreaPx <= 0) return 0
  const area = Math.max(0, rect.width) * Math.max(0, rect.height)
  const fraction = clamp01(area / ctx.rootAreaPx)
  // Sqrt tracks perceived linear scale so mid-size cards are not crushed by full-bleed sections.
  return clamp01(Math.sqrt(fraction))
}

function typeScaleAxis(cs: CssReader, ctx: SalienceContext): number {
  const base = ctx.baseFontSizePx > 0 ? ctx.baseFontSizePx : DEFAULT_FONT_SIZE
  const sizePx = pad(cs.getPropertyValue('font-size'))
  if (sizePx <= 0) return 0
  const sizeRatio = sizePx / base

  // Cap the weight bump at 1.3x so bold body copy gains emphasis without dominating size.
  const weightRaw = Number.parseFloat(cs.getPropertyValue('font-weight'))
  const weight = Number.isFinite(weightRaw) ? weightRaw : NORMAL_WEIGHT
  const weightBump = 1 + 0.3 * clamp01((weight - NORMAL_WEIGHT) / (BOLD_WEIGHT - NORMAL_WEIGHT))

  return ramp(sizeRatio * weightBump, 1, TYPE_SCALE_SATURATION)
}

/**
 * Score a node's visual relevance from measurable visual signals only (ADR 0019).
 *
 * Intentionally ignores tag names, ARIA, and rasterized pixels so classification stays
 * markup-agnostic.
 */
export function salience(cs: CssReader, rect: SalienceRect, ctx: SalienceContext): Salience {
  const contrast = contrastAxis(cs, ctx)
  const spacing = spacingAxis(cs)
  const size = sizeAxis(rect, ctx)
  const typeScale = typeScaleAxis(cs, ctx)
  const score = clamp01(
    contrast * WEIGHTS.contrast +
      size * WEIGHTS.size +
      typeScale * WEIGHTS.typeScale +
      spacing * WEIGHTS.spacing,
  )
  return { contrast, spacing, size, typeScale, score }
}
