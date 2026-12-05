import { type PlateRule, SPEC_CONTEXT, SPEC_FALLBACK, SPEC_LEAF, SPEC_INLINE } from './plate.ts'
import { type IRNode } from './ir.ts'
import {
  type CarryContext,
  filterLayoutDecls,
  freezeUncarriedVars,
  referencedTokens,
  specificity,
  splitSelectorList,
} from './css.ts'
import { type DiagnosticsCollector } from './diagnostics.ts'
import { type StyleCache } from './style-cache.ts'

// Interactive states never apply to a static skeleton, and pseudo-elements have no target box.
const DYNAMIC_PSEUDO =
  /:(hover|active|focus|focus-visible|focus-within|visited|link|target|enabled|disabled|checked)\b/
const PSEUDO_ELEMENT =
  /::?(before|after|placeholder|selection|marker|backdrop|first-line|first-letter|file-selector-button)\b/

function baseRules(nodes: readonly IRNode[], styles: StyleCache): PlateRule[] {
  const rules: PlateRule[] = []
  let order = 0
  // Carry inheritable text context from the parent because the plate renders detached from it.
  const first = nodes.find((n) => n.el)
  const context = first?.el?.parentElement
  if (context) {
    const cs = styles.get(context)
    rules.push({
      ids: [],
      decls: [
        `font-family: ${cs.fontFamily}`,
        `font-size: ${cs.fontSize}`,
        `font-weight: ${cs.fontWeight}`,
        `line-height: ${cs.lineHeight}`,
      ],
      spec: SPEC_CONTEXT,
      order: order++,
    })
  }
  for (const node of nodes) {
    if (node.decls.fallback.length > 0) {
      rules.push({
        ids: [node.id],
        decls: node.decls.fallback,
        spec: SPEC_FALLBACK,
        order: order++,
      })
    }
    // Leaf sizes outrank copied author width/height so `width: auto` cannot collapse a Bone.
    if (node.decls.size && node.decls.size.length > 0) {
      rules.push({ ids: [node.id], decls: node.decls.size, spec: SPEC_LEAF, order: order++ })
    }
  }
  return rules
}

interface FoundRule {
  rule: CSSStyleRule
  media: string[]
  container: string[]
  layered: boolean
}

function containerCondition(rule: CSSContainerRule): string {
  const query = rule.containerQuery
  if (query) {
    const name = rule.containerName?.trim()
    return name ? `${name} ${query}` : query
  }
  // Fallback for engines without `containerQuery` (e.g. happy-dom).
  const cond =
    'conditionText' in rule && typeof rule.conditionText === 'string' ? rule.conditionText : ''
  if (cond) return cond
  const match = /@container\s+([^{]+)\{/.exec(rule.cssText ?? '')
  const condition = match?.[1]
  return condition ? condition.trim() : ''
}

function isCssStyleRule(rule: CSSRule): rule is CSSStyleRule {
  return rule.constructor.name === 'CSSStyleRule'
}

function isCssMediaRule(rule: CSSRule): rule is CSSMediaRule {
  return rule.constructor.name === 'CSSMediaRule'
}

function isCssContainerRule(rule: CSSRule): rule is CSSContainerRule {
  return rule.constructor.name === 'CSSContainerRule'
}

function isCssSupportsRule(rule: CSSRule): rule is CSSSupportsRule {
  return rule.constructor.name === 'CSSSupportsRule'
}

function isCssLayerBlockRule(rule: CSSRule): rule is CSSGroupingRule {
  return rule.constructor.name === 'CSSLayerBlockRule' && 'cssRules' in rule
}

function isCssImportRule(rule: CSSRule): rule is CSSImportRule {
  return rule.constructor.name === 'CSSImportRule'
}

function importLayerName(rule: CSSImportRule): string | null {
  if (!('layerName' in rule)) return null
  return typeof rule.layerName === 'string' ? rule.layerName : null
}

function supportsCondition(win: Window, condition: string): boolean {
  if (!('CSS' in win)) return true
  const css = win.CSS
  if (typeof css !== 'object' || css === null || !('supports' in css)) return true
  if (typeof css.supports !== 'function') return true
  try {
    return css.supports(condition) === true
  } catch {
    return true
  }
}

function collectStyleRules(
  doc: Document,
  win: Window,
  diagnostics: DiagnosticsCollector,
): FoundRule[] {
  const out: FoundRule[] = []

  const visit = (
    list: CSSRuleList | null | undefined,
    media: string[],
    container: string[],
    layered: boolean,
  ) => {
    if (!list) return
    for (let i = 0; i < list.length; i++) {
      const rule = list[i]
      if (!rule) continue
      if (isCssStyleRule(rule)) {
        out.push({ rule, media, container, layered })
        continue
      }
      if (isCssMediaRule(rule)) {
        visit(rule.cssRules, [...media, rule.media.mediaText], container, layered)
        continue
      }
      if (isCssContainerRule(rule)) {
        visit(rule.cssRules, media, [...container, containerCondition(rule)], layered)
        continue
      }
      if (isCssSupportsRule(rule)) {
        // Resolve `@supports` at capture since feature support is engine-static.
        if (supportsCondition(win, rule.conditionText))
          visit(rule.cssRules, media, container, layered)
        continue
      }
      if (isCssLayerBlockRule(rule)) {
        visit(rule.cssRules, media, container, true)
        continue
      }
      if (isCssImportRule(rule)) {
        try {
          const importMedia = rule.media.mediaText
          visit(
            rule.styleSheet?.cssRules,
            importMedia && importMedia !== 'all' ? [...media, importMedia] : media,
            container,
            layered || importLayerName(rule) != null,
          )
        } catch {
          diagnostics.add('unreadable-import')
        }
        continue
      }
      diagnostics.add('unsupported-rule')
    }
  }

  const sheets: CSSStyleSheet[] = [
    ...Array.from(doc.styleSheets),
    ...(doc.adoptedStyleSheets ?? []),
  ]
  for (const sheet of sheets) {
    const sheetMedia = sheet.media.mediaText
    try {
      visit(sheet.cssRules, sheetMedia && sheetMedia !== 'all' ? [sheetMedia] : [], [], false)
    } catch {
      diagnostics.add('unreadable-stylesheet')
    }
  }
  return out
}

function safeMatches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector)
  } catch {
    return false
  }
}

