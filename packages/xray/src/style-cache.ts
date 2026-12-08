import { type IRNode } from './ir.ts'
import { type PlateRule } from './plate.ts'
import { type DiagnosticsCollector } from './diagnostics.ts'

/**
 * Per-capture memo of `getComputedStyle(el)`.
 *
 * Scoped to one synchronous capture and discarded immediately afterward so live
 * `CSSStyleDeclaration` views are never cached across captures (ADR 0025).
 */
export class StyleCache {
  readonly #win: Window
  readonly #map = new WeakMap<Element, CSSStyleDeclaration>()
  constructor(win: Window) {
    this.#win = win
  }
  get(el: Element): CSSStyleDeclaration {
    const hit = this.#map.get(el)
    if (hit) return hit
    const cs = this.#win.getComputedStyle(el)
    this.#map.set(el, cs)
    return cs
  }
}

/** Mutable state threaded through one synchronous Measure walk. */
export interface WalkState {
  nextId: number
  /** Measured IR nodes in walk push order, excluding the synthetic root. */
  nodes: IRNode[]
  win: Window
  styles: StyleCache
  /** Dev-only collector for silent capture degradations; never persisted (ADR 0024). */
  diagnostics: DiagnosticsCollector
  /** Self-standing rules emitted during the walk, such as `@container` text-reflow bands (ADR 0019). */
  extraRules: PlateRule[]
  /** Lazily probed availability of canvas text metrics and `Intl.Segmenter`. */
  canvasMetrics?: boolean
}

/** Format a pixel length rounded to 0.1px. */
export function px(n: number): string {
  return `${Math.round(n * 10) / 10}px`
}

/** Return whether a CSS `display` value is inline-level. */
export function isInlineish(display: string): boolean {
  return display === 'inline' || display.startsWith('inline-')
}

/**
 * Return whether `display` establishes normal inline/block flow where inline siblings coalesce into
 * one Run, rather than flex, grid, table, or ruby contexts that blockify children (ADR 0021).
 */
export function establishesInlineFlow(display: string): boolean {
  return !/\b(flex|grid|table|ruby)\b/.test(display)
}

/** Parse a CSS pixel length to a number, falling back to 0. */
export function pad(value: string): number {
  return Number.parseFloat(value) || 0
}

/** Parse a resolved `px` length, or return null for keywords and unitless ratios. */
export function pxValue(value: string): number | null {
  return /(?:^|\s)-?[\d.]+px$/.test(value.trim()) ? Number.parseFloat(value) : null
}

/**
 * Emit captured font size (`--xr-s`) and non-400 weight (`--xr-w`) for a text Bone so base CSS can
 * style bar thickness without recapturing.
 */
export function typeFacts(style: { fontSize: string; fontWeight: string } | undefined): string[] {
  const facts: string[] = []
  const size = pxValue(style?.fontSize ?? '')
  if (size !== null && size > 0) facts.push(`--xr-s: ${px(size)}`)
  const weight = Number.parseFloat(style?.fontWeight ?? '')
  if (Number.isFinite(weight) && weight !== 400) facts.push(`--xr-w: ${weight}`)
  return facts
}
