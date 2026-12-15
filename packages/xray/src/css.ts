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
  let hasVerticalAlign = false
  for (let i = 0; i < style.length; i++) {
    const prop = style.item(i)
    if (!isLayoutProp(prop)) continue
    if (prop === 'vertical-align') hasVerticalAlign = true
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
  // Firefox expands `vertical-align` into CSS Inline 3 longhands (`baseline-source`, etc.)
  // omitted from `EXACT_PROPS`; recover the shorthand directly when authored.
  if (!hasVerticalAlign) {
    let va = style.getPropertyValue('vertical-align').trim()
    if (va) {
      if (va.includes('var(')) {
        if (carry) {
          for (const name of referencedTokens(va)) carry.referenced.add(name)
        } else if (computed) {
          va = resolveVars(va, computed).trim()
        }
      }
      if (va) {
        const priority = style.getPropertyPriority('vertical-align')
        out.push(`vertical-align: ${va}${priority ? ' !important' : ''}`)
      }
    }
  }
  return out
}

function isCssSpace(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f'
}

function isNewline(ch: string | undefined): boolean {
  return ch === '\n' || ch === '\r' || ch === '\f'
}

function isHex(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102)
}

function isIdentStartCode(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code >= 128
}

function isIdentCode(code: number): boolean {
  return isIdentStartCode(code) || (code >= 48 && code <= 57) || code === 45
}

// Follow CSS Syntax Level 3 escape rules so trailing whitespace and invalid code points match browser parsing.
function readEscape(s: string, i: number): { char: string; next: number } {
  if (i + 1 >= s.length) return { char: '\uFFFD', next: i + 1 }
  let j = i + 1
  while (j < s.length && j - i <= 6 && isHex(s.charCodeAt(j))) j++
  if (j > i + 1) {
    const cp = Number.parseInt(s.slice(i + 1, j), 16)
    if (s[j] === '\r' && s[j + 1] === '\n') j += 2
    else if (isCssSpace(s[j])) j += 1
    const char =
      cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)
        ? '\uFFFD'
        : String.fromCodePoint(cp)
    return { char, next: j }
  }
  return { char: s[i + 1]!, next: i + 2 }
}

function readIdent(s: string, i: number): { value: string; next: number } | null {
  const ch = s[i]
  if (ch === undefined) return null
  if (ch === '\\') {
    if (i + 1 < s.length && isNewline(s[i + 1])) return null
  } else if (ch === '-') {
    const second = s[i + 1]
    if (second === undefined) return null
    if (
      second !== '-' &&
      !(second === '\\' && !isNewline(s[i + 2])) &&
      !isIdentStartCode(s.charCodeAt(i + 1))
    ) {
      return null
    }
  } else if (!isIdentStartCode(s.charCodeAt(i))) {
    return null
  }

  let out = ''
  let j = i
  while (j < s.length) {
    if (s[j] === '\\') {
      if (j + 1 < s.length && isNewline(s[j + 1])) break
      const esc = readEscape(s, j)
      out += esc.char
      j = esc.next
    } else if (isIdentCode(s.charCodeAt(j))) {
      out += s[j]!
      j++
    } else {
      break
    }
  }
  return { value: out, next: j }
}

function skipString(s: string, i: number): number {
  const quote = s[i]
  let j = i + 1
  while (j < s.length) {
    const ch = s[j]
    if (ch === '\\') {
      j += s[j + 1] === '\r' && s[j + 2] === '\n' ? 3 : 2
      continue
    }
    if (ch === quote) return j + 1
    j++
  }
  return j
}

function skipBalanced(s: string, i: number, open: string, close: string): number {
  let depth = 0
  let j = i
  while (j < s.length) {
    const ch = s[j]
    if (ch === '"' || ch === "'") {
      j = skipString(s, j)
    } else if (ch === '\\') {
      j = readEscape(s, j).next
    } else if (ch === open) {
      depth++
      j++
    } else if (ch === close) {
      depth--
      j++
      if (depth === 0) return j
    } else {
      j++
    }
  }
  return j
}