// Keep selector entries immutable and DOM-independent; per-capture matches live
// in a separate map so indexes never cross-write across captures (ADR 0025).
interface Selector {
  rule: CSSStyleRule
  selector: string
  media: string[]
  container: string[]
  layered: boolean
  spec: number
  order: number
}

interface RuleIndex {
  byId: Map<string, Selector[]>
  byClass: Map<string, Selector[]>
  byTag: Map<string, Selector[]>
  universal: Selector[]
}

interface SelectorMatch {
  ids: number[]
  decls: string[] | null
}

function pushSelector(map: Map<string, Selector[]>, key: string, sel: Selector): void {
  const list = map.get(key)
  if (list) list.push(sel)
  else map.set(key, [sel])
}

function rightmostCompound(selector: string): string {
  let depth = 0
  let quote = ''
  for (let i = selector.length - 1; i >= 0; i--) {
    const ch = selector.charAt(i)
    if (quote) {
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === ')' || ch === ']') depth++
    else if (ch === '(' || ch === '[') depth--
    else if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) {
      return selector.slice(i + 1)
    }
  }
  return selector
}

// Bucket selectors by rightmost id, class, or tag (like a browser rule hash) to
// avoid testing every author rule against every captured element.
function indexRules(found: readonly FoundRule[], diagnostics: DiagnosticsCollector): RuleIndex {
  const index: RuleIndex = {
    byId: new Map(),
    byClass: new Map(),
    byTag: new Map(),
    universal: [],
  }
  let order = 1000
  for (const f of found) {
    order++
    for (const selector of splitSelectorList(f.rule.selectorText)) {
      // Check pseudo-elements before dynamic pseudo-classes so diagnostics blame the missing box.
      if (PSEUDO_ELEMENT.test(selector)) {
        diagnostics.add('skipped-pseudo-element')
        continue
      }
      if (DYNAMIC_PSEUDO.test(selector)) {
        diagnostics.add('skipped-dynamic-pseudo')
        continue
      }
      const sel: Selector = {
        rule: f.rule,
        selector,
        media: f.media,
        container: f.container,
        layered: f.layered,
        spec: specificity(selector),
        order,
      }
      // Strip functional pseudo-class arguments (like `:not(.x)`) before extracting the subject key.
      const compound = rightmostCompound(selector).replace(/:{1,2}[\w-]+\([^()]*\)/g, '')
      const id = /#(-?[A-Za-z_][\w-]*)/.exec(compound)
      const cls = /\.(-?[A-Za-z_][\w-]*)/.exec(compound)
      const tag = /^(-?[A-Za-z][\w-]*)/.exec(compound)
      const idName = id?.[1]
      const className = cls?.[1]
      const tagName = tag?.[1]
      if (idName) pushSelector(index.byId, idName, sel)
      else if (className) pushSelector(index.byClass, className, sel)
      else if (tagName) pushSelector(index.byTag, tagName.toLowerCase(), sel)
      else index.universal.push(sel)
    }
  }
  return index
}

