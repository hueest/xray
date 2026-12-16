import { ACTIVE } from './plate.ts'

const active = new WeakMap<Element, { cancel: () => void; base: number }>()
const heights = new Map<Element, number | undefined>()
const resizing = 'data-xr-resizing'
const after = '::after'

/** Cancel any active space-compensation animation on `owner`. */
export function cancelResize(owner: Element) {
  active.get(owner)?.cancel()
}

function following(node: ChildNode, parent: Element): ChildNode | null {
  while (!node.nextSibling && node.parentElement !== parent) node = node.parentElement!
  return node.nextSibling
}

function measure(owner: Element) {
  let parent = owner.parentElement
  let layout: CSSStyleDeclaration | undefined
  while (parent) {
    layout = getComputedStyle(parent)
    if (layout.display !== 'contents') break
    parent = parent.parentElement
  }
  if (!parent || !layout || layout.writingMode !== 'horizontal-tb') return undefined
  const column = layout.display === 'flex'
  if (column) {
    if (
      layout.flexDirection !== 'column' ||
      layout.flexWrap !== 'nowrap' ||
      !['normal', 'start', 'flex-start'].includes(layout.justifyContent)
    )
      return undefined
  } else if (!['block', 'flow-root'].includes(layout.display)) return undefined

  let top: number | undefined
  let bottom = -Infinity
  let last: CSSStyleDeclaration | undefined
  let adjoining = 0
  // Descend through display: contents wrappers and stop at the first box after the
  // boundary so its adjoining margin participates in block flow.
  let next = owner.firstChild
  while (next) {
    const node: ChildNode = next
    next = following(node, column ? owner : parent)
    if (node instanceof Comment || (node instanceof Text && !node.data.trim())) continue
    if (!(node instanceof HTMLElement)) return undefined
    const style = getComputedStyle(node)
    if (style.display === 'none') continue
    if (style.display === 'contents') {
      next = node.firstChild ?? next
      continue
    }
    if (!owner.contains(node)) {
      adjoining = parseFloat(style.marginTop)
      break
    }
    if (
      !['block', 'flex', 'grid', 'flow-root'].includes(style.display) ||
      !['static', 'relative'].includes(style.position) ||
      style.float !== 'none' ||
      style.transform !== 'none' ||
      (column && style.order !== '0')
    )
      return undefined
    const rect = node.getBoundingClientRect()
    // Firefox rounds adjacent fractional edges independently.
    if (rect.top < bottom - 0.01) return undefined
    top ??= rect.top
    bottom = rect.bottom
    last = style
  }
  if (!last || top === undefined || bottom <= top || adjoining < 0) return undefined
  const margin = parseFloat(last.marginBottom)
  if (margin < 0) return undefined
  // A column gains one extra gap. In block flow only the larger adjoining
  // margin survives, so a positive spacer must start above that margin.
  if (column) {
    const gap = layout.rowGap
    if (gap !== 'normal' && !gap.endsWith('px')) return undefined
    return { height: bottom - top + margin, base: -(parseFloat(gap) || 0) }
  }
  const base = Math.max(margin, adjoining)
  return { height: bottom - top + base, base }
}

/** Animate vertical space after `boundary` when a Reveal changes height (ADR 0041). */
export function resizeOnSwap(boundary: HTMLElement, duration: number) {
  if (typeof KeyframeEffect === 'undefined' || !('pseudoElement' in KeyframeEffect.prototype))
    return
  const owner = boundary.closest(`[${resizing}]`) ?? boundary
  // React interleaves cleanup with DOM removal; snapshot siblings only from the second swap in a
  // batch so a single Reveal avoids measuring the whole list.
  if (!heights.has(owner)) {
    const siblings = heights.size && owner.parentElement ? owner.parentElement.children : [owner]
    if (!heights.size) queueMicrotask(() => heights.clear())
    for (const el of siblings) {
      if (!heights.has(el) && (el === owner || el.matches(ACTIVE)))
        heights.set(el, measure(el)?.height)
    }
  }
  const height = heights.get(owner)
  const current = active.get(owner)
  if (!height) {
    current?.cancel()
    return
  }
  const residual = current
    ? parseFloat(getComputedStyle(owner, after).marginBottom) - current.base
    : 0

  // Measure all replacements before any spacer changes layout.
  queueMicrotask(() => {
    if (!boundary.isConnected || boundary.matches(ACTIVE)) return
    const incoming = measure(owner)
    queueMicrotask(() => {
      if (!owner.isConnected || active.get(owner) !== current) return
      current?.cancel()
      if (!incoming || owner.contains(document.activeElement)) return
      const delta = height + residual - incoming.height
      if (Math.abs(delta) <= 4) return
      const base = delta > 0 ? incoming.base : Math.min(0, incoming.base)
      owner.setAttribute(resizing, '')
      const animation = owner.animate(
        { marginBottom: [`${base + delta}px`, `${base}px`] },
        { duration, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: after },
      )
      const cancel = () => {
        if (active.get(owner)?.cancel !== cancel) return
        active.delete(owner)
        owner.removeAttribute(resizing)
        owner.removeEventListener('focusin', cancel)
        animation.cancel()
      }
      active.set(owner, { base, cancel })
      owner.addEventListener('focusin', cancel)
      void animation.finished.then(cancel, cancel)
    })
  })
}