const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter'])
const PSEUDO_ELEMENT_NAMES = new Set([
  'before',
  'after',
  'placeholder',
  'selection',
  'marker',
  'backdrop',
  'first-line',
  'first-letter',
  'file-selector-button',
])
const DYNAMIC_PSEUDO_NAMES = new Set([
  'hover',
  'active',
  'focus',
  'focus-visible',
  'focus-within',
  'visited',
  'link',
  'target',
  'enabled',
  'disabled',
  'checked',
])

function nthOfSelector(arg: string): string | null {
  let i = 0
  let depth = 0
  while (i < arg.length) {
    const ch = arg[i]!
    if (ch === '"' || ch === "'") {
      i = skipString(arg, i)
    } else if (ch === '\\') {
      i = readEscape(arg, i).next
    } else if (ch === '(' || ch === '[') {
      depth++
      i++
    } else if (ch === ')' || ch === ']') {
      depth--
      i++
    } else if (depth === 0 && (ch === 'o' || ch === 'O')) {
      const prev = i > 0 ? arg[i - 1] : undefined
      const ident = readIdent(arg, i)
      if (
        ident &&
        ident.value.toLowerCase() === 'of' &&
        isCssSpace(prev) &&
        isCssSpace(arg[ident.next])
      ) {
        return arg.slice(ident.next).trim()
      }
      i = ident ? ident.next : i + 1
    } else {
      i++
    }
  }
  return null
}

function packSpecificity(a: number, b: number, c: number): number {
  return a * 1_000_000 + b * 1_000 + c
}

function maxSelectorListSpecificity(list: string): [number, number, number] {
  let best: [number, number, number] = [0, 0, 0]
  let bestScore = -1
  for (const part of splitSelectorList(list)) {
    const spec = selectorSpecificity(part)
    const score = packSpecificity(spec[0], spec[1], spec[2])
    if (score > bestScore) {
      bestScore = score
      best = spec
    }
  }
  return best
}

function selectorSpecificity(s: string): [number, number, number] {
  let a = 0
  let b = 0
  let c = 0
  let i = 0
  while (i < s.length) {
    const ch = s[i]!
    if (ch === '"' || ch === "'") {
      i = skipString(s, i)
      continue
    }
    if (ch === '[') {
      b++
      i = skipBalanced(s, i, '[', ']')
      continue
    }
    if (ch === '#') {
      const ident = readIdent(s, i + 1)
      if (ident) {
        a++
        i = ident.next
        continue
      }
      i++
      continue
    }
    if (ch === '.') {
      const ident = readIdent(s, i + 1)
      if (ident) {
        b++
        i = ident.next
        continue
      }
      i++
      continue
    }
    if (ch === ':') {
      const isDouble = s[i + 1] === ':'
      const ident = readIdent(s, i + (isDouble ? 2 : 1))
      if (!ident) {
        i++
        continue
      }
      const name = ident.value.toLowerCase()
      let next = ident.next
      if (isDouble) {
        c++
        if (s[next] === '(') next = skipBalanced(s, next, '(', ')')
        i = next
        continue
      }
      if (s[next] === '(') {
        const end = skipBalanced(s, next, '(', ')')
        const arg = s.slice(next + 1, end > next + 1 && s[end - 1] === ')' ? end - 1 : end)
        if (name === 'where') {
          // :where() contributes zero specificity.
        } else if (name === 'is' || name === 'not' || name === 'has') {
          const inner = maxSelectorListSpecificity(arg)
          a += inner[0]
          b += inner[1]
          c += inner[2]
        } else if (name === 'nth-child' || name === 'nth-last-child') {
          b++
          const ofSel = nthOfSelector(arg)
          if (ofSel) {
            const inner = maxSelectorListSpecificity(ofSel)
            a += inner[0]
            b += inner[1]
            c += inner[2]
          }
        } else {
          b++
        }
        i = end
        continue
      }
      if (LEGACY_PSEUDO_ELEMENTS.has(name)) c++
      else b++
      i = next
      continue
    }
    const ident = readIdent(s, i)
    if (ident) {
      // Skip namespace prefixes (ns|tag) so only the element type counts.
      if (s[ident.next] === '|' && s[ident.next + 1] !== '=') {
        i = ident.next + 1
      } else {
        c++
        i = ident.next
      }
      continue
    }
    i++
  }
  return [a, b, c]
}