interface TokenDef {
  name: string
  value: string
  selector: string
  media: string[]
  container: string[]
  layered: boolean
  spec: number
  order: number
}

function collectTokenDefs(found: readonly FoundRule[]): Map<string, TokenDef[]> {
  const defs = new Map<string, TokenDef[]>()
  let order = 0
  for (const f of found) {
    order++
    const style = f.rule.style
    for (let i = 0; i < style.length; i++) {
      const prop = style.item(i)
      if (!prop.startsWith('--')) continue
      const value = style.getPropertyValue(prop).trim()
      if (!value) continue
      // Record once per selector so each selector in a list anchors independently.
      for (const selector of splitSelectorList(f.rule.selectorText)) {
        const def: TokenDef = {
          name: prop,
          value,
          selector,
          media: f.media,
          container: f.container,
          layered: f.layered,
          spec: specificity(selector),
          order,
        }
        const list = defs.get(prop)
        if (list) list.push(def)
        else defs.set(prop, [def])
      }
    }
  }
  return defs
}

const ROOT_SCOPE_SELECTOR = /^(?::root|html|\*)$/

// Strip `:where(...)` wrappers before checking root scope; `:root:where(.theme)`
// stays gated by `.theme` and does not match unconditionally.
function isRootScopeSelector(selector: string): boolean {
  const bare = selector
    .replace(/:where\([^()]*\)/g, '')
    .replace(/\s+/g, '')
    .trim()
  return ROOT_SCOPE_SELECTOR.test(bare)
}

function hasConditionalDef(defs: readonly TokenDef[]): boolean {
  return defs.some((def) => def.media.length > 0 || def.container.length > 0)
}

// Root-scope definitions anchor to id 0; element definitions anchor to matching
// captured nodes. Uncaptured wrapper definitions return null and freeze instead.
function anchorIdsFor(
  def: TokenDef,
  elNodes: readonly (IRNode & { el: Element })[],
): number[] | null {
  if (isRootScopeSelector(def.selector)) return [0]
  const ids: number[] = []
  for (const node of elNodes) {
    if (safeMatches(node.el, def.selector)) ids.push(node.id)
  }
  return ids.length > 0 ? ids : null
}

interface ScopedDef {
  value: string
  scope: Element
}

// Resolve the nearest ancestor's unconditional author definition rather than
// computed style so carried aliases and `clamp()` stay live, and memoize per
// element so shared tokens avoid repeated selector matching.
function constantDefFor(
  defs: readonly TokenDef[],
  el: Element,
  memo: Map<Element, ScopedDef | null>,
): ScopedDef | null {
  const walked: Element[] = []
  let found: ScopedDef | null = null
  for (let scope: Element | null = el; scope; scope = scope.parentElement) {
    const known = memo.get(scope)
    if (known !== undefined) {
      found = known
      break
    }
    walked.push(scope)
    let best: TokenDef | null = null
    for (const def of defs) {
      if (!safeMatches(scope, def.selector)) continue
      if (!best || def.spec > best.spec || (def.spec === best.spec && def.order >= best.order)) {
        best = def
      }
    }
    if (best) {
      found = { value: best.value, scope }
      break
    }
  }
  for (const scope of walked) memo.set(scope, found)
  return found
}

interface TokenDecision {
  carried: Set<string>
  rules: PlateRule[]
  authorFor: (el: Element) => (name: string) => string | undefined
}

