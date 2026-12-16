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
import { MINIMAL, type CapturePolicy } from './presets.ts'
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

// Skip childless element-backed text-line Hints so folding never strips outer element rules.
function textLineTargetIR(kid: IRNode): IRNode | null {
  if (kid.kind !== 'container' || kid.kids.length !== 1) return null
  const only = kid.kids[0]
  if (
    !only ||
    only.kind !== 'text-line' ||
    only.el !== null ||
    only.kids.length !== 0 ||
    only.folded ||
    only.dropped
  )
    return null
  return only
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
    if (isInlineish(node.style.display)) {
      fallback.push('display: inline-block')
      if (node.markKind === 'media') fallback.push('vertical-align: middle')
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
            size: boneSize(node.style, node.box, { hint: true, ratio: node.markKind === 'media' }),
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
    absorb(node)
  }
}

function absorb(node: IRNode, kind: 'box' | 'hidden' = 'box', soloInline = false): void {
  node.kind = kind
  for (const kid of effectiveKids(node)) kid.dropped = { reason: 'absorbed' }
  const fallback: string[] = []
  if (isInlineish(node.style.display)) {
    fallback.push('display: inline-block')
    // Solo inline-block Bones drop text, so align top instead of Chromium's ::before grid baseline.
    if (soloInline) fallback.push('vertical-align: top')
  } else {
    const disp = normalizeDisplay(node.style.display)
    if (disp && disp !== 'block') fallback.push(`display: ${disp}`)
  }
  node.decls = {
    ...node.decls,
    fallback,
    ...(node.box ? { size: boneSize(node.style, node.box, { hint: true, ratio: false }) } : {}),
  }
}

function isLabelContent(node: IRNode): boolean {
  return effectiveKids(node).every(isLabelUnit)
}