/** Pack selector specificity into a comparable number (`a * 1e6 + b * 1e3 + c`). */
export function specificity(selector: string): number {
  const [a, b, c] = selectorSpecificity(selector)
  return packSpecificity(a, b, c)
}

/** Split a CSS selector list on top-level commas, ignoring brackets, strings, and escapes. */
export function splitSelectorList(selectorText: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  let i = 0
  while (i < selectorText.length) {
    const ch = selectorText[i]!
    if (ch === '"' || ch === "'") {
      i = skipString(selectorText, i)
      continue
    }
    if (ch === '\\') {
      i = readEscape(selectorText, i).next
      continue
    }
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    else if (ch === ',' && depth === 0) {
      const part = selectorText.slice(start, i).trim()
      if (part) out.push(part)
      start = i + 1
    }
    i++
  }
  const tail = selectorText.slice(start).trim()
  if (tail) out.push(tail)
  return out
}

// Skip only when every branch in :is()/:where() is uncapturable; one static branch still matches.
function selectorListPseudoDiagnostic(
  list: string,
): 'skipped-pseudo-element' | 'skipped-dynamic-pseudo' | null {
  const parts = splitSelectorList(list)
  if (parts.length === 0) return null
  let allPseudoElement = true
  for (const part of parts) {
    const diag = selectorPseudoDiagnostic(part)
    if (diag === null) return null
    if (diag !== 'skipped-pseudo-element') allPseudoElement = false
  }
  return allPseudoElement ? 'skipped-pseudo-element' : 'skipped-dynamic-pseudo'
}

/**
 * Return the skip Diagnostic code for a selector with pseudo-elements or interactive
 * pseudo-classes, or `null` if capturable.
 */
export function selectorPseudoDiagnostic(
  selector: string,
): 'skipped-pseudo-element' | 'skipped-dynamic-pseudo' | null {
  let hasDynamic = false
  let i = 0
  while (i < selector.length) {
    const ch = selector[i]!
    if (ch === '"' || ch === "'") {
      i = skipString(selector, i)
      continue
    }
    if (ch === '[') {
      i = skipBalanced(selector, i, '[', ']')
      continue
    }
    if (ch === '#' || ch === '.') {
      const ident = readIdent(selector, i + 1)
      i = ident ? ident.next : i + 1
      continue
    }
    if (ch === ':') {
      const isDouble = selector[i + 1] === ':'
      const ident = readIdent(selector, i + (isDouble ? 2 : 1))
      if (!ident) {
        i++
        continue
      }
      const name = ident.value.toLowerCase()
      let next = ident.next
      if (isDouble || PSEUDO_ELEMENT_NAMES.has(name)) return 'skipped-pseudo-element'
      if (DYNAMIC_PSEUDO_NAMES.has(name)) hasDynamic = true
      if (selector[next] === '(') {
        const end = skipBalanced(selector, next, '(', ')')
        const arg = selector.slice(
          next + 1,
          end > next + 1 && selector[end - 1] === ')' ? end - 1 : end,
        )
        if (name === 'is' || name === 'where') {
          const inner = selectorListPseudoDiagnostic(arg)
          if (inner === 'skipped-pseudo-element') return inner
          if (inner === 'skipped-dynamic-pseudo') hasDynamic = true
        } else if (name === 'not' || name === 'has') {
          const inner = selectorPseudoDiagnostic(arg)
          if (inner === 'skipped-pseudo-element') return inner
          if (inner === 'skipped-dynamic-pseudo') hasDynamic = true
        } else if (name === 'nth-child' || name === 'nth-last-child') {
          const ofSel = nthOfSelector(arg)
          if (ofSel) {
            const inner = selectorListPseudoDiagnostic(ofSel)
            if (inner === 'skipped-pseudo-element') return inner
            if (inner === 'skipped-dynamic-pseudo') hasDynamic = true
          }
        }
        next = end
      }
      i = next
      continue
    }
    if (ch === '\\') {
      i = readEscape(selector, i).next
      continue
    }
    const ident = readIdent(selector, i)
    i = ident ? ident.next : i + 1
  }
  return hasDynamic ? 'skipped-dynamic-pseudo' : null
}