// Decide per layout-reachable custom property whether to carry its conditional
// definitions or freeze it (ADR 0019). Only tokens with at least one conditional
// definition whose definitions all anchor on `:root` or captured nodes are carried;
// constant tokens and uncaptured-wrapper tokens freeze so the Plate stays
// self-contained (ADR 0003). `@property` registrations are not carried since
// static layout substitution does not rely on animation/transition types.
function decideTokens(
  seed: ReadonlySet<string>,
  tokenDefs: Map<string, TokenDef[]>,
  elNodes: readonly (IRNode & { el: Element })[],
  rootEl: Element,
  styles: StyleCache,
): TokenDecision {
  const carried = new Set<string>()
  const rules: PlateRule[] = []
  const frozen = new Map<string, { defs: TokenDef[]; scopes: Map<Element, ScopedDef | null> }>()
  // Resolve a definition's own `var()`s at the element where it sits, not
  // where it is read, so subtree overrides do not leak into inherited aliases.
  const authorFor =
    (el: Element, seen: ReadonlySet<string> = new Set()) =>
    (name: string): string | undefined => {
      const token = frozen.get(name)
      const def = token && !seen.has(name) ? constantDefFor(token.defs, el, token.scopes) : null
      if (!def) return undefined
      const [decl] = freezeUncarriedVars(
        [`${name}: ${def.value}`],
        carried,
        styles.get(def.scope),
        authorFor(def.scope, new Set(seen).add(name)),
      )
      return decl?.slice(decl.indexOf(':') + 1).trim()
    }
  // Map root anchor 0 to `rootEl` so uncarried `var()`s in carried definitions freeze in scope.
  const elementForIds = (ids: readonly number[]): Element => {
    for (const id of ids) {
      if (id === 0) return rootEl
      const node = elNodes.find((n) => n.id === id)
      if (node) return node.el
    }
    return rootEl
  }
  // Defer emission until the transitive worklist settles so references inside
  // carried definitions know which targets are carried vs frozen.
  const pending: { def: TokenDef; ids: number[] }[] = []
  const worklist = [...seed]
  const visited = new Set<string>()

  const recordFrozen = (name: string, defs: readonly TokenDef[]) => {
    const constant = defs.filter((def) => def.media.length === 0 && def.container.length === 0)
    if (constant.length === 0) return
    frozen.set(name, { defs: constant, scopes: new Map() })
    for (const def of constant) {
      for (const ref of referencedTokens(def.value)) {
        if (!visited.has(ref)) worklist.push(ref)
      }
    }
  }

  while (worklist.length > 0) {
    const name = worklist.pop()
    if (name === undefined || visited.has(name)) continue
    visited.add(name)
    const defs = tokenDefs.get(name)
    if (!defs || defs.length === 0) continue
    if (!hasConditionalDef(defs)) {
      recordFrozen(name, defs)
      continue
    }
    // Require every definition to anchor on the captured tree; hoisting an
    // uncaptured theme wrapper would drop its gating selector.
    const anchored: { def: TokenDef; ids: number[] }[] = []
    let anchorable = true
    for (const def of defs) {
      const ids = anchorIdsFor(def, elNodes)
      if (ids === null) {
        anchorable = false
        break
      }
      anchored.push({ def, ids })
    }
    if (!anchorable) {
      recordFrozen(name, defs)
      continue
    }
    carried.add(name)
    for (const { def, ids } of anchored) {
      pending.push({ def, ids })
      for (const ref of referencedTokens(def.value)) {
        if (!visited.has(ref)) worklist.push(ref)
      }
    }
  }

  // Freeze any uncarried `var()` references inside carried definitions so none dangle (ADR 0003).
  for (const { def, ids } of pending) {
    const el = elementForIds(ids)
    const [frozenDecl] = freezeUncarriedVars(
      [`${def.name}: ${def.value}`],
      carried,
      styles.get(el),
      authorFor(el),
    )
    rules.push({
      ids: ids[0] === 0 && ids.length === 1 ? [] : ids,
      decls: [frozenDecl ?? `${def.name}: ${def.value}`],
      ...(def.media.length > 0 ? { media: def.media } : {}),
      ...(def.container.length > 0 ? { container: def.container } : {}),
      layered: def.layered,
      spec: def.spec,
      order: def.order,
    })
  }
  return { carried, rules, authorFor }
}

function hasInlineStyle(el: Element): el is Element & { style: CSSStyleDeclaration } {
  return (
    'style' in el &&
    typeof el.style === 'object' &&
    el.style !== null &&
    'length' in el.style &&
    'getPropertyValue' in el.style &&
    'getPropertyPriority' in el.style
  )
}

/**
 * Lift matching author, inline, and conditional custom-property rules rewritten to plate-local node
 * ids (ADR 0005, ADR 0019).
 *
 * When `nodeById` is provided, also attaches lifted rules onto each target node's `decls.author`
 * and `decls.carried`.
 */
