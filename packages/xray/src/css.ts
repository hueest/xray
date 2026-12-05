const EXACT_PROPS = new Set([
  'display',
  'position',
  'float',
  'clear',
  'box-sizing',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'block-size',
  'inline-size',
  'aspect-ratio',
  'order',
  'flex',
  'gap',
  'row-gap',
  'column-gap',
  'line-height',
  'font',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'white-space',
  'text-align',
  'text-indent',
  'vertical-align',
  'letter-spacing',
  'word-spacing',
  'word-break',
  'overflow-wrap',
  'text-wrap',
  'transform',
  'transform-origin',
  'translate',
  'scale',
  'rotate',
  'table-layout',
  'border-collapse',
  'border-spacing',
  'caption-side',
  'column-count',
  'column-width',
  'columns',
  'column-span',
  'column-fill',
  'writing-mode',
  'direction',
  'contain',
  'content-visibility',
  'container',
  'container-type',
  'container-name',
  'visibility',
])

const PATTERN_PROPS = [
  /^(margin|padding)(-(top|right|bottom|left|block|inline))?(-(start|end))?$/,
  /^inset(-(block|inline))?(-(start|end))?$/,
  /^border(-(top|right|bottom|left|block|inline))?(-(start|end))?-(width|style)$/,
  /^border(-(top|bottom)-(left|right))?-radius$/,
  /^border-(start|end)-(start|end)-radius$/,
  /^grid(-|$)/,
  /^flex-/,
  /^(min|max)-(width|height|block-size|inline-size)$/,
  /^(align|justify|place)-(items|content|self)$/,
  /^overflow(-[xy])?$/,
]

/** Return whether a CSS property affects layout and should be carried into a Plate (ADR 0003). */
export function isLayoutProp(prop: string): boolean {
  if (prop.startsWith('--')) return false
  if (EXACT_PROPS.has(prop)) return true
  return PATTERN_PROPS.some((re) => re.test(prop))
}

const LEGACY_DISPLAY: Record<string, string> = {
  '-webkit-box': 'block',
  '-webkit-inline-box': 'inline-block',
}

/**
 * Map legacy `-webkit-box` display values to modern flow equivalents.
 *
 * Companion `-webkit-line-clamp` and `-webkit-box-orient` properties are not carried, so keeping
 * `-webkit-box` alone yields a horizontal old-flexbox that collapses empty bone children to zero
 * width.
 */
export function normalizeDisplay(value: string): string {
  return LEGACY_DISPLAY[value.trim()] ?? value
}

interface CssValueReader {
  getPropertyValue: (property: string) => string
}

interface CssDeclarationBlock extends CssValueReader {
  length: number
  item: (index: number) => string
  getPropertyPriority: (property: string) => string
}

// Resolve `var()` tokens individually instead of reading the whole property from
// computed style so CSS shorthands (omitted by `getComputedStyle`) still work.
function resolveVars(value: string, computed: CssValueReader): string {
  let out = value
  for (let i = 0; i < 10 && out.includes('var('); i++) {
    const next = out.replace(
      /var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g,
      (_, name: string, fallback?: string) =>
        computed.getPropertyValue(name).trim() || fallback?.trim() || '',
    )
    if (next === out) break
    out = next
  }
  return out
}

// `[^()]*` stops at nested parens so outer `var()` heads resolve first across iterations.
const VAR_REF = /var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g

