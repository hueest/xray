import type { PlateRule, SaveReport, Span } from './plate.ts'

const FONT_SIZE_PX = 16

const toPx = (value: string, unit: string) =>
  Number.parseFloat(value) * (unit === 'px' ? 1 : FONT_SIZE_PX)

// Each breakpoint is the first integer px width of the View above the boundary.
function thresholdsOf(condition: string): number[] {
  const out: number[] = []
  const push = (raw: number, exclusiveBelow: boolean) => {
    const bp = exclusiveBelow ? (Number.isInteger(raw) ? raw + 1 : Math.ceil(raw)) : Math.ceil(raw)
    if (Number.isFinite(bp) && bp > 0) out.push(bp)
  }
  for (const m of condition.matchAll(/min-width:\s*([\d.]+)(px|em|rem)/g)) {
    push(toPx(m[1] ?? '', m[2] ?? 'px'), false)
  }
  for (const m of condition.matchAll(/max-width:\s*([\d.]+)(px|em|rem)/g)) {
    push(toPx(m[1] ?? '', m[2] ?? 'px'), true)
  }
  // Strict bounds (`>`, `<=` on the upper side, `<`) push the next View to raw + 1.
  for (const m of condition.matchAll(/width\s*(>=?)\s*([\d.]+)(px|em|rem)/g)) {
    push(toPx(m[2] ?? '', m[3] ?? 'px'), m[1] === '>')
  }
  for (const m of condition.matchAll(/width\s*(<=?)\s*([\d.]+)(px|em|rem)/g)) {
    push(toPx(m[2] ?? '', m[3] ?? 'px'), m[1] === '<=')
  }
  for (const m of condition.matchAll(/([\d.]+)(px|em|rem)\s*(<=?)\s*width/g)) {
    push(toPx(m[1] ?? '', m[2] ?? 'px'), m[3] === '<')
  }
  return out
}

/**
 * Derive sorted viewport width thresholds from a plate's copied media rules and any observed
 * `matchMedia` queries (ADR 0004).
 */
export function deriveBreakpoints(
  rules: readonly PlateRule[],
  matchMediaQueries: readonly string[] = [],
): number[] {
  const set = new Set<number>()
  for (const rule of rules) {
    for (const condition of rule.media ?? []) {
      for (const bp of thresholdsOf(condition)) set.add(bp)
    }
  }
  for (const query of matchMediaQueries) {
    for (const bp of thresholdsOf(query)) set.add(bp)
  }
  return [...set].toSorted((a, b) => a - b)
}

/** Half-open viewport width interval `[min, max)` owned by a View. */
export interface ViewSpan {
  min?: number
  max?: number
}

/** Return the View interval `[min, max)` that contains `width`. */
export function viewSpanFor(width: number, breakpoints: readonly number[]): ViewSpan {
  let min: number | undefined
  let max: number | undefined
  for (const bp of breakpoints) {
    if (bp <= width) min = bp
    else {
      max = bp
      break
    }
  }
  return { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) }
}

/** Return `@media` conditions that hold when `span` is active (combined with AND). */
export function spanConditions(span: ViewSpan): string[] {
  const out: string[] = []
  if (span.min !== undefined) out.push(`(min-width: ${span.min}px)`)
  if (span.max !== undefined) out.push(`(max-width: ${span.max - 0.02}px)`)
  return out
}

/** Return `@media` conditions that hold when `span` is inactive (each gates separately). */
export function complementConditions(span: ViewSpan): string[] {
  const out: string[] = []
  if (span.min !== undefined) out.push(`(max-width: ${span.min - 0.02}px)`)
  if (span.max !== undefined) out.push(`(min-width: ${span.max}px)`)
  return out
}

/** Return the intervals in `spans` not covered by any span in `minus`. */
export function spansMinus(spans: readonly Span[], minus: readonly Span[]): Span[] {
  let rest = spans.map((span) => ({ min: span.min ?? 0, max: span.max ?? Infinity }))
  for (const cut of minus) {
    const cutMin = cut.min ?? 0
    const cutMax = cut.max ?? Infinity
    rest = rest
      .flatMap((span) => [
        { min: span.min, max: Math.min(span.max, cutMin) },
        { min: Math.max(span.min, cutMax), max: span.max },
      ])
      .filter((span) => span.min < span.max)
  }
  return rest.map((span) => ({
    ...(span.min === 0 ? {} : { min: span.min }),
    ...(span.max === Infinity ? {} : { max: span.max }),
  }))
}

function spanLabel(span: Span): string {
  if (span.min === undefined) return span.max === undefined ? 'all widths' : `‹${span.max}`
  return span.max === undefined ? `≥${span.min}` : `${span.min}–${span.max}`
}

function spanList(label: string, spans: readonly Span[]): string {
  return spans.length === 0 ? '' : `, ${label} ${spans.map(spanLabel).join(' ')}`
}

/** Format a single-line save summary (e.g. `nav: changed, lost ≥1280`). */
export function describeSave(report: SaveReport): string {
  const { name, status, lost, gained } = report
  return `${name}: ${status}${spanList('lost', lost)}${spanList('gained', gained)}`
}