export function copyRules(
  nodes: readonly IRNode[],
  doc: Document,
  win: Window,
  styles: StyleCache,
  diagnostics: DiagnosticsCollector,
  extraRules: readonly PlateRule[] = [],
  nodeById?: ReadonlyMap<number, IRNode>,
): PlateRule[] {
  const rules: PlateRule[] = baseRules(nodes, styles)
  const elNodes = nodes.filter((n): n is IRNode & { el: Element } => n.el !== null)
  const found = collectStyleRules(doc, win, diagnostics)
  const index = indexRules(found, diagnostics)
  const tokenDefs = collectTokenDefs(found)
  const carry: CarryContext = { referenced: new Set() }
  const matches = new Map<Selector, SelectorMatch>()
  const matchOf = (sel: Selector): SelectorMatch => {
    let m = matches.get(sel)
    if (!m) {
      m = { ids: [], decls: null }
      matches.set(sel, m)
    }
    return m
  }
  const seen = new Set<Selector>()

  for (const node of elNodes) {
    const el = node.el
    seen.clear()
    const candidates: Selector[] = []
    const collect = (list: Selector[] | undefined) => {
      if (!list) return
      for (const sel of list) {
        if (!seen.has(sel)) {
          seen.add(sel)
          candidates.push(sel)
        }
      }
    }
    if (el.id) collect(index.byId.get(el.id))
    for (const cls of el.classList) collect(index.byClass.get(cls))
    collect(index.byTag.get(el.tagName.toLowerCase()))
    collect(index.universal)

    for (const sel of candidates) {
      if (!safeMatches(el, sel.selector)) continue
      const m = matchOf(sel)
      // Extract layout declarations once on first match; uncarried `var()`s freeze per element at emit.
      if (m.decls === null) {
        m.decls = filterLayoutDecls(sel.rule.style, styles.get(el), carry)
      }
      if (m.decls.length > 0) m.ids.push(node.id)
    }
  }

  const decision = decideTokens(carry.referenced, tokenDefs, elNodes, doc.documentElement, styles)

  const elById = new Map(elNodes.map((node) => [node.id, node.el]))
  for (const sel of allSelectors(index)) {
    const m = matches.get(sel)
    if (!m || m.ids.length === 0 || !m.decls || m.decls.length === 0) continue
    // Scoped tokens can resolve a shared rule differently per element, so split
    // `var()` rules by their frozen declarations.
    const perElement = m.decls.some((decl) => decl.includes('var('))
    const groups = new Map<string, { ids: number[]; decls: string[] }>()
    for (const id of perElement ? m.ids : m.ids.slice(0, 1)) {
      const el = elById.get(id)
      if (!el) continue
      const decls = freezeUncarriedVars(
        m.decls,
        decision.carried,
        styles.get(el),
        decision.authorFor(el),
      )
      const key = decls.join(';')
      const group = groups.get(key)
      if (group) group.ids.push(id)
      else groups.set(key, { ids: perElement ? [id] : m.ids, decls })
    }
    for (const { ids, decls } of groups.values()) {
      const rule: PlateRule = {
        ids,
        decls,
        media: sel.media,
        ...(sel.container.length > 0 ? { container: sel.container } : {}),
        layered: sel.layered,
        spec: sel.spec,
        order: sel.order,
      }
      rules.push(rule)
      if (nodeById) for (const id of ids) attachAuthor(nodeById, id, rule)
    }
  }

  // Inline styles freeze `var()` immediately because inline custom properties are
  // often set dynamically by JS and cannot be carried safely (ADR 0019).
  let order = 10_000_000
  for (const node of elNodes) {
    if (!hasInlineStyle(node.el)) continue
    const style = node.el.style
    if (!style || style.length === 0) continue
    const decls = filterLayoutDecls(style, styles.get(node.el))
    if (decls.length === 0) continue
    const rule: PlateRule = { ids: [node.id], decls, spec: SPEC_INLINE, order: order++ }
    rules.push(rule)
    if (nodeById) attachAuthor(nodeById, node.id, rule)
  }

  for (const rule of decision.rules) {
    rules.push(rule)
    // Empty `ids` anchors root-scoped tokens to synthetic root id 0.
    if (nodeById)
      for (const id of rule.ids.length > 0 ? rule.ids : [0]) attachCarried(nodeById, id, rule)
  }

  rules.push(...extraRules)

  return rules
}

function* allSelectors(index: RuleIndex): Generator<Selector> {
  for (const list of index.byId.values()) yield* list
  for (const list of index.byClass.values()) yield* list
  for (const list of index.byTag.values()) yield* list
  yield* index.universal
}

function attachAuthor(nodeById: ReadonlyMap<number, IRNode>, id: number, rule: PlateRule): void {
  const node = nodeById.get(id)
  if (!node) return
  const author = (node.decls.author ??= [])
  author.push(rule)
}

function attachCarried(nodeById: ReadonlyMap<number, IRNode>, id: number, rule: PlateRule): void {
  const node = nodeById.get(id)
  if (!node) return
  const carried = (node.decls.carried ??= [])
  carried.push(rule)
}