function isLabelUnit(node: IRNode): boolean {
  if (node.markKind) return false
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

const CONTROL_DISPLAYS = new Set(['inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid'])
const FRAME_DECL = /^border(?:-(?:top|right|bottom|left))?-color:\s*var\(--xr-frame\)$/u

// Preserve explicit Bone kinds and responsive rules when absorbing a compact row into one Bone.
function compactPart(node: IRNode): boolean {
  if (node.markKind || node.dropped || node.decls.author?.some(isConditionalRule)) return false
  if (node.kind === 'media')
    return canFoldIcon(node) && !!node.box && Math.max(node.box.width, node.box.height) <= 24
  if (node.kind === 'text-line') return true
  return node.kind === 'container' && !node.paint?.surface && !!textLineTargetIR(node)
}

function hasUnsafeControlChildDecl(node: IRNode): boolean {
  for (const rule of node.decls.author ?? []) {
    if (isConditionalRule(rule)) return true
    for (const decl of rule.decls) {
      const parts = declParts(decl)
      if (!parts) continue
      const [prop, val] = parts
      if (prop === 'position' && val !== 'static') return true
    }
  }
  return false
}

// Whole-control absorption tolerates icon spacing margins that disqualify inline glyph folding.
function canAbsorbIcon(icon: IRNode): boolean {
  if (icon.markKind || icon.kind !== 'media' || icon.el === null || !icon.box || icon.dropped)
    return false
  if (Math.max(icon.box.width, icon.box.height) > 24) return false
  if (icon.style.position !== '' && icon.style.position !== 'static') return false
  if (isGrowingItem(icon)) return false
  return !hasUnsafeControlChildDecl(icon)
}

function isControlContainer(node: IRNode): boolean {
  const { display, flexDirection, flexWrap } = node.style
  if (!CONTROL_DISPLAYS.has(display)) return false
  if (
    (display === 'flex' || display === 'inline-flex') &&
    ((flexDirection !== '' && flexDirection !== 'row' && flexDirection !== 'row-reverse') ||
      (flexWrap !== '' && flexWrap !== 'nowrap'))
  )
    return false
  return true
}

function collectControlParts(
  container: IRNode,
  counts: { icons: number; labels: number },
  depth = 0,
): boolean {
  const kids = effectiveKids(container)
  if (kids.length === 0) return false
  for (const kid of kids) {
    if (kid.markKind || kid.dropped || hasUnsafeControlChildDecl(kid)) return false
    if (kid.style.position !== '' && kid.style.position !== 'static') return false
    if (kid.kind === 'media') {
      if (!canAbsorbIcon(kid)) return false
      counts.icons += 1
      continue
    }
    if (kid.kind === 'text-line') {
      counts.labels += 1
      continue
    }
    if (
      kid.kind !== 'container' ||
      kid.paint?.surface ||
      BORDER_WIDTHS.some((side) => pad(kid.style[side]) > 0)
    )
      return false
    if (textLineTargetIR(kid)) {
      counts.labels += 1
      continue
    }
    if (
      depth >= 2 ||
      kid.style.flexDirection === 'column' ||
      kid.style.flexDirection === 'column-reverse'
    )
      return false
    if (!collectControlParts(kid, counts, depth + 1)) return false
  }
  return true
}

/**
 * Simplify pass: absorb compact controls into solid box Bones and group or hide secondary ornament
 * clusters according to `policy` (ADR 0039).
 */
export function simplifyIR(root: IRNode, policy: CapturePolicy = MINIMAL): void {
  const { controls = MINIMAL.controls, ornaments = MINIMAL.ornaments } = policy
  if (controls === 'preserve' && ornaments === 'preserve') return
  function visit(parent: IRNode, besideMedia = false) {
    const siblings = effectiveKids(parent)
    const hasMedia = siblings.some((k) => k.kind === 'media' && k.box && k.box.height > 24)
    // Absorbing an inline box into an empty inline-block shifts its text baseline on a shared line.
    const sharedLine =
      establishesInlineFlow(parent.style.display) &&
      siblings.filter((k) => k.ink || isInlineish(k.style.display)).length > 1
    for (const node of siblings) {
      if (node.kind !== 'container' || node.markKind) continue
      visit(node, hasMedia)
      const { style, box } = node
      if (sharedLine && isInlineish(style.display)) continue
      if (!box || !box.width || !box.height) continue
      const line = pxValue(style.lineHeight) ?? (pxValue(style.fontSize) ?? 0) * 1.2
      if (
        controls === 'solid' &&
        line > 0 &&
        isControlContainer(node) &&
        box.height <= line * 2.5 &&
        pad(style.paddingLeft) > 0 &&
        pad(style.paddingRight) > 0 &&
        (node.paint?.standsOut ||
          node.paint?.radius ||
          BORDER_WIDTHS.every((side) => pad(style[side]) > 0))
      ) {
        const counts = { icons: 0, labels: 0 }
        if (
          collectControlParts(node, counts) &&
          ((counts.labels === 1 && counts.icons <= 2) ||
            (counts.labels === 0 &&
              counts.icons === 1 &&
              box.width <= Math.max(box.height * 2, line * 3)))
        ) {
          absorb(node, 'box', !sharedLine)
          continue
        }
      }
      const effKids = effectiveKids(node)
      if (
        ornaments === 'preserve' ||
        !isFoldableFlexRow(node) ||
        effKids.length < 2 ||
        !effKids.every(compactPart)
      )
        continue
      const icons = effKids.filter((k) => k.kind === 'media').length
      const standaloneIconsHide = ornaments === 'hide' && icons === effKids.length
      if (!icons || box.height > 24 || effKids.some((k) => !k.box || k.box.width > 2 * line))
        continue
      const contentWidth =
        Math.max(...effKids.map((k) => k.box!.x + k.box!.width)) -
        Math.min(...effKids.map((k) => k.box!.x))
      // Full-width flex rows of bare icons can hide invisibly; painted groups must stay compact.
      if ((standaloneIconsHide ? contentWidth : box.width) > 6 * line) continue
      const companion =
        siblings.length === 2 &&
        parent.style.display.includes('flex') &&
        parent.style.flexDirection === 'row'
          ? siblings.find((k) => k !== node && isLabelUnit(k))
          : undefined
      const companionHide =
        ornaments === 'hide' && !!companion?.box && Math.abs(companion.box.y - box.y) < line
      // Standalone clusters hide only when icon-only so compact label rows never disappear.
      const hide = companionHide || standaloneIconsHide
      absorb(node, hide ? 'hidden' : 'box')
      if (
        companionHide &&
        besideMedia &&
        companion.kind === 'container' &&
        companion.box &&
        companion.box.height <= line &&
        companion.box.width <= 6 * line &&
        compactPart(companion) &&
        SPACE_JUSTIFY.test(parent.style.justifyContent)
      )
        absorb(companion, 'hidden')
    }
  }
  visit(root)
}

function trailingIconLeaf(node: IRNode): IRNode | null {
  if (node.markKind || node.dropped || hasUnsafeControlChildDecl(node)) return null
  if (node.kind === 'media') return canAbsorbIcon(node) ? node : null
  if (
    node.kind === 'container' &&
    !node.paint?.surface &&
    !BORDER_WIDTHS.some((side) => pad(node.style[side]) > 0) &&
    (node.style.position === '' || node.style.position === 'static')
  ) {
    const kids = effectiveKids(node)
    const only = kids[0]
    if (kids.length === 1 && only && only.kind === 'media' && canAbsorbIcon(only)) return only
  }
  return null
}

function sharesRowBand(a: IRRect, b: IRRect): boolean {
  return Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0
}

/**
 * Post-fold policy pass: hide unfolded visually-trailing utility icons under `ornaments: 'hide'`,
 * drop generated container Frames per `frames`, and turn un-hinted multi-line paragraphs into solid
 * rectangles per `paragraphs` (ADR 0039).
 */
export function finalizePolicyIR(root: IRNode, policy: CapturePolicy = MINIMAL): void {
  const {
    ornaments = MINIMAL.ornaments,
    frames = MINIMAL.frames,
    paragraphs = MINIMAL.paragraphs,
  } = policy
  if (ornaments !== 'hide' && frames === 'all' && paragraphs === 'lines') return
  function visit(node: IRNode, hasFrameAncestor: boolean): void {
    if (node.dropped) return
    let keptFrame = false
    if (frames !== 'all' && node.decls.fallback.some((d) => FRAME_DECL.test(d))) {
      if (frames === 'none' || hasFrameAncestor) {
        node.decls.fallback = node.decls.fallback.filter((d) => !FRAME_DECL.test(d))
      } else {
        keptFrame = true
      }
    }
    if (
      paragraphs === 'solid' &&
      effectiveKind(node) === 'text-block' &&
      node.markKind === undefined &&
      !node.decls.fallback.includes('mask: none')
    ) {
      node.decls.fallback.push('mask: none')
    }
    const siblings = effectiveKids(node)
    if (ornaments === 'hide' && siblings.length >= 2) {
      const rtl = node.style.direction === 'rtl'
      const candidates = new Map<IRNode, { icon: IRNode; box: IRRect }>()
      for (const sib of siblings) {
        const icon = trailingIconLeaf(sib)
        const box = icon ? boneBox(icon) : undefined
        if (icon && box) candidates.set(sib, { icon, box })
      }
      for (const [sib, { icon, box }] of candidates) {
        let hasPrecedingLabel = false
        let hasTrailingNonIcon = false
        for (const other of siblings) {
          if (other === sib) continue
          const obox = boneBox(other)
          if (!obox || !sharesRowBand(box, obox)) continue
          const otherBefore = rtl
            ? obox.x >= box.x + box.width - 1
            : obox.x + obox.width <= box.x + 1
          const otherAfter = rtl
            ? obox.x + obox.width <= box.x + 1
            : obox.x >= box.x + box.width - 1
          if (otherBefore && isLabelUnit(other)) hasPrecedingLabel = true
          if (otherAfter && !candidates.has(other)) hasTrailingNonIcon = true
        }
        if (hasPrecedingLabel && !hasTrailingNonIcon) icon.kind = 'hidden'
      }
    }
    const nextHasFrame = hasFrameAncestor || (keptFrame && node.kind === 'container')
    for (const kid of siblings) visit(kid, nextHasFrame)
  }
  visit(root, false)
}

/**
 * Glyph-fold pass for horizontal flex rows: fold glyph-sized media into an adjacent label's inner
 * synthetic `text-line` bar via `folded` and `dropped: 'folded'` Annotations so the outer label
 * keeps its flex, margin, and line-box rules (ADR 0021, ADR 0022).
 */
export function foldGlyphRowsIR(node: IRNode, direct = false): void {
  for (const kid of node.kids) foldGlyphRowsIR(kid, direct)
  if (!isFoldableFlexRow(node)) return
  const kids = node.kids
  if (kids.length <= 1) return
  const growingCount = kids.filter((kid) => !kid.dropped && isGrowingItem(kid)).length
  const lineHeight = pxValue(node.style.lineHeight) ?? (pxValue(node.style.fontSize) ?? 0) * 1.2
  for (let i = 0; i < kids.length; i++) {
    const icon = kids[i]
    if (!icon || !canFoldIcon(icon)) continue
    for (const j of [i - 1, i + 1]) {
      const unit = kids[j]
      if (!unit) continue
      const unitGrows = isGrowingItem(unit)
      // A trailing icon after a growing label moves to the far edge as the row widens.
      if (unitGrows && j < i) continue
      // Only a sole grower with flex-grow >= 1 absorbs the full icon and gap footprint.
      if (unitGrows && (growingCount > 1 || !hasFullFlexGrow(unit))) continue
      const text =
        direct && unit.ink && unit.kind === 'text-line' && !unit.dropped && !unit.folded
          ? unit
          : canFoldIntoUnit(unit, unitGrows)
      if (!text) continue
      const targetBox = text.box ?? unit.box
      if (!targetBox || !icon.box) continue
      if (!boxGlyphGeometry(icon.box, targetBox, lineHeight)) continue
      const left = Math.min(icon.box.x, targetBox.x)
      const top = Math.min(icon.box.y, targetBox.y)
      const width = Math.max(icon.box.x + icon.box.width, targetBox.x + targetBox.width) - left
      const unionHeight =
        Math.max(icon.box.y + icon.box.height, targetBox.y + targetBox.height) - top
      // Preserve `alignTextBar`'s line-height cap on `--xr-b` so tight headings do not drift rows.
      const existingB = sizeDim(text.decls.size ?? [], '--xr-b')
      const barHeight = Math.max(existingB ?? targetBox.height, icon.box.height)
      // Preserve the icon width while letting the text shrink only as far as it could alone.
      const min = sizeDim(text.decls.size ?? [], 'min-width')
      const fallback =
        text.decls.fallback.length > 0
          ? [...text.decls.fallback]
          : ['display: inline-block', 'vertical-align: middle']
      text.folded = {
        box: { x: left, y: top, width, height: unionHeight },
        decls: {
          fallback,
          size: [
            `--xr-iw: ${px(width)}`,
            ...(min ? [`min-width: ${px(width - targetBox.width + min)}`] : []),
            `--xr-b: ${px(barHeight)}`,
          ],
        },
      }
      icon.dropped = { reason: 'folded' }
      break
    }
  }
}

const PADDING_SIDES = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const
const UNITLESS_NUMBER = /^(?:\d+(?:\.\d+)?|\.\d+)$/u
const SPACE_JUSTIFY = /\bspace-(?:between|around|evenly)\b/u
const VARIABLE_GAP_UNIT = /(?:%|[\d.](?:[sdl]?v(?:[whib]|min|max)|cq(?:[whib]|min|max))\b)/iu

function isFoldableFlexRow(node: IRNode): boolean {
  const { style } = node
  if (style.display !== 'flex' && style.display !== 'inline-flex') return false
  if (style.flexDirection !== '' && style.flexDirection !== 'row') return false
  if (style.flexWrap !== '' && style.flexWrap !== 'nowrap') return false
  if (SPACE_JUSTIFY.test(style.justifyContent)) return false
  return !rowHasVariableGap(node)
}

function isConditionalRule(rule: { media?: string[]; container?: string[] }): boolean {
  return (rule.media?.length ?? 0) > 0 || (rule.container?.length ?? 0) > 0
}

function rowHasVariableGap(node: IRNode): boolean {
  for (const rule of node.decls.author ?? []) {
    const conditional = isConditionalRule(rule)
    for (const decl of rule.decls) {
      const parts = declParts(decl)
      if (!parts) continue
      const [prop, val] = parts
      if (prop !== 'gap' && prop !== 'column-gap') continue
      if (conditional) return true
      // Only the column gap affects horizontal row folding.
      const colVal = prop === 'gap' ? (splitTopLevelTokens(val)[1] ?? val) : val
      if (VARIABLE_GAP_UNIT.test(colVal)) return true
    }
  }
  return false
}

function splitTopLevelTokens(val: string): string[] {
  const tokens: string[] = []
  let depth = 0
  let start = -1
  for (let i = 0; i < val.length; i++) {
    const ch = val[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    const ws = depth === 0 && /\s/u.test(ch ?? '')
    if (!ws && start < 0) start = i
    else if (ws && start >= 0) {
      tokens.push(val.slice(start, i))
      start = -1
    }
  }
  if (start >= 0) tokens.push(val.slice(start))
  return tokens
}

function canFoldIcon(icon: IRNode): boolean {
  if (icon.markKind || icon.kind !== 'media' || icon.el === null || !icon.box || icon.dropped)
    return false
  if (icon.style.position !== '' && icon.style.position !== 'static') return false
  if (isGrowingItem(icon)) return false
  if (hasNonZeroMargin(icon.style.margin)) return false
  return !iconHasUnsafeAuthorDecls(icon)
}

function canFoldIntoUnit(unit: IRNode, unitGrows: boolean): IRNode | null {
  if (unit.el === null || !unit.box || unit.dropped || unit.folded) return null
  const text = textLineTargetIR(unit)
  if (!text) return null
  if (unit.paint?.surface) return null
  if (BORDER_WIDTHS.some((side) => pad(unit.style[side]) > 0)) return null
  if (PADDING_SIDES.some((side) => pad(unit.style[side]) > 0)) return null
  if (unit.style.position !== '' && unit.style.position !== 'static') return null
  if (unit.style.transform && unit.style.transform !== 'none') return null
  if (hasHorizontalMargin(unit.style.margin)) return null
  if (unitHasUnsafeAuthorDecls(unit, unitGrows)) return null
  return text
}

function declParts(decl: string): [string, string] | null {
  const colon = decl.indexOf(':')
  if (colon <= 0) return null
  const prop = decl.slice(0, colon).trim().toLowerCase()
  const val = decl
    .slice(colon + 1)
    .replace(/\s*!important\s*$/iu, '')
    .trim()
    .toLowerCase()
  return [prop, val]
}

function parseGrowDecl(decl: string): number | 'var' | null {
  const parts = declParts(decl)
  if (!parts) return null
  const [prop, val] = parts
  if (prop === 'flex-grow') {
    if (val.includes('var(')) return 'var'
    const n = Number.parseFloat(val)
    return Number.isFinite(n) ? n : null
  }
  if (prop === 'flex') {
    if (val === 'none' || val === 'initial') return 0
    if (val === 'auto') return 1
    if (val.includes('var(')) return 'var'
    const first = val.split(/\s+/u)[0]
    return first !== undefined && UNITLESS_NUMBER.test(first) ? Number.parseFloat(first) : 0
  }
  return null
}

function isGrowingItem(kid: IRNode): boolean {
  if (Number.parseFloat(kid.style.flexGrow) > 0) return true
  return (
    kid.decls.author?.some((rule) =>
      rule.decls.some((decl) => {
        const g = parseGrowDecl(decl)
        return g === 'var' || (g !== null && g > 0)
      }),
    ) ?? false
  )
}

function hasFullFlexGrow(unit: IRNode): boolean {
  const computed = Number.parseFloat(unit.style.flexGrow)
  if (Number.isFinite(computed) && computed > 0 && computed < 1) return false
  let authorFull = false
  for (const rule of unit.decls.author ?? []) {
    for (const decl of rule.decls) {
      const g = parseGrowDecl(decl)
      if (g === 'var') return false
      if (g !== null && g > 0 && g < 1) return false
      if (g !== null && g >= 1) authorFull = true
    }
  }
  return (Number.isFinite(computed) && computed >= 1) || authorFull
}

function isSafeFlexBasis(val: string, unitGrows: boolean): boolean {
  if (val === 'auto' || val === 'content') return true
  return unitGrows && (val === '0' || val === '0px' || val === '0%')
}

function iconHasUnsafeAuthorDecls(icon: IRNode): boolean {
  for (const rule of icon.decls.author ?? []) {
    const conditional = isConditionalRule(rule)
    for (const decl of rule.decls) {
      const parts = declParts(decl)
      if (!parts) continue
      const [prop, val] = parts
      if (prop === 'order') return true
      if (prop === 'position' && val !== 'static') return true
      if (prop === 'display' && (conditional || val === 'none')) return true
      if (prop.startsWith('margin') && /\bauto\b/u.test(val)) return true
    }
  }
  return false
}

function unitHasUnsafeAuthorDecls(unit: IRNode, unitGrows: boolean): boolean {
  for (const rule of unit.decls.author ?? []) {
    const conditional = isConditionalRule(rule)
    for (const decl of rule.decls) {
      const parts = declParts(decl)
      if (!parts) continue
      const [prop, val] = parts
      if (prop === 'order') return true
      if (prop === 'position' && val !== 'static') return true
      if (prop === 'transform' && val !== 'none') return true
      if (prop === 'display' && (conditional || val === 'none')) return true
      if (
        (prop === 'margin' ||
          prop === 'margin-left' ||
          prop === 'margin-right' ||
          prop === 'margin-inline' ||
          prop === 'margin-inline-start' ||
          prop === 'margin-inline-end') &&
        /\bauto\b/u.test(val)
      )
        return true
      if ((prop === 'width' || prop === 'inline-size') && val !== 'auto') return true
      if (
        (prop === 'min-width' || prop === 'min-inline-size') &&
        val !== '0' &&
        val !== '0px' &&
        val !== '0%' &&
        val !== 'auto'
      )
        return true
      if ((prop === 'max-width' || prop === 'max-inline-size') && val !== 'none') return true
      if (prop === 'flex-basis' && !isSafeFlexBasis(val, unitGrows)) return true
      if (prop === 'flex') {
        if (val === 'none' || val === 'auto' || val === 'initial') continue
        if (val.includes('var(')) return true
        const tokens = val.split(/\s+/u)
        if (tokens.length === 1) {
          const basis = UNITLESS_NUMBER.test(tokens[0]!) ? '0%' : tokens[0]!
          if (!isSafeFlexBasis(basis, unitGrows)) return true
        } else if (tokens.length === 2) {
          const basis = UNITLESS_NUMBER.test(tokens[1]!) ? '0%' : tokens[1]!
          if (!isSafeFlexBasis(basis, unitGrows)) return true
        } else if (tokens.length === 3) {
          if (!isSafeFlexBasis(tokens[2]!, unitGrows)) return true
        } else {
          return true
        }
      }
    }
  }
  return false
}

function marginSides(margin: string | undefined): [string, string, string, string] | null {
  if (!margin) return null
  const parts = margin.trim().split(/\s+/u)
  if (parts.length === 1) return [parts[0]!, parts[0]!, parts[0]!, parts[0]!]
  if (parts.length === 2) return [parts[0]!, parts[1]!, parts[0]!, parts[1]!]
  if (parts.length === 3) return [parts[0]!, parts[1]!, parts[2]!, parts[1]!]
  if (parts.length === 4) return [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
  return null
}

function isZeroMargin(v: string): boolean {
  return v === '0px' || v === '0'
}

function hasNonZeroMargin(margin: string | undefined): boolean {
  const sides = marginSides(margin)
  return sides !== null && sides.some((v) => !isZeroMargin(v))
}

function hasHorizontalMargin(margin: string | undefined): boolean {
  const sides = marginSides(margin)
  return sides !== null && (!isZeroMargin(sides[1]) || !isZeroMargin(sides[3]))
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