/** Return the inner selector list of a standalone `:is(...)` or `:where(...)` wrapper, or `null`. */
export function unwrapSelectorWrapper(selector: string): string | null {
  const s = selector.trim()
  const prefix = s.startsWith(':is(') ? 4 : s.startsWith(':where(') ? 7 : 0
  if (prefix === 0) return null
  const end = skipBalanced(s, prefix - 1, '(', ')')
  if (end !== s.length || s[end - 1] !== ')') return null
  return s.slice(prefix, end - 1)
}

/** Decoded hash key for the rightmost compound of a CSS selector. */
export type SubjectKey = { kind: 'id' | 'class' | 'tag'; key: string }

/** Extract the decoded rightmost id, class, or tag key from a selector for rule indexing. */
export function selectorSubjectKey(selector: string): SubjectKey | null {
  let id: string | null = null
  let cls: string | null = null
  let tag: string | null = null
  let afterCombinator = false
  let i = 0

  const startToken = () => {
    if (!afterCombinator) return
    id = null
    cls = null
    tag = null
    afterCombinator = false
  }

  while (i < selector.length) {
    const ch = selector[i]!
    if (isCssSpace(ch) || ch === '>' || ch === '+' || ch === '~') {
      afterCombinator = true
      i++
      continue
    }
    startToken()
    if (ch === '"' || ch === "'") {
      i = skipString(selector, i)
      continue
    }
    if (ch === '[') {
      i = skipBalanced(selector, i, '[', ']')
      continue
    }
    if (ch === ':') {
      const isDouble = selector[i + 1] === ':'
      const ident = readIdent(selector, i + (isDouble ? 2 : 1))
      let next = ident ? ident.next : i + 1
      if (selector[next] === '(') next = skipBalanced(selector, next, '(', ')')
      i = next
      continue
    }
    if (ch === '#') {
      const ident = readIdent(selector, i + 1)
      if (ident) {
        if (id === null) id = ident.value
        i = ident.next
        continue
      }
      i++
      continue
    }
    if (ch === '.') {
      const ident = readIdent(selector, i + 1)
      if (ident) {
        if (cls === null) cls = ident.value
        i = ident.next
        continue
      }
      i++
      continue
    }
    if (ch === '*') {
      i++
      continue
    }
    const ident = readIdent(selector, i)
    if (ident) {
      if (selector[ident.next] === '|' && selector[ident.next + 1] !== '=') {
        i = ident.next + 1
      } else {
        if (tag === null) tag = ident.value.toLowerCase()
        i = ident.next
      }
      continue
    }
    i++
  }

  if (id !== null) return { kind: 'id', key: id }
  if (cls !== null) return { kind: 'class', key: cls }
  if (tag !== null) return { kind: 'tag', key: tag }
  return null
}

/**
 * Desugar a nested selector list against its parent selector.
 *
 * Wraps the parent in `:is(...)` per CSS Nesting Level 1 so specificity and compound boundaries
 * stay intact.
 */
export function resolveNestedSelector(parent: string, child: string): string {
  const parentRef = `:is(${parent})`
  const out: string[] = []
  for (const rawPart of splitSelectorList(child)) {
    const part = rawPart.trim()
    if (!part) continue
    const leadingCombinator = part[0] === '>' || part[0] === '+' || part[0] === '~'
    let hadAmpersand = false
    let resolved = ''
    let i = 0
    while (i < part.length) {
      const ch = part[i]!
      if (ch === '"' || ch === "'") {
        const end = skipString(part, i)
        resolved += part.slice(i, end)
        i = end
        continue
      }
      if (ch === '[') {
        const end = skipBalanced(part, i, '[', ']')
        resolved += part.slice(i, end)
        i = end
        continue
      }
      if (ch === '\\') {
        const end = readEscape(part, i).next
        resolved += part.slice(i, end)
        i = end
        continue
      }
      if (ch === '&') {
        hadAmpersand = true
        resolved += parentRef
        i++
        continue
      }
      resolved += ch
      i++
    }
    out.push(leadingCombinator || !hadAmpersand ? `${parentRef} ${resolved}` : resolved)
  }
  return out.join(', ')
}