const VAR_HEAD = /var\(\s*(--[\w-]+)/g

/**
 * Return every custom property name referenced by `var()` in `value`, including heads nested inside
 * fallbacks, so carried token chains stay self-contained.
 */
export function referencedTokens(value: string): string[] {
  const out: string[] = []
  if (!value.includes('var(')) return out
  for (const match of value.matchAll(VAR_HEAD)) {
    const name = match[1]
    if (name && !out.includes(name)) out.push(name)
  }
  return out
}

/**
 * Resolve `var()` references whose token is not in `carried` to their capture-time value, leaving
 * carried tokens live (ADR 0019).
 *
 * Prefers `author` (in-scope author definition) over `computed` so live references such as carried
 * token aliases or `clamp()` are not collapsed to one length, falling back to `computed` and then
 * the `var()` fallback.
 */
export function freezeUncarriedVars(
  decls: readonly string[],
  carried: ReadonlySet<string>,
  computed: CssValueReader,
  author?: (name: string) => string | undefined,
): string[] {
  return decls.map((decl) => {
    if (!decl.includes('var(')) return decl
    const colon = decl.indexOf(':')
    if (colon === -1) return decl
    const prop = decl.slice(0, colon).trim()
    const value = decl.slice(colon + 1).trim()
    let out = value
    for (let i = 0; i < 10 && out.includes('var('); i++) {
      let changed = false
      const next = out.replace(VAR_REF, (whole, name: string, fallback?: string) => {
        if (carried.has(name)) return whole
        changed = true
        return (
          author?.(name)?.trim() || computed.getPropertyValue(name).trim() || fallback?.trim() || ''
        )
      })
      out = next
      if (!changed) break
    }
    out = out.trim()
    if (!out) return decl
    if (prop === 'grid-template-columns') out = fluidTracks(out, 'columns')
    else if (prop === 'grid-template-rows') out = fluidTracks(out, 'rows')
    return `${prop}: ${out}`
  })
}

const PX_ONLY_TRACKS = /^\s*(?:-?[\d.]+px\s*)+$/

// Px-only track lists come from computed fallbacks when engines drop `var()` grid
// shorthands, locking the grid to the capture width. Reconstruct responsive tracks:
// rows follow bone heights (`auto`), uniform columns become `1fr`, and centered
// layouts get flexible `1fr` gutters around `minmax(0, px)` content tracks.
function fluidTracks(value: string, axis: 'columns' | 'rows'): string {
  if (!PX_ONLY_TRACKS.test(value)) return value
  const tracks = value
    .trim()
    .split(/\s+/)
    .map((t) => Number.parseFloat(t))
  if (axis === 'rows') return tracks.map(() => 'auto').join(' ')
  const max = Math.max(...tracks)
  const isContent = tracks.map((t) => t >= max * 0.5)
  if (isContent.every(Boolean)) return tracks.map(() => '1fr').join(' ')
  return tracks.map((t, i) => (isContent[i] ? `minmax(0, ${t}px)` : '1fr')).join(' ')
}

/**
 * Side-channel passed to `filterLayoutDecls` to collect referenced custom property names (ADR
 * 0019).
 */
export interface CarryContext {
  referenced: Set<string>
}

/**
 * Extract layout declarations from a CSS style block as `prop: value` strings.
 *
 * Without `carry`, `var()` references freeze inline against `computed` (ADR 0005). With `carry`,
 * raw `var()` values are preserved and referenced token names are collected for global
 * carry-vs-freeze resolution (ADR 0019).
 */
export function filterLayoutDecls(
  style: CssDeclarationBlock,
  computed?: CssValueReader,
  carry?: CarryContext,
): string[] {
  const out: string[] = []
  for (let i = 0; i < style.length; i++) {
    const prop = style.item(i)
    if (!isLayoutProp(prop)) continue
    let value = style.getPropertyValue(prop).trim()
    if (value.includes('var(')) {
      if (carry) {
        for (const name of referencedTokens(value)) carry.referenced.add(name)
      } else if (computed) {
        value = resolveVars(value, computed).trim()
      }
    }
    // Pending-substitution shorthands (e.g. `padding: var(--p)`) yield empty
    // longhand text in some engines; fall back to the resolved computed value.
    if (!value && computed) value = computed.getPropertyValue(prop).trim()
    if (!value) continue
    if (prop === 'grid-template-columns') value = fluidTracks(value, 'columns')
    else if (prop === 'grid-template-rows') value = fluidTracks(value, 'rows')
    else if (prop === 'display') value = normalizeDisplay(value)
    const priority = style.getPropertyPriority(prop)
    out.push(`${prop}: ${value}${priority ? ' !important' : ''}`)
  }
  return out
}

/**
 * Pack approximate selector specificity into a comparable number (`a * 1e6 + b * 1e3 + c`).
 *
 * Known approximation: `:is()` and `:not()` sum their arguments instead of taking the max.
 */
export function specificity(selector: string): number {
  let a = 0
  let b = 0
  let c = 0
  let s = selector.replace(/(['"]).*?\1/g, ' ')
  // `:where()` adds zero specificity.
  s = s.replace(/:where\([^()]*\)/g, ' ')
  // Non-selector functional pseudo-classes count as one class.
  s = s.replace(/:(nth-[a-z-]+|lang|dir)\([^()]*\)/g, () => {
    b++
    return ' '
  })
  // Drop wrapper on `:not`/`:is`/`:has` so their inner arguments are counted.
  s = s.replace(/:(not|is|has)\(/g, ' (')
  s = s.replace(/\[[^\]]*\]/g, () => {
    b++
    return ' '
  })
  s = s.replace(/#[a-zA-Z][\w-]*/g, () => {
    a++
    return ' '
  })
  s = s.replace(/\.[a-zA-Z][\w-]*/g, () => {
    b++
    return ' '
  })
  s = s.replace(/::[a-z-]+/g, () => {
    c++
    return ' '
  })
  s = s.replace(/:[a-z-]+/g, () => {
    b++
    return ' '
  })
  for (const _ of s.matchAll(/[a-zA-Z][\w-]*/g)) c++
  return a * 1_000_000 + b * 1_000 + c
}

/** Split a CSS selector list on top-level commas, ignoring commas inside brackets or strings. */
export function splitSelectorList(selectorText: string): string[] {
  const out: string[] = []
  let depth = 0
  let quote = ''
  let cur = ''
  for (const ch of selectorText) {
    if (quote) {
      cur += ch
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      cur += ch
      continue
    }
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
